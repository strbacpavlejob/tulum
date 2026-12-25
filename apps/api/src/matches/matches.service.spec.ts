import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { InboxPushService } from '../chats/inbox-push.service';
import { GuestSafetyService } from '../guest-safety/guest-safety.service';
import type { GuestVisibility } from '../guest-safety/guest-visibility';
import { SupabaseService } from '../supabase/supabase.service';
import { MatchesService } from './matches.service';

type ScriptedResult = { data: unknown; error: unknown };
type ScriptMap = Record<string, ScriptedResult[]>;

// The caller's own visibility, and whether the guest being swiped shows up
// for them (not blocked either way, visibility allows it).
interface SafetyScript {
  visibility?: GuestVisibility;
  otherIsShown?: boolean;
}

function createServiceWithScript(
  script: ScriptMap,
  { visibility = 'everyone', otherIsShown = true }: SafetyScript = {},
) {
  const consume = (key: string): Promise<ScriptedResult> => {
    const queue = script[key] ?? [];
    if (queue.length === 0) {
      return Promise.resolve({ data: null, error: null });
    }
    const next = queue.shift() as ScriptedResult;
    return Promise.resolve(next);
  };

  const queryByTable = new Map<string, Record<string, jest.Mock>>();

  const getQuery = (table: string) => {
    const existing = queryByTable.get(table);
    if (existing) return existing;

    const query: Record<string, jest.Mock> = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      neq: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn(async () => consume(`${table}.maybeSingle`)),
      single: jest.fn(async () => consume(`${table}.single`)),
      upsert: jest.fn(async () => consume(`${table}.upsert`)),
    };

    queryByTable.set(table, query);
    return query;
  };

  const rpc = jest.fn<(fn: string, params?: unknown) => Promise<unknown>>(
    async (fn) => consume(`rpc.${fn}`),
  );
  const db = {
    from: jest.fn((table: string) => getQuery(table)),
    rpc,
  };

  const supabaseService = {
    getClient: () => db,
  } as unknown as SupabaseService;

  const guestSafety = {
    visibilityOf: jest.fn<(userId: string) => Promise<GuestVisibility>>(() =>
      Promise.resolve(visibility),
    ),
    isShownAt: jest.fn<
      (guestId: string, viewerId: string, eventId: string) => Promise<boolean>
    >(() => Promise.resolve(otherIsShown)),
  };

  const inboxPush = { matchCreated: jest.fn() };

  return {
    service: new MatchesService(
      supabaseService,
      guestSafety as unknown as GuestSafetyService,
      inboxPush as unknown as InboxPushService,
    ),
    rpc,
    db,
    guestSafety,
    inboxPush,
  };
}

