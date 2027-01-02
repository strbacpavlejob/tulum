import { Injectable } from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';
import {
  PromotionChannel,
  WeekPromotion,
  weekStart,
  weekWindow,
} from './instagram-promotion-rules';

/*
 * The history of what Tulum's Instagram promoted, shared by the Stories and
 * the weekly posts: an event is promoted once in each channel, a story, a
 * group's post or the week's overview
 * (migrations/20261126213507_social_media_publications.sql and
 * 20261230203512_social_media_publications_channels.sql). Until the second
 * is applied the table has no channel or week, and an event is promoted
 * once, as before.
 */

const TABLE = 'social_media_publications';

/* Tulum's Instagram is the only account the API posts on so far. */
const PLATFORM = 'instagram';

/* Instagram's errors can be long; the column takes 1,000 characters. */
const MAX_ERROR_LENGTH = 500;

/* What happened to a post is written after Instagram has answered, so a
 * write that fails is tried again, after 1 and then 2 seconds. */
const WRITE_TRIES = 3;
const WRITE_RETRY_MS = 1_000;

export type PublicationFormat = 'story' | 'feed';

export type PublicationStatus = 'publishing' | 'published' | 'unknown';

/** The channels a run claims events in so far; phase 6 adds the reels. */
export type ClaimChannel = Exclude<PromotionChannel, 'reel'>;

/** An event a story or post shows, is about to show, or may have shown. */
export interface Publication {
  eventId: string;
  title: string;
  venueId: string;
  /** A reel's rows are 'reel' (recordReel). */
  format: PublicationFormat | 'reel';
  /** Null before the channels' migration: the event is out of every channel. */
  channel: PromotionChannel | null;
  status: PublicationStatus;
  runKey: string;
  createdAt: string;
}

/** The table isn't there yet: its migration isn't applied. */
export class PublicationHistoryMissingError extends Error {
  constructor() {
    super(
      'social_media_publications is missing: apply migrations/20261126213507_social_media_publications.sql',
    );
  }
}

interface PublicationRow {
  event_id: string;
  format: PublicationFormat | 'reel';
  channel?: PromotionChannel;
  status: PublicationStatus;
  run_key: string;
  created_at: string;
  events: { title: string; venue_id: string } | null;
}

const LEGACY_COLUMNS =
  'event_id, format, status, run_key, created_at, events!inner(title, venue_id)';

const PUBLICATION_COLUMNS = `channel, ${LEGACY_COLUMNS}`;

/* The unique key a claim relies on, with the channels and before them. */
const CLAIM_KEY = 'event_id,platform,channel,week_start';
const LEGACY_CLAIM_KEY = 'event_id,platform';

/* PostgREST's and Postgres's answers for a column that isn't there: the
 * channels' migration isn't applied. */
function isMissingColumn(error: { code?: string } | null): boolean {
  return ['PGRST204', '42703'].includes(error?.code ?? '');
}

@Injectable()
export class PublicationHistoryService {
  /* Waits between a write's tries; the specs replace it. */
  private sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  constructor(private readonly supabaseService: SupabaseService) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  /**
   * The promoted events that start from `from` until `until`, in every
   * channel: promotedIn (instagram-promotion-rules.ts) keeps a channel's.
   */
  async promotedEvents(from: Date, until: Date): Promise<Publication[]> {
    return this.readPublications('read the promoted events', (columns) =>
      this.db
        .from(TABLE)
        .select(columns)
        .eq('platform', PLATFORM)
        .gte('events.start_date_time', from.toISOString())
        .lt('events.start_date_time', until.toISOString()),
    );
  }

