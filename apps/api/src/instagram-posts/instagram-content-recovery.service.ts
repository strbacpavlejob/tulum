import { Injectable, Logger } from '@nestjs/common';
import { isRemovable, MediaFormat } from './instagram-content-lifecycle';
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
  LedgerPost,
  MediaAlreadyRecordedError,
  RecoveryNote,
} from './instagram-content-ledger.service';
import {
  AccountMedia,
  InstagramApiError,
  InstagramGraphService,
  instagramErrorMessage,
} from './instagram-graph.service';
import {
  MediaCandidate,
  mediaCandidates,
  uniqueMatch,
} from './instagram-media-match';

/*
 * Settles the ledger's publications that ended without a clear answer: a
 * media_publish that timed out ('unknown'), or a run that stopped before it
 * recorded Instagram's answer (a row still 'publishing' an hour on). The
 * container media_publish was given says whether the post went out; the
 * post itself is taken only when exactly one post on the account matches
 * it in full (instagram-media-match.ts). Everything else waits for a
 * person, who confirms the post or says nothing went out through the admin
 * routes. It only reads Instagram and writes the ledger: the posts' Redis
 * records and the publishing history stay as their jobs left them.
 * docs/instagram-content-lifecycle.md.
 */

/* A run publishing a carousel takes minutes; a row still publishing after
 * an hour lost its run. */
const STALE_PUBLISHING_MS = 60 * 60 * 1000;

/* An unclear publication is looked at again after an hour, six times at
 * most: a container lasts a day, and the account's posts of the attempt's
 * hour don't change. */
const RECHECK_MS = 60 * 60 * 1000;
export const MAX_RECOVERY_ATTEMPTS = 6;

/* A publication's post went out within an hour of its attempt's start. */
const POST_WINDOW_MS = 60 * 60 * 1000;

/* Publications looked at per run. */
const PER_RUN = 10;

/* A post can carry a time a minute before its attempt started. */
const CLOCK_SKEW_MS = 60_000;

/* How Instagram shows each format to a person's confirmation. */
const CONFIRMABLE: Record<MediaFormat, (media: AccountMedia) => boolean> = {
  carousel: (media) => media.mediaType === 'CAROUSEL_ALBUM',
  image: (media) =>
    media.mediaType === 'IMAGE' &&
    (media.mediaProductType ?? 'FEED') === 'FEED',
  reel: (media) =>
    media.mediaType === 'VIDEO' &&
    (media.mediaProductType ?? 'REELS') === 'REELS',
  story: (media) => media.mediaProductType === 'STORY',
};

export type RecoveryOutcome =
  /** The post was found: the container was published and one post matched. */
  | 'recovered'
  /** The container wasn't published: nothing went out. */
  | 'not-published'
  /** Left for a person, with what was found. */
  | 'needs-confirmation'
  /** Looked at again later. */
  | 'waiting';

export interface RecoveryRun {
  checked: number;
  outcomes: { id: string; runKey: string; outcome: RecoveryOutcome }[];
  /** Why the run did nothing. */
  skipped?: 'not-configured' | 'ledger-missing';
}

/** A person's call refused, and why. */
export class LedgerConfirmationError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'conflict' | 'invalid',
  ) {
    super(message);
  }
}

@Injectable()
export class InstagramContentRecoveryService {
  private readonly logger = new Logger(InstagramContentRecoveryService.name);

  constructor(
    private readonly ledger: InstagramContentLedgerService,
    private readonly graph: InstagramGraphService,
  ) {}

  /** Looks at the open publications that are due: the cron's run. */
  async recover(now = new Date()): Promise<RecoveryRun> {
    const run: RecoveryRun = { checked: 0, outcomes: [] };
    if (!this.graph.isConfigured())
      return { ...run, skipped: 'not-configured' };

    let open: LedgerPost[];
    try {
      open = await this.ledger.openPublications(MAX_RECOVERY_ATTEMPTS);
    } catch (error) {
      if (error instanceof ContentLedgerMissingError) {
        return { ...run, skipped: 'ledger-missing' };
      }
      throw error;
    }

    // The account's posts, read once a run and only if a publication needs them.
    let listed: Promise<AccountMedia[]> | null = null;
    const media = () => (listed ??= this.graph.recentMedia());
    for (const post of open
      .filter((row) => isDue(row, now))
      .slice(0, PER_RUN)) {
      run.checked++;
      try {
        const outcome = await this.recoverOne(post, now, media);
        if (outcome) {
          run.outcomes.push({ id: post.id, runKey: post.runKey, outcome });
        }
      } catch (error) {
        this.log('warn', 'recovery-failed', {
          id: post.id,
          runKey: post.runKey,
          error: instagramErrorMessage(error),
        });
      }
    }
    if (run.outcomes.length > 0) this.log('log', 'recovery-run', run);
    return run;
  }