describe('MatchesService submitSwipeDecision', () => {
  const baseSwipe = {
    other_user_id: 'other-user',
    event_id: 'f5f8b2e0-bfcf-4a77-90b7-e7631f38a101',
    liked: true,
    gender_filter: 'everyone' as const,
    age_min: 18,
    age_max: 60,
    selected_interests: [],
  };

  function attendingScript(): ScriptMap {
    return {
      'event_sessions.maybeSingle': [
        { data: { id: 1 }, error: null },
        { data: { id: 2 }, error: null },
      ],
      'tickets.maybeSingle': [{ data: null, error: null }],
    };
  }

  // TASK-001: hidden pauses Matches for the guest who chose it.
  it('refuses a swipe from a hidden guest before recording anything', async () => {
    const { service, rpc, db } = createServiceWithScript(attendingScript(), {
      visibility: 'hidden',
    });

    const error = await service
      .submitSwipeDecision('me-user', baseSwipe)
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(rpc).not.toHaveBeenCalled();
    expect(db.from).not.toHaveBeenCalled();
  });

  // TASK-001: blocked either way, or hidden from the swiper by their
  // visibility. Answered before the attendance check, so the answer doesn't
  // tell whether they are at the event.
  it('answers a guest the swiper cannot see as not found', async () => {
    const { service, rpc, db, guestSafety } = createServiceWithScript(
      attendingScript(),
      { otherIsShown: false },
    );

    const error = await service
      .submitSwipeDecision('me-user', baseSwipe)
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(NotFoundException);
    expect(guestSafety.isShownAt).toHaveBeenCalledWith(
      'other-user',
      'me-user',
      baseSwipe.event_id,
    );
    expect(rpc).not.toHaveBeenCalled();
    expect(db.from).not.toHaveBeenCalled();
  });

  it('rejects likes when backend limit decision disallows it', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: false,
            was_already_liked: false,
            likes_used: 4,
            like_limit: 4,
            eligible_guest_count: 20,
            limit_reached: true,
          },
          error: null,
        },
      ],
    };

    const { service } = createServiceWithScript(script);

    const error = await service
      .submitSwipeDecision('me-user', baseSwipe)
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      message: 'Like limit reached for current eligible guests',
      likes_used: 4,
      like_limit: 4,
      eligible_guest_count: 20,
    });
  });

  it('rejects a pass that would withdraw an earlier like', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: false,
            was_already_liked: true,
            likes_used: 3,
            like_limit: 3,
            eligible_guest_count: 10,
            limit_reached: true,
          },
          error: null,
        },
      ],
    };

    const { service, rpc } = createServiceWithScript(script);

    const error = await service
      .submitSwipeDecision('me-user', { ...baseSwipe, liked: false })
      .catch((err: unknown) => err);

    expect(rpc).toHaveBeenCalledWith(
      'submit_guest_swipe_with_limit',
      expect.objectContaining({ p_liked: false }),
    );
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      message: 'A like cannot be changed to a pass',
      likes_used: 3,
      like_limit: 3,
      eligible_guest_count: 10,
    });
  });

  it('records a pass on a guest that was not liked', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: true,
            was_already_liked: false,
            likes_used: 3,
            like_limit: 3,
            eligible_guest_count: 10,
            limit_reached: true,
          },
          error: null,
        },
      ],
    };

    const { service } = createServiceWithScript(script);

    await expect(
      service.submitSwipeDecision('me-user', { ...baseSwipe, liked: false }),
    ).resolves.toEqual({
      matched: false,
      match_id: null,
      was_already_liked: false,
      likes_used: 3,
      like_limit: 3,
      eligible_guest_count: 10,
      limit_reached: true,
    });
  });

  it('passes the other gender filter to the atomic like-limit decision', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: true,
            was_already_liked: false,
            likes_used: 1,
            like_limit: 3,
            eligible_guest_count: 10,
            limit_reached: false,
          },
          error: null,
        },
      ],
      'guest_swipes.maybeSingle': [{ data: null, error: null }],
    };

    const { service, rpc } = createServiceWithScript(script);

    await service.submitSwipeDecision('me-user', {
      ...baseSwipe,
      gender_filter: 'other',
    });

    expect(rpc).toHaveBeenCalledWith(
      'submit_guest_swipe_with_limit',
      expect.objectContaining({ p_gender_filter: 'other' }),
    );
  });

  describe('the like limit flag', () => {
    const allowedLike = {
      data: {
        allowed: true,
        was_already_liked: false,
        likes_used: 7,
        like_limit: null,
        eligible_guest_count: 5,
        limit_reached: false,
      },
      error: null,
    };

    afterEach(() => {
      delete process.env.LIKE_LIMIT_ENABLED;
    });

    it('asks the database not to limit likes while LIKE_LIMIT_ENABLED is unset', async () => {
      delete process.env.LIKE_LIMIT_ENABLED;
      const { service, rpc } = createServiceWithScript({
        ...attendingScript(),
        'rpc.submit_guest_swipe_with_limit': [allowedLike],
        'guest_swipes.maybeSingle': [{ data: null, error: null }],
      });

      await expect(
        service.submitSwipeDecision('me-user', baseSwipe),
      ).resolves.toMatchObject({ like_limit: null, limit_reached: false });
      expect(rpc).toHaveBeenCalledWith(
        'submit_guest_swipe_with_limit',
        expect.objectContaining({ p_enforce_like_limit: false }),
      );
    });

    it('asks the database to limit likes with LIKE_LIMIT_ENABLED=true', async () => {
      process.env.LIKE_LIMIT_ENABLED = 'true';
      const { service, rpc } = createServiceWithScript({
        ...attendingScript(),
        'rpc.submit_guest_swipe_with_limit': [allowedLike],
        'guest_swipes.maybeSingle': [{ data: null, error: null }],
      });

      await service.submitSwipeDecision('me-user', baseSwipe);
      expect(rpc).toHaveBeenCalledWith(
        'submit_guest_swipe_with_limit',
        expect.objectContaining({ p_enforce_like_limit: true }),
      );
    });

    it('calls the function without the flag until its migration is applied', async () => {
      const { service, rpc } = createServiceWithScript({
        ...attendingScript(),
        'rpc.submit_guest_swipe_with_limit': [
          {
            data: null,
            error: {
              code: 'PGRST202',
              message:
                'Could not find the function public.submit_guest_swipe_with_limit',
            },
          },
          {
            ...allowedLike,
            data: { ...allowedLike.data, like_limit: 4, likes_used: 2 },
          },
        ],
        'guest_swipes.maybeSingle': [{ data: null, error: null }],
      });

      await expect(
        service.submitSwipeDecision('me-user', baseSwipe),
      ).resolves.toMatchObject({ like_limit: 4, likes_used: 2 });
      expect(rpc).toHaveBeenCalledTimes(2);
      expect(rpc.mock.calls[1][1]).not.toHaveProperty('p_enforce_like_limit');
    });
  });

  it('returns non-match snapshot when reciprocal like does not exist', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: true,
            was_already_liked: false,
            likes_used: 2,
            like_limit: 4,
            eligible_guest_count: 20,
            limit_reached: false,
          },
          error: null,
        },
      ],
      'guest_swipes.maybeSingle': [{ data: null, error: null }],
    };

    const { service } = createServiceWithScript(script);

    await expect(
      service.submitSwipeDecision('me-user', baseSwipe),
    ).resolves.toEqual({
      matched: false,
      match_id: null,
      was_already_liked: false,
      likes_used: 2,
      like_limit: 4,
      eligible_guest_count: 20,
      limit_reached: false,
    });
  });

  it('returns existing match id when reciprocal like exists and match is present', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: true,
            was_already_liked: true,
            likes_used: 3,
            like_limit: 4,
            eligible_guest_count: 20,
            limit_reached: false,
          },
          error: null,
        },
      ],
      'guest_swipes.maybeSingle': [{ data: { id: 10 }, error: null }],
      'matches.maybeSingle': [{ data: { id: 55 }, error: null }],
    };

    const { service, inboxPush } = createServiceWithScript(script);

    await expect(
      service.submitSwipeDecision('me-user', baseSwipe),
    ).resolves.toEqual({
      matched: true,
      match_id: 55,
      was_already_liked: true,
      likes_used: 3,
      like_limit: 4,
      eligible_guest_count: 20,
      limit_reached: false,
    });
    // The guests heard about it when it was made.
    expect(inboxPush.matchCreated).not.toHaveBeenCalled();
  });

  it('tells both guests’ apps about a new match', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: true,
            was_already_liked: false,
            likes_used: 1,
            like_limit: 3,
            eligible_guest_count: 10,
            limit_reached: false,
          },
          error: null,
        },
      ],
      'guest_swipes.maybeSingle': [{ data: { id: 9 }, error: null }],
      'matches.maybeSingle': [{ data: null, error: null }],
      'matches.single': [{ data: { id: 81 }, error: null }],
    };

    const { service, inboxPush } = createServiceWithScript(script);

    await expect(
      service.submitSwipeDecision('me-user', baseSwipe),
    ).resolves.toMatchObject({ matched: true, match_id: 81 });
    expect(inboxPush.matchCreated).toHaveBeenCalledTimes(1);
    expect(inboxPush.matchCreated).toHaveBeenCalledWith([
      'me-user',
      'other-user',
    ]);
  });

  it('handles concurrent match creation unique-violation race', async () => {
    const script = {
      ...attendingScript(),
      'rpc.submit_guest_swipe_with_limit': [
        {
          data: {
            allowed: true,
            was_already_liked: false,
            likes_used: 1,
            like_limit: 3,
            eligible_guest_count: 10,
            limit_reached: false,
          },
          error: null,
        },
      ],
      'guest_swipes.maybeSingle': [{ data: { id: 9 }, error: null }],
      'matches.maybeSingle': [{ data: null, error: null }],
      'matches.single': [
        { data: null, error: { code: '23505' } },
        { data: { id: 72 }, error: null },
      ],
    };

    const { service, inboxPush } = createServiceWithScript(script);

    await expect(
      service.submitSwipeDecision('me-user', baseSwipe),
    ).resolves.toEqual({
      matched: true,
      match_id: 72,
      was_already_liked: false,
      likes_used: 1,
      like_limit: 3,
      eligible_guest_count: 10,
      limit_reached: false,
    });
    // The request that inserted it told the guests.
    expect(inboxPush.matchCreated).not.toHaveBeenCalled();
  });
});

