import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InboxPushService } from '../chats/inbox-push.service';
import { parseDbTimestampMs } from '../common/db-timestamp';
import {
  likeLimitEnabled,
  MAX_LIKE_PERCENTAGE,
  MIN_LIKE_LIMIT,
  normalizeLikeFilters,
} from '../common/like-limit';
import { isMissingFunction } from '../common/missing-function';
import { GuestSafetyService } from '../guest-safety/guest-safety.service';
import { matchProfileDetails } from '../guests/shared-profile';
import { SupabaseService } from '../supabase/supabase.service';
import { SwipeDecisionDto } from './dto/swipe-decision.dto';

const MATCHES_TABLE = 'matches';
const GUEST_SWIPES_TABLE = 'guest_swipes';

export type MatchRow = Record<string, unknown> & {
  guest_id_1: string;
  guest_id_2: string;
};

interface SwipeLimitDecision {
  allowed: boolean;
  was_already_liked: boolean;
  likes_used: number;
  /** Null while the like limit is off. */
  like_limit: number | null;
  eligible_guest_count: number;
  limit_reached: boolean;
}

interface SwipeDecisionResult {
  matched: boolean;
  match_id: number | null;
  was_already_liked: boolean;
  likes_used: number;
  /** Null while the like limit is off. */
  like_limit: number | null;
  eligible_guest_count: number;
  limit_reached: boolean;
}

