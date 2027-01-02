import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';
import {
  ContentLifecycle,
  ContentSpec,
  hasLifecycleExpiry,
  isRemovable,
  MediaFormat,
} from './instagram-content-lifecycle';
import { PublishResult } from './instagram-graph.service';
import type { PostEvent } from './instagram-post-rules';

/*
 * The ledger of what the API puts on Instagram
 * (migrations/20261230134017_social_media_posts.sql): a row per media item,
 * with its lifecycle and expiry. The carousels and stories begin their row
 * before media_publish and settle it with Instagram's answer; the reels
 * record theirs once they are up. The ledger only records: a publication
 * goes out as it did before whether or not its row can be written, so
 * until the migration is applied, or while Supabase doesn't answer, posts
 * go out unrecorded, which leaves them up for good rather than ever taking
 * down the wrong one. docs/instagram-content-lifecycle.md.
 */

const TABLE = 'social_media_posts';

const MIGRATION = 'migrations/20261230134017_social_media_posts.sql';

/* Tulum's Instagram is the only account the API publishes on. */
const PLATFORM = 'instagram';

/* Instagram's errors can be long; the columns take 1,000 characters, and
 * a caption 2,200 (Instagram's own limit). */
const MAX_ERROR_LENGTH = 500;
const MAX_CAPTION_LENGTH = 2_200;

/* A write is tried again after 1 and then 2 seconds. */
const WRITE_TRIES = 3;
const WRITE_RETRY_MS = 1_000;

/* Rows whose publication waits for an outcome, oldest first. */
const OPEN_STATUSES: PublicationStatus[] = ['publishing', 'unknown'];

export type PublicationStatus =
  | 'publishing'
  | 'published'
  | 'failed'
  | 'unknown';

/** How a row's media ID is known: only the first and last may be deleted through the API. */
export type MediaIdSource = 'publish_response' | 'recovered' | 'confirmed';

export type RemovalStatus =
  | 'none'
  | 'scheduled'
  | 'removing'
  | 'manual'
  | 'removed'
  | 'kept';

/** An event a publication showed, kept with it. */
export interface LedgerEvent {
  id: string;
  title: string;
  venueId: string;
  venue: string;
  instagramHandle?: string | null;
  startsAt: string;
}

/** A publication about to go out, or just up. */
export interface LedgerPublication {
  content: ContentSpec;
  /** Its run, as in the publishing history, e.g. feed:2026-12-28:week:mjb1x2k. */
  runKey: string;
  caption: string | null;
  events: LedgerEvent[];
  /** A carousel's items. */
  itemCount?: number | null;
  /** A reel's video. */
  videoId?: string | null;
  /** A venue feature's venue. */
  venue?: Record<string, unknown> | null;
  /**
   * Content that goes out once names itself here: the ledger refuses a
   * second row while the first is up or may be, so begin() returns null.
   */
  dedupeKey?: string | null;
  /** When its attempt started. */
  startedAt: Date;
}

/** A row begun for a publication, to settle with Instagram's answer. */
export interface LedgerEntry {
  id: string;
  lifecycle: ContentLifecycle;
}

/** What recovering an unclear publication found. */
export interface RecoveryNote {
  /** What happened, or why no post was taken. */
  note: string;
  /** The container's status_code, when it was read. */
  container?: string;
  /** Posts on the account that could be the publication's, for a person. */
  candidates?: {
    mediaId: string;
    permalink: string | null;
    timestamp: string | null;
    captionMatches: boolean;
  }[];
}

/** A publication that is up, or may be, recorded in one write (a reel's). */
export type LedgerOutcome =
  | {
      status: 'published';
      mediaId: string;
      permalink: string | null;
      source: 'publish_response' | 'recovered';
      publishedAt: Date;
      accountId?: string;
      containerId?: string;
      recovery?: RecoveryNote;
    }
  | {
      status: 'unknown';
      error: string;
      accountId?: string;
      containerId?: string;
      recovery?: RecoveryNote;
    };