  /** The stories made since `since`, newest first. */
  async storiesSince(since: Date): Promise<Publication[]> {
    return this.readPublications('read the recent stories', (columns) =>
      this.db
        .from(TABLE)
        .select(columns)
        .eq('platform', PLATFORM)
        .eq('format', 'story')
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: false }),
    );
  }

  /**
   * The promotions made in the week `now` is in, Monday to Sunday in
   * Belgrade, each with its event's venue: what the weekly venue limit
   * counts (venuePromotionCounts).
   */
  async weekPromotions(now = new Date()): Promise<WeekPromotion[]> {
    const week = weekWindow(now);
    const rows = await this.readPublications(
      "read the week's promotions",
      (columns) =>
        this.db
          .from(TABLE)
          .select(columns)
          .eq('platform', PLATFORM)
          .gte('created_at', week.from.toISOString())
          .lt('created_at', week.until.toISOString()),
    );
    return rows.map((row) => ({
      venueId: row.venueId,
      channel: row.channel,
      runKey: row.runKey,
    }));
  }

  /* Reads rows with their channel, or without it before its migration. */
  private async readPublications(
    what: string,
    query: (columns: string) => PromiseLike<{
      data: unknown;
      error: { code?: string; message: string } | null;
    }>,
  ): Promise<Publication[]> {
    let { data, error } = await query(PUBLICATION_COLUMNS);
    if (isMissingColumn(error)) ({ data, error } = await query(LEGACY_COLUMNS));
    if (error) throw historyError(error, what);
    return toPublications(data);
  }

  /**
   * Whether a run whose key starts with runKeyPrefix has claimed, published
   * or maybe published anything, e.g. "story:2026-11-27T10:00:" for any
   * run of that slot. Failed runs leave nothing.
   */
  async hasRun(runKeyPrefix: string): Promise<boolean> {
    const { count, error } = await this.db
      .from(TABLE)
      .select('event_id', { count: 'exact', head: true })
      .eq('platform', PLATFORM)
      .like('run_key', `${runKeyPrefix}%`);
    if (error) throw historyError(error, 'look up the runs');
    return (count ?? 0) > 0;
  }

  /**
   * Claims events in a channel for a run that is about to publish them, and
   * returns the ones it got: an event another run has claimed or promoted
   * in the channel this week is left out (before the channels' migration,
   * in any channel, ever). The table's unique key makes the claim atomic.
   */
  async claim(
    eventIds: readonly string[],
    channel: ClaimChannel,
    runKey: string,
    now = new Date(),
  ): Promise<Set<string>> {
    if (eventIds.length === 0) return new Set();
    const format: PublicationFormat = channel === 'story' ? 'story' : 'feed';
    const upsert = (withChannel: boolean) =>
      this.db
        .from(TABLE)
        .upsert(
          eventIds.map((eventId) => ({
            event_id: eventId,
            platform: PLATFORM,
            format,
            ...(withChannel ? { channel, week_start: weekStart(now) } : {}),
            status: 'publishing',
            run_key: runKey,
          })),
          {
            onConflict: withChannel ? CLAIM_KEY : LEGACY_CLAIM_KEY,
            ignoreDuplicates: true,
          },
        )
        .select('event_id');
    let { data, error } = await upsert(true);
    if (isMissingColumn(error)) ({ data, error } = await upsert(false));
    if (error) throw historyError(error, 'claim the events');
    return new Set(
      ((data ?? []) as { event_id: string }[]).map((row) => row.event_id),
    );
  }

  /**
   * Records the events of a reel that is up, or may be (media null), in the
   * reel channel: reels claim nothing before they publish (their own
   * history, social_media_videos, keeps a reel from repeating an event), so
   * their rows are written once Instagram has answered. An event already in
   * a reel this week is left as it is. Before the channels' migration there
   * is no reel channel, and nothing is written.
   */
  async recordReel(
    eventIds: readonly string[],
    runKey: string,
    media: { mediaId: string; permalink: string | null } | null,
    now = new Date(),
  ): Promise<void> {
    if (eventIds.length === 0) return;
    await this.withRetries(async () => {
      const { error } = await this.db.from(TABLE).upsert(
        eventIds.map((eventId) => ({
          event_id: eventId,
          platform: PLATFORM,
          format: 'reel',
          channel: 'reel',
          week_start: weekStart(now),
          run_key: runKey,
          ...(media
            ? {
                status: 'published',
                media_id: media.mediaId,
                permalink: media.permalink,
                published_at: now.toISOString(),
              }
            : { status: 'unknown' }),
        })),
        { onConflict: CLAIM_KEY, ignoreDuplicates: true },
      );
      if (isMissingColumn(error)) return;
      if (error) throw historyError(error, "record the reel's events");
    });
  }

  /** Instagram confirmed the post: the run's events are promoted. */
  async markPublished(
    eventIds: readonly string[],
    runKey: string,
    media: { mediaId: string; permalink: string | null },
    now = new Date(),
  ): Promise<void> {
    await this.updateClaims(eventIds, runKey, 'mark them published', {
      status: 'published',
      media_id: media.mediaId,
      permalink: media.permalink,
      published_at: now.toISOString(),
    });
  }

  /** The post may have gone out: its events stay claimed, for good. */
  async markUnknown(
    eventIds: readonly string[],
    runKey: string,
    error: string,
  ): Promise<void> {
    await this.updateClaims(eventIds, runKey, 'mark them unknown', {
      status: 'unknown',
      error: error.slice(0, MAX_ERROR_LENGTH),
    });
  }

  /** Nothing went out: the run's claims go, and the events can be promoted later. */
  async release(eventIds: readonly string[], runKey: string): Promise<void> {
    if (eventIds.length === 0) return;
    await this.withRetries(async () => {
      const { error } = await this.db
        .from(TABLE)
        .delete()
        .eq('platform', PLATFORM)
        .eq('run_key', runKey)
        .eq('status', 'publishing')
        .in('event_id', [...eventIds]);
      if (error) throw historyError(error, 'release the events');
    });
  }

  private async updateClaims(
    eventIds: readonly string[],
    runKey: string,
    what: string,
    values: Record<string, string | null>,
  ): Promise<void> {
    if (eventIds.length === 0) return;
    await this.withRetries(async () => {
      const { error } = await this.db
        .from(TABLE)
        .update(values)
        .eq('platform', PLATFORM)
        .eq('run_key', runKey)
        .eq('status', 'publishing')
        .in('event_id', [...eventIds]);
      if (error) throw historyError(error, what);
    });
  }

  /* A missing table won't appear between tries, so it is final. */
  private async withRetries(write: () => Promise<void>): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await write();
      } catch (error) {
        if (
          attempt >= WRITE_TRIES ||
          error instanceof PublicationHistoryMissingError
        ) {
          throw error;
        }
        await this.sleep(WRITE_RETRY_MS * attempt);
      }
    }
  }
}

function toPublications(data: unknown): Publication[] {
  return ((data ?? []) as unknown as PublicationRow[]).flatMap(
    (row): Publication[] =>
      row.events
        ? [
            {
              eventId: row.event_id,
              title: row.events.title,
              venueId: row.events.venue_id,
              format: row.format,
              channel: row.channel ?? null,
              status: row.status,
              runKey: row.run_key,
              createdAt: row.created_at,
            },
          ]
        : [],
  );
}

function historyError(
  error: { code?: string; message: string },
  what: string,
): Error {
  return isMissingTableOrColumn(error)
    ? new PublicationHistoryMissingError()
    : new Error(`Couldn't ${what} in ${TABLE}: ${error.message}`);
}