  /**
   * A person confirms which post a publication made. The post must be the
   * account's (its username), of the publication's kind, made after its
   * attempt started, and in no other row.
   */
  async confirmMedia(
    id: string,
    mediaId: string,
    now = new Date(),
  ): Promise<LedgerPost> {
    const post = await this.ledger.get(id);
    if (!post) {
      throw new LedgerConfirmationError(
        `No post ${id} in the ledger`,
        'not-found',
      );
    }
    const open =
      post.mediaId === null && post.publicationStatus !== 'published';
    if (!open && post.mediaIdSource !== 'recovered') {
      throw new LedgerConfirmationError(
        `Post ${id} already has media ${post.mediaId} from ${post.mediaIdSource}`,
        'conflict',
      );
    }
    if (post.mediaId !== mediaId && (await this.ledger.hasMedia(mediaId))) {
      throw new LedgerConfirmationError(
        `Another post in the ledger has media ${mediaId}`,
        'conflict',
      );
    }

    let media: AccountMedia & { username: string | null };
    try {
      media = await this.graph.mediaDetails(mediaId);
    } catch (error) {
      if (error instanceof InstagramApiError && error.refused) {
        throw new LedgerConfirmationError(
          `Instagram won't show post ${mediaId} to Tulum's token, so it isn't the account's: ${instagramErrorMessage(error)}`,
          'invalid',
        );
      }
      throw error;
    }
    const account = await this.graph.accountProfile();
    if (
      !media.username ||
      !account.username ||
      media.username !== account.username
    ) {
      throw new LedgerConfirmationError(
        `Post ${mediaId} is @${media.username ?? 'unknown'}'s, not @${account.username ?? 'unknown'}'s`,
        'invalid',
      );
    }
    if (post.accountId && post.accountId !== account.id) {
      throw new LedgerConfirmationError(
        `Post ${id} was published on account ${post.accountId}, not ${account.id}`,
        'invalid',
      );
    }
    if (!CONFIRMABLE[post.mediaFormat](media)) {
      throw new LedgerConfirmationError(
        `Post ${mediaId} is ${media.mediaType ?? 'unknown'}/${media.mediaProductType ?? 'unknown'}, not a ${post.mediaFormat}`,
        'invalid',
      );
    }
    const at = media.timestamp ? Date.parse(media.timestamp) : NaN;
    if (
      Number.isNaN(at) ||
      at < Date.parse(post.publishStartedAt) - CLOCK_SKEW_MS
    ) {
      throw new LedgerConfirmationError(
        `Post ${mediaId} went out at ${media.timestamp ?? 'an unknown time'}, before the publication started (${post.publishStartedAt})`,
        'invalid',
      );
    }

    const values = {
      publication_status: 'published',
      media_id: mediaId,
      media_id_source: 'confirmed',
      permalink: media.permalink,
      published_at: new Date(at).toISOString(),
      ...(post.accountId ? {} : { account_id: account.id }),
      // A recovered post keeps its place in the removal; a new one joins it.
      ...(open
        ? { removal_status: isRemovable(post.lifecycle) ? 'scheduled' : 'none' }
        : {}),
      recovery: noted(
        post.recovery,
        `confirmed by a person at ${now.toISOString()}`,
      ),
    };
    const changed = await this.ledger
      .update(
        id,
        { publicationStatus: [post.publicationStatus], mediaId: post.mediaId },
        values,
      )
      .catch((error: unknown) => {
        if (error instanceof MediaAlreadyRecordedError) {
          throw new LedgerConfirmationError(error.message, 'conflict');
        }
        throw error;
      });
    if (!changed) {
      throw new LedgerConfirmationError(
        `Post ${id} changed meanwhile; look again`,
        'conflict',
      );
    }
    this.log('log', 'media-confirmed', { id, mediaId, runKey: post.runKey });
    return (await this.ledger.get(id)) ?? post;
  }