/** A row of the ledger. */
export interface LedgerPost {
  id: string;
  accountId: string | null;
  contentType: string;
  kind: string | null;
  campaignId: string | null;
  mediaFormat: MediaFormat;
  lifecycle: ContentLifecycle;
  contentDate: string;
  runKey: string;
  caption: string | null;
  itemCount: number | null;
  events: LedgerEvent[];
  videoId: string | null;
  publicationStatus: PublicationStatus;
  containerId: string | null;
  mediaId: string | null;
  mediaIdSource: MediaIdSource | null;
  permalink: string | null;
  publishStartedAt: string;
  publishedAt: string | null;
  publicationError: string | null;
  recovery: RecoveryNote | null;
  recoveryAttempts: number;
  recoveryCheckedAt: string | null;
  expiresAt: string | null;
  removalStatus: RemovalStatus;
  removalMethod: RemovalMethod | null;
  removalAttempts: number;
  nextRemovalAt: string | null;
  removalClaimToken: string | null;
  removalClaimedAt: string | null;
  removalError: string | null;
  removedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** How a post was taken down. */
export type RemovalMethod = 'api' | 'manual' | 'already_gone';

/** What a compare-and-set update expects the row to be. */
export interface LedgerExpectation {
  publicationStatus: PublicationStatus[];
  /** The media ID it has; null for none. */
  mediaId: string | null;
  recoveryAttempts?: number;
  removalStatus?: RemovalStatus[];
  /** The removal claim it holds; null for none. */
  removalClaimToken?: string | null;
}

/** The table isn't there yet: its migration isn't applied. */
export class ContentLedgerMissingError extends Error {
  constructor() {
    super(`${TABLE} is missing: apply ${MIGRATION}`);
  }
}

/** Another row already has this media item. */
export class MediaAlreadyRecordedError extends Error {
  constructor(mediaId: string) {
    super(`Another row of ${TABLE} already has media ${mediaId}`);
  }
}

interface PostRow {
  id: string;
  account_id: string | null;
  content_type: string;
  kind: string | null;
  campaign_id: string | null;
  media_format: MediaFormat;
  lifecycle: ContentLifecycle;
  content_date: string;
  run_key: string;
  caption: string | null;
  item_count: number | null;
  events: LedgerEvent[] | null;
  video_id: string | null;
  publication_status: PublicationStatus;
  container_id: string | null;
  media_id: string | null;
  media_id_source: MediaIdSource | null;
  permalink: string | null;
  publish_started_at: string;
  published_at: string | null;
  publication_error: string | null;
  recovery: RecoveryNote | null;
  recovery_attempts: number;
  recovery_checked_at: string | null;
  expires_at: string | null;
  removal_status: RemovalStatus;
  removal_method: RemovalMethod | null;
  removal_attempts: number;
  next_removal_at: string | null;
  removal_claim_token: string | null;
  removal_claimed_at: string | null;
  removal_error: string | null;
  removed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DbError {
  code?: string;
  message: string;
  details?: string | null;
}

@Injectable()
export class InstagramContentLedgerService {
  private readonly logger = new Logger(InstagramContentLedgerService.name);

  /* Waits between a write's tries; the specs replace it. */
  private sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  /* The missing table is logged once per process, not on every post. */
  private missingLogged = false;

  constructor(private readonly supabaseService: SupabaseService) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  /**
   * Writes a publication's row ('publishing') before media_publish. Null,
   * and the publication goes ahead unrecorded, when the ledger can't take
   * it. Never throws.
   */
  async begin(publication: LedgerPublication): Promise<LedgerEntry | null> {
    if (!this.validLifecycle(publication)) return null;
    const id = randomUUID();
    try {
      await this.withRetries(async () => {
        const { error } = await this.db
          .from(TABLE)
          .insert({ id, ...publicationRow(publication) });
        // A try whose answer was lost may have written the row already.
        if (error && !isOwnDuplicate(error)) {
          throw ledgerError(error, 'begin a row');
        }
      });
      return { id, lifecycle: publication.content.lifecycle };
    } catch (error) {
      this.notWritten('begin', error, { runKey: publication.runKey });
      return null;
    }
  }