describe('MatchesService getMyMatches', () => {
  const hoursFromNow = (hours: number) =>
    new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

  // One of me-user's matches, at an event that is still on, with the chat
  // embedded as given.
  function matchRow(id: number, chats: unknown) {
    return {
      id,
      guest_id_1: 'me-user',
      guest_id_2: `other-${id}`,
      matched_at: hoursFromNow(-1),
      guest1: { user_id: 'me-user', user: { first_name: 'Me' } },
      guest2: { user_id: `other-${id}`, user: { first_name: 'Ana' } },
      event: {
        id: 'event-1',
        title: 'Jazz night',
        end_date_time: hoursFromNow(3),
        venue: null,
      },
      chats,
    };
  }

  // Awaiting the matches query gives these rows, as supabase-js does.
  // blockedIds: the guests me-user blocked or was blocked by.
  function createServiceWithRows(rows: unknown[], blockedIds: string[] = []) {
    const query = {
      select: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(resolve),
    };
    const supabaseService = {
      getClient: () => ({ from: () => query }),
    } as unknown as SupabaseService;
    const guestSafety = {
      blockedUserIds: jest.fn(() => Promise.resolve(new Set(blockedIds))),
    };
    return {
      service: new MatchesService(
        supabaseService,
        guestSafety as unknown as GuestSafetyService,
        new InboxPushService(),
      ),
      query,
    };
  }

  const newestMessage = {
    id: '7f9d3c1e-2a4b-4c5d-8e6f-0a1b2c3d4e5f',
    message: 'See you at the bar',
    sender_id: 'other-1',
    sent_at: '2026-10-20T18:30:00+00:00',
  };

  // chats.match_id is unique, so PostgREST sends the chat as one object.
  it('returns the chat and its newest message', async () => {
    const { service } = createServiceWithRows([
      matchRow(1, { id: 'chat-1', chat_messages: [newestMessage] }),
    ]);

    const [match] = await service.getMyMatches('me-user');

    expect(match).toMatchObject({
      id: 1,
      chat_id: 'chat-1',
      has_messages: true,
      last_message: {
        id: '7f9d3c1e-2a4b-4c5d-8e6f-0a1b2c3d4e5f',
        text: 'See you at the bar',
        sender_id: 'other-1',
        sent_at: '2026-10-20T18:30:00+00:00',
      },
    });
  });

  it('returns the chat id and no message for a chat with no messages', async () => {
    const { service } = createServiceWithRows([
      matchRow(2, { id: 'chat-2', chat_messages: [] }),
    ]);

    const [match] = await service.getMyMatches('me-user');

    expect(match).toMatchObject({
      chat_id: 'chat-2',
      has_messages: false,
      last_message: null,
    });
  });

  it('returns no chat for a match without one', async () => {
    const { service } = createServiceWithRows([matchRow(3, null)]);

    const [match] = await service.getMyMatches('me-user');

    expect(match).toMatchObject({
      chat_id: null,
      has_messages: false,
      last_message: null,
    });
  });

  it('also reads a chat embedded as an array', async () => {
    const { service } = createServiceWithRows([
      matchRow(4, [{ id: 'chat-4', chat_messages: [newestMessage] }]),
    ]);

    const [match] = await service.getMyMatches('me-user');

    expect(match).toMatchObject({
      chat_id: 'chat-4',
      has_messages: true,
      last_message: { text: 'See you at the bar' },
    });
  });

  // TASK-001: a block either way takes the match out of both inboxes.
  it('leaves out matches with a guest blocked either way', async () => {
    const { service } = createServiceWithRows(
      [matchRow(5, null), matchRow(6, null), matchRow(7, null)],
      ['other-6'],
    );

    const matches = await service.getMyMatches('me-user');

    expect(matches.map((match) => match.id)).toEqual([5, 7]);
  });

  it('leaves out matches an admin clean-up archived', async () => {
    const { service } = createServiceWithRows([
      matchRow(5, null),
      { ...matchRow(6, null), archived_at: hoursFromNow(-0.5) },
      // Before the archive migration the column isn't there at all.
      matchRow(7, null),
    ]);

    const matches = await service.getMyMatches('me-user');

    expect(matches.map((match) => match.id)).toEqual([5, 7]);
  });

  it("reads only each chat's newest message", async () => {
    const { service, query } = createServiceWithRows([]);

    await service.getMyMatches('me-user');

    expect(query.order).toHaveBeenCalledWith('sent_at', {
      referencedTable: 'chats.chat_messages',
      ascending: false,
    });
    expect(query.limit).toHaveBeenCalledWith(1, {
      referencedTable: 'chats.chat_messages',
    });
  });
});