@Injectable()
export class MatchesService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly guestSafety: GuestSafetyService,
    private readonly inboxPush: InboxPushService,
  ) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  async getMatchById(matchId: number): Promise<MatchRow | null> {
    const { data, error } = await this.db
      .from(MATCHES_TABLE)
      .select('*')
      .eq('id', matchId)
      .maybeSingle();
    if (error) throw error;
    return data as MatchRow | null;
  }

  async getMatches(guestId?: string, eventId?: string) {
    let query = this.db.from(MATCHES_TABLE).select('*');
    if (guestId)
      query = query.or(`guest_id_1.eq.${guestId},guest_id_2.eq.${guestId}`);
    if (eventId) query = query.eq('event_id', eventId);
    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  }

  async getMyMatches(userId: string) {
    // The guests rows are read whole (*) so this works before and after the
    // add_guest_profile_details migration; matchProfileDetails picks what is
    // sent.
    // The match is read whole (*) so archived_at is seen after the migration
    // that adds it, and nothing breaks before.
    const matchesQuery = this.db
      .from(MATCHES_TABLE)
      .select(
        `
        *,
        guest1:guests!matches_guest_id_1_fkey(
          *,
          user:users!guests_user_id_fkey(first_name, last_name, avatar_url)
        ),
        guest2:guests!matches_guest_id_2_fkey(
          *,
          user:users!guests_user_id_fkey(first_name, last_name, avatar_url)
        ),
        event:events!matches_event_id_fkey(
          id,
          title,
          end_date_time,
          venue:venues!events_venue_id_fkey(name, latitude, longitude)
        ),
        chats!chats_match_id_fkey(
          id,
          chat_messages(
            id,
            message,
            sender_id,
            sent_at
          )
        )
      `,
      )
      .or(`guest_id_1.eq.${userId},guest_id_2.eq.${userId}`)
      .order('matched_at', { ascending: false })
      // Only each chat's newest message is read; it is the inbox preview.
      .order('sent_at', {
        referencedTable: 'chats.chat_messages',
        ascending: false,
      })
      .limit(1, { referencedTable: 'chats.chat_messages' });

    // A block either way takes the match out of both inboxes.
    const [{ data, error }, blockedIds] = await Promise.all([
      matchesQuery,
      this.guestSafety.blockedUserIds(userId),
    ]);
    if (error) throw error;

    const nowMs = Date.now();

    // A match an admin clean-up archived is kept, but no longer listed.
    return (data ?? [])
      .filter((match: any) => !match.archived_at)
      .filter((match: any) => {
        const endDateRaw = match?.event?.end_date_time;
        const endMs = parseDbTimestampMs(endDateRaw);
        return endMs !== null && endMs >= nowMs;
      })
      .filter((match: MatchRow) => {
        const otherId =
          match.guest_id_1 === userId ? match.guest_id_2 : match.guest_id_1;
        return !blockedIds.has(otherId);
      })
      .map((match: any) => {
        const isGuest1 = match.guest_id_1 === userId;
        const other = isGuest1 ? match.guest2 : match.guest1;
        // chats.match_id is unique (chats_unique_match), so PostgREST embeds
        // the chat as one object or null. An array is still read in case the
        // relationship is ever seen as one-to-many again.
        const chat =
          (Array.isArray(match.chats) ? match.chats[0] : match.chats) ?? null;
        const chatId: string | null = chat?.id ?? null;
        const lastMsg = chat?.chat_messages?.[0] ?? null;

        return {
          id: match.id as number,
          matched_at: match.matched_at as string,
          chat_id: chatId,
          has_messages: lastMsg !== null,
          last_message: lastMsg
            ? {
                id: lastMsg.id as string,
                text: lastMsg.message as string,
                sender_id: lastMsg.sender_id as string,
                sent_at: lastMsg.sent_at as string,
              }
            : null,
          other_guest: {
            user_id: (other?.user_id ?? null) as string | null,
            first_name: (other?.user?.first_name ?? null) as string | null,
            last_name: (other?.user?.last_name ?? null) as string | null,
            avatar_url: (other?.user?.avatar_url ?? null) as string | null,
            picture_urls: (other?.picture_urls ?? []) as string[],
            birthday: (other?.birthday ?? null) as string | null,
            interests: (other?.interests ?? []) as string[],
            ...matchProfileDetails(other as Record<string, unknown> | null),
          },
          event: match.event
            ? {
                id: match.event.id as string,
                title: match.event.title as string,
                venue_name: (match.event.venue?.name ?? null) as string | null,
                venue_lat: (match.event.venue?.latitude ?? null) as
                  | number
                  | null,
                venue_lng: (match.event.venue?.longitude ?? null) as
                  | number
                  | null,
              }
            : null,
        };
      });
  }

  async createMatch(match: Record<string, unknown>) {
    const { data, error } = await this.db
      .from(MATCHES_TABLE)
      .insert(match)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async submitSwipeDecision(
    userId: string,
    swipe: SwipeDecisionDto,
  ): Promise<SwipeDecisionResult> {
    const { other_user_id: otherUserId, event_id: eventId, liked } = swipe;

    if (userId === otherUserId) {
      throw new BadRequestException('Cannot swipe on yourself');
    }

    // Hidden pauses Matches, so a hidden guest can't swipe. A guest the
    // caller can't see in the deck (blocked either way, or their visibility
    // leaves the caller out) can't be swiped, and is answered as not found,
    // before the attendance check, so a swipe can't tell whether they're
    // there.
    const [myVisibility, otherIsShown] = await Promise.all([
      this.guestSafety.visibilityOf(userId),
      this.guestSafety.isShownAt(otherUserId, userId, eventId),
    ]);
    if (myVisibility === 'hidden') {
      throw new ForbiddenException(
        'Matches is paused while your visibility is hidden',
      );
    }
    if (!otherIsShown) {
      throw new NotFoundException('Guest not found');
    }

    // An active session each. A user can have more than one (older check-ins
    // weren't idempotent), so take the earliest instead of erroring on two.
    const activeSession = async (sessionUserId: string) => {
      const { data, error } = await this.db
        .from('event_sessions')
        .select('id')
        .eq('event_id', eventId)
        .eq('user_id', sessionUserId)
        .is('exited_at', null)
        .order('entered_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    };
    const ticketOf = async (guestId: string) => {
      const { data, error } = await this.db
        .from('tickets')
        .select('id')
        .eq('event_id', eventId)
        .eq('guest_id', guestId)
        .maybeSingle();
      if (error) throw error;
      return data;
    };
    // Independent lookups, so together: one round trip instead of three on
    // every swipe.
    const [swipeSession, targetSession, targetTicket] = await Promise.all([
      activeSession(userId),
      activeSession(otherUserId),
      ticketOf(otherUserId),
    ]);

    if (!swipeSession || (!targetSession && !targetTicket)) {
      throw new BadRequestException(
        'Both users must be at the same live event',
      );
    }

    const filters = normalizeLikeFilters({
      genderFilter: swipe.gender_filter,
      ageMin: swipe.age_min,
      ageMax: swipe.age_max,
      selectedInterests: swipe.selected_interests,
    });

    // Use one DB-side atomic decision to prevent race-condition limit bypasses.
    type SwipeRpcAnswer = {
      data: SwipeLimitDecision[] | SwipeLimitDecision | null;
      error: { code?: string } | null;
    };
    const rpcClient = this.db as unknown as {
      rpc: (fn: string, params: object) => Promise<SwipeRpcAnswer>;
    };
    const swipeParams = {
      p_swiper_user_id: userId,
      p_swiped_user_id: otherUserId,
      p_event_id: eventId,
      p_liked: liked,
      p_max_like_percentage: MAX_LIKE_PERCENTAGE,
      p_min_like_limit: MIN_LIKE_LIMIT,
      p_gender_filter: filters.genderFilter,
      p_age_min: filters.ageMin,
      p_age_max: filters.ageMax,
      p_interest_filters: filters.selectedInterests,
    };
    let { data: swipeDecisionData, error: swipeDecisionError } =
      await rpcClient.rpc('submit_guest_swipe_with_limit', {
        ...swipeParams,
        p_enforce_like_limit: likeLimitEnabled(),
      });
    // Until 20261225120000_optional_like_limit.sql is applied, the function
    // has no p_enforce_like_limit and always limits likes.
    if (swipeDecisionError && isMissingFunction(swipeDecisionError)) {
      ({ data: swipeDecisionData, error: swipeDecisionError } =
        await rpcClient.rpc('submit_guest_swipe_with_limit', swipeParams));
    }
    if (swipeDecisionError) throw swipeDecisionError;

    const swipeDecision = (
      Array.isArray(swipeDecisionData)
        ? swipeDecisionData[0]
        : swipeDecisionData
    ) as SwipeLimitDecision | undefined;

    if (!swipeDecision) {
      throw new BadRequestException('Failed to process swipe decision');
    }

    if (!swipeDecision.allowed) {
      // A pass never needs a free slot. It is refused only when it would turn
      // an earlier like into a pass, which would hand that slot back.
      throw new BadRequestException({
        message: liked
          ? 'Like limit reached for current eligible guests'
          : 'A like cannot be changed to a pass',
        likes_used: swipeDecision.likes_used,
        like_limit: swipeDecision.like_limit,
        eligible_guest_count: swipeDecision.eligible_guest_count,
      });
    }

    const decisionSnapshot = {
      was_already_liked: swipeDecision.was_already_liked,
      likes_used: swipeDecision.likes_used,
      like_limit: swipeDecision.like_limit,
      eligible_guest_count: swipeDecision.eligible_guest_count,
      limit_reached: swipeDecision.limit_reached,
    };

    if (!liked) {
      return {
        matched: false,
        match_id: null,
        ...decisionSnapshot,
      };
    }

    const { data: reciprocal, error: reciprocalError } = await this.db
      .from(GUEST_SWIPES_TABLE)
      .select('id')
      .eq('swiper_user_id', otherUserId)
      .eq('swiped_user_id', userId)
      .eq('event_id', eventId)
      .eq('liked', true)
      .maybeSingle();
    if (reciprocalError) throw reciprocalError;

    if (!reciprocal) {
      return {
        matched: false,
        match_id: null,
        ...decisionSnapshot,
      };
    }

    const [guestId1, guestId2] = [userId, otherUserId].sort((a, b) =>
      a.localeCompare(b),
    );

    const { data: existingMatch, error: existingMatchError } = await this.db
      .from(MATCHES_TABLE)
      .select('id')
      .eq('guest_id_1', guestId1)
      .eq('guest_id_2', guestId2)
      .eq('event_id', eventId)
      .maybeSingle();
    if (existingMatchError) throw existingMatchError;

    if (existingMatch) {
      return {
        matched: true,
        match_id: existingMatch.id as number,
        ...decisionSnapshot,
      };
    }

    const { data: match, error: matchError } = await this.db
      .from(MATCHES_TABLE)
      .insert({
        guest_id_1: guestId1,
        guest_id_2: guestId2,
        event_id: eventId,
      })
      .select('id')
      .single();

    // Another concurrent request may have inserted first.
    if (matchError) {
      const isUniqueViolation =
        (matchError as { code?: string }).code === '23505';
      if (!isUniqueViolation) throw matchError;

      const { data: concurrentMatch, error: concurrentMatchError } =
        await this.db
          .from(MATCHES_TABLE)
          .select('id')
          .eq('guest_id_1', guestId1)
          .eq('guest_id_2', guestId2)
          .eq('event_id', eventId)
          .single();
      if (concurrentMatchError) throw concurrentMatchError;
      return {
        matched: true,
        match_id: concurrentMatch.id as number,
        ...decisionSnapshot,
      };
    }

    // Only the request that made the match tells the guests' apps.
    this.inboxPush.matchCreated([guestId1, guestId2]);
    return {
      matched: true,
      match_id: match.id as number,
      ...decisionSnapshot,
    };
  }

  async deleteMatch(matchId: number) {
    const { error } = await this.db
      .from(MATCHES_TABLE)
      .delete()
      .eq('id', matchId);
    if (error) throw error;
  }
}