  /**
   * Records Instagram's answer on a begun row: published with its media,
   * failed, or unknown. A row the recovery found first keeps what it found.
   * Never throws: a row left unsettled is found by the recovery.
   */
  async settle(
    entry: LedgerEntry | null,
    result: PublishResult,
    at = new Date(),
  ): Promise<void> {
    if (!entry) return;
    const target = {
      ...(result.accountId ? { account_id: result.accountId } : {}),
      ...(result.containerId ? { container_id: result.containerId } : {}),
    };
    const values: Record<string, unknown> =
      result.status === 'published'
        ? {
            ...target,
            publication_status: 'published',
            media_id: result.mediaId,
            media_id_source: 'publish_response',
            permalink: result.permalink,
            published_at: at.toISOString(),
            publication_error: null,
            removal_status: isRemovable(entry.lifecycle) ? 'scheduled' : 'none',
          }
        : {
            ...target,
            publication_status: result.status,
            publication_error: result.error.slice(0, MAX_ERROR_LENGTH),
          };
    try {
      const changed = await this.withRetries(() =>
        this.update(
          entry.id,
          { publicationStatus: OPEN_STATUSES, mediaId: null },
          values,
        ),
      );
      if (!changed) {
        this.log('warn', 'row-not-settled', {
          id: entry.id,
          status: result.status,
          reason: 'it was settled already, or recovered',
        });
      }
    } catch (error) {
      // The log keeps what Instagram said, so the row can be put right.
      this.notWritten('settle', error, {
        id: entry.id,
        status: result.status,
        ...(result.status === 'published'
          ? { mediaId: result.mediaId, permalink: result.permalink }
          : {}),
      });
    }
  }

  /**
   * A publication that is up, or may be, recorded in one write: a reel,
   * which keeps its own steps in social_media_video_publications. Never
   * throws.
   */
  async record(
    publication: LedgerPublication,
    outcome: LedgerOutcome,
  ): Promise<void> {
    if (!this.validLifecycle(publication)) return;
    const id = randomUUID();
    const lifecycle = publication.content.lifecycle;
    try {
      const values: Record<string, unknown> = {
        id,
        ...publicationRow(publication),
        ...(outcome.accountId ? { account_id: outcome.accountId } : {}),
        ...(outcome.containerId ? { container_id: outcome.containerId } : {}),
        ...(outcome.recovery ? { recovery: outcome.recovery } : {}),
        ...(outcome.status === 'published'
          ? {
              publication_status: 'published',
              media_id: outcome.mediaId,
              media_id_source: outcome.source,
              permalink: outcome.permalink,
              published_at: outcome.publishedAt.toISOString(),
              removal_status: isRemovable(lifecycle) ? 'scheduled' : 'none',
            }
          : {
              publication_status: 'unknown',
              publication_error: outcome.error.slice(0, MAX_ERROR_LENGTH),
            }),
      };
      await this.withRetries(async () => {
        const { error } = await this.db.from(TABLE).insert(values);
        if (error && !isOwnDuplicate(error)) {
          if (outcome.status === 'published' && isMediaDuplicate(error)) {
            throw new MediaAlreadyRecordedError(outcome.mediaId);
          }
          throw ledgerError(error, 'record a publication');
        }
      });
    } catch (error) {
      this.notWritten('record', error, {
        runKey: publication.runKey,
        status: outcome.status,
        ...(outcome.status === 'published'
          ? { mediaId: outcome.mediaId, permalink: outcome.permalink }
          : {}),
      });
    }
  }

  /**
   * Rows still waiting for an outcome without a known post: publishing, or
   * unknown, oldest first, that have had fewer than `maxAttempts` checks.
   */
  async openPublications(
    maxAttempts: number,
    limit = 20,
  ): Promise<LedgerPost[]> {
    const { data, error } = await this.db
      .from(TABLE)
      .select('*')
      .eq('platform', PLATFORM)
      .in('publication_status', OPEN_STATUSES)
      .is('media_id', null)
      .lt('recovery_attempts', maxAttempts)
      .order('publish_started_at', { ascending: true })
      .limit(limit);
    if (error) throw ledgerError(error, 'read the open publications');
    return ((data ?? []) as PostRow[]).map(toPost);
  }

  /**
   * Removable posts whose expiry has passed and that are waiting to be
   * taken down, oldest expiry first. A failed deletion's row waits for its
   * next try, which the caller checks.
   */
  async dueRemovals(now: Date, limit: number): Promise<LedgerPost[]> {
    const { data, error } = await this.db
      .from(TABLE)
      .select('*')
      .eq('platform', PLATFORM)
      .eq('removal_status', 'scheduled')
      .lte('expires_at', now.toISOString())
      .order('expires_at', { ascending: true })
      .limit(limit);
    if (error) throw ledgerError(error, 'read the due removals');
    return ((data ?? []) as PostRow[]).map(toPost);
  }