  /** A person checked the account: the publication put nothing on it. */
  async markNotPublished(id: string, now = new Date()): Promise<LedgerPost> {
    const post = await this.ledger.get(id);
    if (!post) {
      throw new LedgerConfirmationError(
        `No post ${id} in the ledger`,
        'not-found',
      );
    }
    if (
      post.mediaId !== null ||
      !['publishing', 'unknown'].includes(post.publicationStatus)
    ) {
      throw new LedgerConfirmationError(
        `Post ${id} is ${post.publicationStatus}${post.mediaId ? ` with media ${post.mediaId}` : ''}`,
        'conflict',
      );
    }
    const changed = await this.ledger.update(
      id,
      { publicationStatus: [post.publicationStatus], mediaId: null },
      {
        publication_status: 'failed',
        publication_error: 'A person checked the account: nothing went out',
        recovery: noted(
          post.recovery,
          `marked not published by a person at ${now.toISOString()}`,
        ),
      },
    );
    if (!changed) {
      throw new LedgerConfirmationError(
        `Post ${id} changed meanwhile; look again`,
        'conflict',
      );
    }
    this.log('log', 'marked-not-published', { id, runKey: post.runKey });
    return (await this.ledger.get(id)) ?? post;
  }

  /* One look at an open publication. */
  private async recoverOne(
    post: LedgerPost,
    now: Date,
    media: () => Promise<AccountMedia[]>,
  ): Promise<RecoveryOutcome | null> {
    const attempts = post.recoveryAttempts + 1;
    const step = (
      outcome: RecoveryOutcome,
      values: Record<string, unknown>,
    ): Promise<RecoveryOutcome | null> =>
      this.ledger
        .update(
          post.id,
          {
            publicationStatus: [post.publicationStatus],
            mediaId: null,
            recoveryAttempts: post.recoveryAttempts,
          },
          {
            // A run that stopped before Instagram's answer was recorded.
            ...(post.publicationStatus === 'publishing'
              ? {
                  publication_status: 'unknown',
                  publication_error:
                    "The run stopped before Instagram's answer was recorded",
                }
              : {}),
            recovery_attempts: attempts,
            recovery_checked_at: now.toISOString(),
            ...values,
          },
        )
        .then((changed) => (changed ? outcome : null));

    if (!post.containerId) {
      if (post.mediaFormat === 'story') {
        return step('needs-confirmation', {
          recovery_attempts: MAX_RECOVERY_ATTEMPTS,
          recovery: {
            note: 'No container to check, and stories aren’t in the account’s list: a person checks',
          } satisfies RecoveryNote,
        });
      }
      const candidates = await this.candidates(post, now, media);
      return step('needs-confirmation', {
        recovery: {
          note: candidates.length
            ? 'Without its container, a post that matches still needs a person'
            : 'No container to check, and no post on the account matches: a person checks',
          candidates: candidates.map(candidateNote),
        } satisfies RecoveryNote,
      });
    }

    let container: string;
    try {
      container = (await this.graph.containerStatus(post.containerId))
        .statusCode;
    } catch (error) {
      return step('waiting', {
        recovery: {
          note: `The container couldn't be read: ${instagramErrorMessage(error)}`,
        } satisfies RecoveryNote,
      });
    }

    if (['FINISHED', 'ERROR', 'EXPIRED'].includes(container)) {
      return step('not-published', {
        publication_status: 'failed',
        publication_error: `media_publish didn't go through: the container is ${container}`,
        recovery: {
          note: 'The container was never published: nothing went out',
          container,
        } satisfies RecoveryNote,
      });
    }
    if (container !== 'PUBLISHED') {
      return step('waiting', {
        recovery: {
          note: `The container is ${container}`,
          container,
        } satisfies RecoveryNote,
      });
    }
    if (post.mediaFormat === 'story') {
      return step('needs-confirmation', {
        recovery_attempts: MAX_RECOVERY_ATTEMPTS,
        recovery: {
          note: 'The story went out; stories aren’t in the account’s list, and Instagram removes them after 24 hours',
          container,
        } satisfies RecoveryNote,
      });
    }

    const candidates = await this.candidates(post, now, media);
    const match = await this.verifiedMatch(post, candidates);
    if (!match.media) {
      return step('needs-confirmation', {
        recovery: {
          note: match.why,
          container,
          candidates: candidates.map(candidateNote),
        } satisfies RecoveryNote,
      });
    }
    return step('recovered', {
      publication_status: 'published',
      media_id: match.media.mediaId,
      media_id_source: 'recovered',
      permalink: match.media.permalink,
      published_at: isoTime(match.media.timestamp) ?? now.toISOString(),
      publication_error: null,
      removal_status: isRemovable(post.lifecycle) ? 'scheduled' : 'none',
      recovery: {
        note: 'The container was published, and exactly one post on the account matches it',
        container,
        candidates: candidates.map(candidateNote),
      } satisfies RecoveryNote,
    }).catch((error: unknown) => {
      if (!(error instanceof MediaAlreadyRecordedError)) throw error;
      return step('needs-confirmation', {
        recovery: {
          note: `The matching post ${match.media?.mediaId} is another row's: a person checks`,
          container,
          candidates: candidates.map(candidateNote),
        } satisfies RecoveryNote,
      });
    });
  }