  /** Removals a cleanup run claimed before `before` and never finished. */
  async staleRemovals(before: Date): Promise<LedgerPost[]> {
    const { data, error } = await this.db
      .from(TABLE)
      .select('*')
      .eq('platform', PLATFORM)
      .eq('removal_status', 'removing')
      .lt('removal_claimed_at', before.toISOString());
    if (error) throw ledgerError(error, 'read the unfinished removals');
    return ((data ?? []) as PostRow[]).map(toPost);
  }

  /**
   * The ledger's rows, newest first; of one publication status or removal
   * status if given.
   */
  async list(
    status?: PublicationStatus,
    limit = 50,
    removal?: RemovalStatus,
  ): Promise<LedgerPost[]> {
    let query = this.db
      .from(TABLE)
      .select('*')
      .eq('platform', PLATFORM)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (status) query = query.eq('publication_status', status);
    if (removal) query = query.eq('removal_status', removal);
    const { data, error } = await query;
    if (error) throw ledgerError(error, 'read the posts');
    return ((data ?? []) as PostRow[]).map(toPost);
  }

  async get(id: string): Promise<LedgerPost | null> {
    const { data, error } = await this.db
      .from(TABLE)
      .select('*')
      .eq('id', id)
      .maybeSingle<PostRow>();
    if (error) throw ledgerError(error, 'read a post');
    return data ? toPost(data) : null;
  }

  /**
   * The dedupe keys of a content type's rows that are up, or may be: what
   * a venue feature must not show again. Throws ContentLedgerMissingError
   * without the table.
   */
  async activeDedupeKeys(contentType: string): Promise<Set<string>> {
    const { data, error } = await this.db
      .from(TABLE)
      .select('dedupe_key')
      .eq('platform', PLATFORM)
      .eq('content_type', contentType)
      .in('publication_status', ['publishing', 'published', 'unknown'])
      .not('dedupe_key', 'is', null);
    if (error) throw ledgerError(error, 'read the dedupe keys');
    return new Set(
      ((data ?? []) as { dedupe_key: string }[]).map((row) => row.dedupe_key),
    );
  }

  /** Whether a row already has this media item. */
  async hasMedia(mediaId: string): Promise<boolean> {
    const { count, error } = await this.db
      .from(TABLE)
      .select('id', { count: 'exact', head: true })
      .eq('platform', PLATFORM)
      .eq('media_id', mediaId);
    if (error) throw ledgerError(error, 'look up a media item');
    return (count ?? 0) > 0;
  }

  /**
   * Changes a row only if it is still as expected (compare-and-set), so
   * that two workers can't both take a step; true when it changed.
   */
  async update(
    id: string,
    expect: LedgerExpectation,
    values: Record<string, unknown>,
  ): Promise<boolean> {
    let query = this.db
      .from(TABLE)
      .update(values)
      .eq('id', id)
      .in('publication_status', expect.publicationStatus);
    query =
      expect.mediaId === null
        ? query.is('media_id', null)
        : query.eq('media_id', expect.mediaId);
    if (expect.recoveryAttempts !== undefined) {
      query = query.eq('recovery_attempts', expect.recoveryAttempts);
    }
    if (expect.removalStatus) {
      query = query.in('removal_status', expect.removalStatus);
    }
    if (expect.removalClaimToken !== undefined) {
      query =
        expect.removalClaimToken === null
          ? query.is('removal_claim_token', null)
          : query.eq('removal_claim_token', expect.removalClaimToken);
    }
    const { data, error } = await query.select('id');
    if (error) {
      if (isMediaDuplicate(error) && typeof values.media_id === 'string') {
        throw new MediaAlreadyRecordedError(values.media_id);
      }
      throw ledgerError(error, 'update a post');
    }
    return ((data ?? []) as unknown[]).length > 0;
  }

  /* A publication's lifecycle must have the expiry it asks for; one that
   * doesn't goes out unrecorded, so that it is never taken down. */
  private validLifecycle(publication: LedgerPublication): boolean {
    if (hasLifecycleExpiry(publication.content)) return true;
    this.log('error', 'invalid-lifecycle', {
      runKey: publication.runKey,
      lifecycle: publication.content.lifecycle,
      expiresAt: publication.content.expiresAt?.toISOString() ?? null,
      campaignId: publication.content.campaignId,
    });
    return false;
  }