  /* The account's posts that could be the publication's. */
  private async candidates(
    post: LedgerPost,
    now: Date,
    media: () => Promise<AccountMedia[]>,
  ): Promise<MediaCandidate[]> {
    const since = new Date(post.publishStartedAt);
    const until = new Date(
      Math.min(now.getTime(), since.getTime() + POST_WINDOW_MS),
    );
    return mediaCandidates(await media(), {
      format: post.mediaFormat,
      caption: post.caption,
      since,
      until,
    });
  }

  /* The one matching post, once its items and the ledger agree too. */
  private async verifiedMatch(
    post: LedgerPost,
    candidates: MediaCandidate[],
  ): Promise<{ media: MediaCandidate | null; why: string }> {
    const media = uniqueMatch(candidates);
    if (!media) {
      return {
        media: null,
        why:
          candidates.length === 0
            ? 'The container was published, but no post on the account matches: a person confirms'
            : candidates.length === 1
              ? "One post could be it, but its caption doesn't match or can't be read: a person confirms"
              : `${candidates.length} posts could be it, and not exactly one has its caption: a person confirms`,
      };
    }
    if (post.mediaFormat === 'carousel' && post.itemCount) {
      const items = await this.graph.childCount(media.mediaId);
      if (items !== post.itemCount) {
        return {
          media: null,
          why: `Post ${media.mediaId} has ${items} items, not ${post.itemCount}: a person confirms`,
        };
      }
    }
    if (await this.ledger.hasMedia(media.mediaId)) {
      return {
        media: null,
        why: `The matching post ${media.mediaId} is another row's: a person checks`,
      };
    }
    return { media, why: '' };
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: unknown,
  ): void {
    this.logger[level](`instagram-content.${event} ${JSON.stringify(fields)}`);
  }
}

/* Whether an open publication is due a look: an unclear one an hour after
 * the last, an unfinished one once its run is surely over. */
function isDue(post: LedgerPost, now: Date): boolean {
  if (
    post.publicationStatus === 'publishing' &&
    now.getTime() - Date.parse(post.publishStartedAt) < STALE_PUBLISHING_MS
  ) {
    return false;
  }
  return (
    !post.recoveryCheckedAt ||
    now.getTime() - Date.parse(post.recoveryCheckedAt) >= RECHECK_MS
  );
}

function candidateNote(candidate: MediaCandidate) {
  return {
    mediaId: candidate.mediaId,
    permalink: candidate.permalink,
    timestamp: candidate.timestamp,
    captionMatches: candidate.captionMatches,
  };
}

/* Instagram's times (2026-12-05T11:02:00+0000) as the database takes them. */
function isoTime(timestamp: string | null): string | null {
  const at = timestamp ? Date.parse(timestamp) : NaN;
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

function noted(recovery: RecoveryNote | null, note: string): RecoveryNote {
  return {
    ...(recovery ?? {}),
    note: recovery ? `${recovery.note}; ${note}` : note,
  };
}