  /* A missing table won't appear between tries, nor will a media item
   * recorded twice, so both are final. */
  private async withRetries<T>(write: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await write();
      } catch (error) {
        if (
          attempt >= WRITE_TRIES ||
          error instanceof ContentLedgerMissingError ||
          error instanceof MediaAlreadyRecordedError
        ) {
          throw error;
        }
        await this.sleep(WRITE_RETRY_MS * attempt);
      }
    }
  }

  private notWritten(
    step: string,
    error: unknown,
    fields: Record<string, unknown>,
  ): void {
    if (error instanceof ContentLedgerMissingError) {
      if (this.missingLogged) return;
      this.missingLogged = true;
      this.log('warn', 'ledger-missing', {
        step,
        error: error.message,
        effect: 'posts go out unrecorded until the migration is applied',
      });
      return;
    }
    this.log('error', 'ledger-not-written', {
      step,
      ...fields,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  /* One line per happening: its name, then its fields as JSON. */
  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`instagram-content.${event} ${JSON.stringify(fields)}`);
  }
}

/** What the ledger keeps of an event a post or story showed. */
export function ledgerEvent(event: PostEvent): LedgerEvent {
  return {
    id: event.id,
    title: event.title,
    venueId: event.venueId,
    venue: event.venueName,
    instagramHandle: event.instagramHandle,
    startsAt: event.startsAt,
  };
}

function publicationRow(publication: LedgerPublication) {
  const { content } = publication;
  return {
    platform: PLATFORM,
    content_type: content.contentType,
    kind: content.kind,
    campaign_id: content.campaignId,
    media_format: content.mediaFormat,
    lifecycle: content.lifecycle,
    content_date: content.contentDate,
    expires_at: content.expiresAt?.toISOString() ?? null,
    run_key: publication.runKey,
    caption: publication.caption?.slice(0, MAX_CAPTION_LENGTH) ?? null,
    item_count: publication.itemCount ?? null,
    events: publication.events,
    video_id: publication.videoId ?? null,
    venue: publication.venue ?? null,
    dedupe_key: publication.dedupeKey ?? null,
    publish_started_at: publication.startedAt.toISOString(),
  };
}

function toPost(row: PostRow): LedgerPost {
  return {
    id: row.id,
    accountId: row.account_id,
    contentType: row.content_type,
    kind: row.kind,
    campaignId: row.campaign_id,
    mediaFormat: row.media_format,
    lifecycle: row.lifecycle,
    contentDate: row.content_date,
    runKey: row.run_key,
    caption: row.caption,
    itemCount: row.item_count,
    events: row.events ?? [],
    videoId: row.video_id,
    publicationStatus: row.publication_status,
    containerId: row.container_id,
    mediaId: row.media_id,
    mediaIdSource: row.media_id_source,
    permalink: row.permalink,
    publishStartedAt: row.publish_started_at,
    publishedAt: row.published_at,
    publicationError: row.publication_error,
    recovery: row.recovery,
    recoveryAttempts: row.recovery_attempts,
    recoveryCheckedAt: row.recovery_checked_at,
    expiresAt: row.expires_at,
    removalStatus: row.removal_status,
    removalMethod: row.removal_method ?? null,
    removalAttempts: row.removal_attempts ?? 0,
    nextRemovalAt: row.next_removal_at ?? null,
    removalClaimToken: row.removal_claim_token ?? null,
    removalClaimedAt: row.removal_claimed_at ?? null,
    removalError: row.removal_error ?? null,
    removedAt: row.removed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/* The row's own key: an insert whose answer was lost went through. */
function isOwnDuplicate(error: DbError): boolean {
  return (
    error.code === '23505' &&
    `${error.message} ${error.details ?? ''}`.includes(`${TABLE}_pkey`)
  );
}

function isMediaDuplicate(error: DbError): boolean {
  return (
    error.code === '23505' &&
    `${error.message} ${error.details ?? ''}`.includes(`${TABLE}_media_key`)
  );
}

function ledgerError(error: DbError, what: string): Error {
  return isMissingTableOrColumn(error)
    ? new ContentLedgerMissingError()
    : new Error(`Couldn't ${what} in ${TABLE}: ${error.message}`);
}
