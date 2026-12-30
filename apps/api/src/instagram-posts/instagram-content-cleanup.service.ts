import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import {
  CleanupSettings,
  cleanupSettings,
  deletionFailure,
  retryMinutes,
} from './instagram-content-cleanup-rules';
import {
  InstagramContentLedgerService,
  LedgerPost,
  RemovalStatus,
} from './instagram-content-ledger.service';
import { isRemovable } from './instagram-content-lifecycle';
import { LedgerConfirmationError } from './instagram-content-recovery.service';
import {
  InstagramApiError,
  InstagramGraphService,
  instagramErrorMessage,
} from './instagram-graph.service';
import { instagramEnabled } from './instagram-post-rules';

/*
 * Takes expired posts down, from the ledger (social_media_posts). Off
 * unless INSTAGRAM_CLEANUP_ENABLED is on; then, once an interval, it takes
 * up to INSTAGRAM_CLEANUP_MAX_PER_RUN due posts. By default each goes on
 * the manual list, for a person to archive or delete in the app. Only with
 * INSTAGRAM_CLEANUP_METHOD=api, INSTAGRAM_DELETE_ACCESS_TOKEN set, a media
 * ID that Instagram's answer or a person gave, and the post still the
 * account's (by its username) is it deleted through Instagram's API.
 * Evergreen posts and stories never get here: their rows can't be
 * scheduled (the ledger's checks). docs/instagram-content-lifecycle.md#cleanup.
 */

/* A run's mark in Redis, which spaces runs by the interval and keeps two
 * from running at once. */
const RUN_KEY = 'instagram-content:cleanup-run';

/* A deletion claimed this long ago lost its run: whether it went through
 * is unclear, so a person checks. */
const STALE_CLAIM_MS = 15 * 60 * 1000;

/* The due posts a plan lists. */
const PLAN_LIMIT = 50;

/** What becomes of a due post. */
export type RemovalAction =
  /** Deleted through Instagram's API. */
  | 'delete'
  /** On the manual list. */
  | 'manual'
  /** A failed deletion waits for its next try. */
  | 'wait';

export interface PlannedRemoval {
  id: string;
  runKey: string;
  contentType: string;
  kind: string | null;
  mediaId: string | null;
  permalink: string | null;
  expiresAt: string | null;
  action: RemovalAction;
  why: string;
}

export interface CleanupPlan {
  settings: CleanupSettings & {
    /** INSTAGRAM_ENABLED: off stops the scheduled runs. */
    instagramEnabled: boolean;
    /** INSTAGRAM_DELETE_ACCESS_TOKEN is set. */
    deleteToken: boolean;
  };
  /** The due posts and what a run now would do with each. Changes nothing. */
  due: PlannedRemoval[];
  /** Posts on the manual list. */
  manual: number;
}

export type RemovalOutcome =
  | 'removed'
  | 'manual'
  | 'retrying'
  /** Another run took it first. */
  | 'skipped';

export interface CleanupRun {
  outcomes: {
    id: string;
    runKey: string;
    outcome: RemovalOutcome;
    why: string;
  }[];
  /** The delete token failed: the run stopped. */
  stopped?: string;
}

/* The account a run deletes on, read once a run. */
interface Account {
  id: string;
  username: string | null;
}

@Injectable()
export class InstagramContentCleanupService {
  private readonly logger = new Logger(InstagramContentCleanupService.name);

  constructor(
    private readonly ledger: InstagramContentLedgerService,
    private readonly graph: InstagramGraphService,
    private readonly redisService: RedisService,
  ) {}

  /**
   * The cron's tick: a run, once an interval, while the cleanup is on.
   * Null when nothing ran.
   */
  async runIfDue(now = new Date()): Promise<CleanupRun | null> {
    const settings = cleanupSettings();
    this.warn(settings);
    if (!settings.enabled) return null;
    const claimed = await this.redisService.setIfAbsent(
      RUN_KEY,
      { at: now.toISOString() },
      settings.intervalMinutes * 60,
    );
    // Without Redis two runs could take the same posts at once.
    if (claimed !== true) return null;
    return this.run(now, settings);
  }

  /** What a run now would do: the cleanup's dry run. Changes nothing. */
  async plan(now = new Date()): Promise<CleanupPlan> {
    const settings = cleanupSettings();
    const due = await this.ledger.dueRemovals(now, PLAN_LIMIT);
    const manual = await this.ledger.list(undefined, 200, 'manual');
    return {
      settings: {
        ...settings,
        instagramEnabled: instagramEnabled(process.env.INSTAGRAM_ENABLED),
        deleteToken: this.graph.canDelete(),
      },
      due: due.map((post) => ({
        ...planned(post),
        ...this.decide(post, settings, now),
      })),
      manual: manual.length,
    };
  }

  /** A run: the unfinished claims first, then the due posts. */
  async run(now: Date, settings = cleanupSettings()): Promise<CleanupRun> {
    const run: CleanupRun = { outcomes: [] };
    for (const post of await this.ledger.staleRemovals(
      new Date(now.getTime() - STALE_CLAIM_MS),
    )) {
      const why =
        'A run stopped while deleting it: check whether it is still up';
      const changed = await this.release(post, 'manual', {
        removal_error: why,
      });
      if (changed) run.outcomes.push(outcome(post, 'manual', why));
    }

    const due = (await this.ledger.dueRemovals(now, settings.maxPerRun * 5))
      .filter((post) => this.decide(post, settings, now).action !== 'wait')
      .slice(0, settings.maxPerRun);
    let account: Promise<Account> | null = null;
    for (const post of due) {
      const decision = this.decide(post, settings, now);
      if (decision.action === 'manual') {
        const changed = await this.ledger.update(post.id, expectation(post), {
          removal_status: 'manual',
          removal_error: decision.why,
        });
        run.outcomes.push(
          outcome(post, changed ? 'manual' : 'skipped', decision.why),
        );
        continue;
      }
      account ??= this.graph.accountProfile();
      const result = await this.delete(post, settings, now, account);
      run.outcomes.push(outcome(post, result.outcome, result.why));
      if (result.stop) {
        run.stopped = result.why;
        break;
      }
    }

    if (run.outcomes.length > 0 || run.stopped) {
      this.log(run.stopped ? 'error' : 'log', 'cleanup-run', run);
    }
    return run;
  }

  /**
   * A person deletes one post through Instagram's API now, whether or not
   * the cleanup is on: the first deletion is a test on a post they choose.
   * `confirm` must repeat its media ID.
   */
  async deleteOne(
    id: string,
    confirm: string,
    now = new Date(),
  ): Promise<LedgerPost> {
    const post = await this.removablePost(id);
    if (post.removalStatus !== 'scheduled' && post.removalStatus !== 'manual') {
      throw new LedgerConfirmationError(
        `Post ${id} is ${post.removalStatus}`,
        'conflict',
      );
    }
    if (post.mediaId !== confirm) {
      throw new LedgerConfirmationError(
        `confirm must be post ${id}'s media ID, ${post.mediaId}`,
        'invalid',
      );
    }
    if (post.mediaIdSource === 'recovered') {
      throw new LedgerConfirmationError(
        `Post ${id}'s media ID was found by matching: confirm it first`,
        'invalid',
      );
    }
    if (!this.graph.canDelete()) {
      throw new LedgerConfirmationError(
        'INSTAGRAM_DELETE_ACCESS_TOKEN is not set',
        'invalid',
      );
    }
    const result = await this.delete(
      post,
      { ...cleanupSettings(), maxAttempts: 1 },
      now,
      this.graph.accountProfile(),
    );
    this.log(result.outcome === 'removed' ? 'log' : 'warn', 'deleted-by-hand', {
      id,
      mediaId: post.mediaId,
      outcome: result.outcome,
      why: result.why,
    });
    if (result.outcome === 'skipped') {
      throw new LedgerConfirmationError(
        `Post ${id} changed meanwhile; look again`,
        'conflict',
      );
    }
    return (await this.ledger.get(id)) ?? post;
  }

  /** A person archived or deleted a post in the app. */
  async markRemoved(id: string, now = new Date()): Promise<LedgerPost> {
    const post = await this.removablePost(id);
    return this.byHand(post, ['scheduled', 'manual', 'kept'], {
      removal_status: 'removed',
      removal_method: 'manual',
      removed_at: now.toISOString(),
      removal_error: null,
    });
  }

  /** A person keeps a post up: no run takes it down. */
  async keep(id: string): Promise<LedgerPost> {
    const post = await this.removablePost(id);
    return this.byHand(post, ['scheduled', 'manual'], {
      removal_status: 'kept',
      next_removal_at: null,
    });
  }

  /* What becomes of a due post. */
  private decide(
    post: LedgerPost,
    settings: CleanupSettings,
    now: Date,
  ): { action: RemovalAction; why: string } {
    if (post.nextRemovalAt && Date.parse(post.nextRemovalAt) > now.getTime()) {
      return {
        action: 'wait',
        why: `A failed deletion is tried again at ${post.nextRemovalAt}`,
      };
    }
    const account = process.env.INSTAGRAM_USER_ID?.trim();
    if (account && post.accountId && post.accountId !== account) {
      return {
        action: 'manual',
        why: `Published on account ${post.accountId}, not ${account}`,
      };
    }
    if (settings.method !== 'api') {
      return {
        action: 'manual',
        why: 'INSTAGRAM_CLEANUP_METHOD is manual: archive or delete it in the app',
      };
    }
    if (!this.graph.canDelete()) {
      return {
        action: 'manual',
        why: 'INSTAGRAM_DELETE_ACCESS_TOKEN is not set',
      };
    }
    if (
      post.mediaIdSource !== 'publish_response' &&
      post.mediaIdSource !== 'confirmed'
    ) {
      return {
        action: 'manual',
        why: 'Its media ID was found by matching: a person confirms it first',
      };
    }
    if (!post.accountId) {
      return { action: 'manual', why: "Its account isn't recorded" };
    }
    return { action: 'delete', why: 'Deleted through the API' };
  }

  /* Claims a post, checks it is still the account's, deletes it, and
   * records how that went. */
  private async delete(
    post: LedgerPost,
    settings: CleanupSettings,
    now: Date,
    accountRead: Promise<Account>,
  ): Promise<{ outcome: RemovalOutcome; why: string; stop?: boolean }> {
    const token = randomUUID();
    const attempts = post.removalAttempts + 1;
    const claimed = await this.ledger.update(post.id, expectation(post), {
      removal_status: 'removing',
      removal_claim_token: token,
      removal_claimed_at: now.toISOString(),
      removal_attempts: attempts,
    });
    if (!claimed) return { outcome: 'skipped', why: 'Another run took it' };
    const claim = {
      ...post,
      removalStatus: 'removing' as const,
      removalClaimToken: token,
    };

    const fail = async (
      why: string,
      action: 'retry' | 'manual' | 'stop',
    ): Promise<{ outcome: RemovalOutcome; why: string; stop?: boolean }> => {
      if (action === 'manual' || attempts >= settings.maxAttempts) {
        await this.release(claim, 'manual', { removal_error: why });
        return { outcome: 'manual', why, stop: action === 'stop' };
      }
      const at = new Date(now.getTime() + retryMinutes(attempts) * 60_000);
      await this.release(claim, 'scheduled', {
        removal_error: why,
        next_removal_at: at.toISOString(),
      });
      return { outcome: 'retrying', why, stop: action === 'stop' };
    };

    let account: Account;
    try {
      account = await accountRead;
      const media = await this.graph.mediaDetails(post.mediaId ?? '');
      if (
        !account.username ||
        media.username !== account.username ||
        post.accountId !== account.id
      ) {
        return fail(
          `Post ${post.mediaId} is @${media.username ?? 'unknown'}'s on account ${post.accountId ?? 'unknown'}, not @${account.username ?? 'unknown'}'s (${account.id})`,
          'manual',
        );
      }
    } catch (error) {
      if (error instanceof InstagramApiError && error.refused) {
        return fail(
          `Tulum's token can't read the post (it may be gone already): ${instagramErrorMessage(error)}`,
          'manual',
        );
      }
      return fail(
        `The post couldn't be checked: ${instagramErrorMessage(error)}`,
        'retry',
      );
    }

    try {
      await this.graph.deleteMedia(post.mediaId ?? '');
    } catch (error) {
      const failure = deletionFailure(error);
      return fail(
        `${failure.why}: ${instagramErrorMessage(error)}`,
        failure.action,
      );
    }
    await this.release(claim, 'removed', {
      removal_method: 'api',
      removed_at: new Date().toISOString(),
      removal_error: null,
      next_removal_at: null,
    });
    return { outcome: 'removed', why: 'Deleted through the API' };
  }

  /* Ends a claim: the post is removed, back in line, or on the list. */
  private release(
    post: LedgerPost,
    to: RemovalStatus,
    values: Record<string, unknown>,
  ): Promise<boolean> {
    return this.ledger.update(
      post.id,
      {
        publicationStatus: ['published'],
        mediaId: post.mediaId,
        removalStatus: ['removing'],
        removalClaimToken: post.removalClaimToken,
      },
      {
        ...values,
        removal_status: to,
        removal_claim_token: null,
        removal_claimed_at: null,
      },
    );
  }

  /* A published, removable post, for a person's call. */
  private async removablePost(id: string): Promise<LedgerPost> {
    const post = await this.ledger.get(id);
    if (!post) {
      throw new LedgerConfirmationError(
        `No post ${id} in the ledger`,
        'not-found',
      );
    }
    if (
      post.publicationStatus !== 'published' ||
      !isRemovable(post.lifecycle)
    ) {
      throw new LedgerConfirmationError(
        `Post ${id} is ${post.lifecycle} and ${post.publicationStatus}: it is never taken down`,
        'invalid',
      );
    }
    return post;
  }

  private async byHand(
    post: LedgerPost,
    from: RemovalStatus[],
    values: Record<string, unknown>,
  ): Promise<LedgerPost> {
    if (!from.includes(post.removalStatus)) {
      throw new LedgerConfirmationError(
        `Post ${post.id} is ${post.removalStatus}`,
        'conflict',
      );
    }
    const changed = await this.ledger.update(
      post.id,
      {
        publicationStatus: ['published'],
        mediaId: post.mediaId,
        removalStatus: [post.removalStatus],
      },
      values,
    );
    if (!changed) {
      throw new LedgerConfirmationError(
        `Post ${post.id} changed meanwhile; look again`,
        'conflict',
      );
    }
    this.log('log', 'removal-by-hand', {
      id: post.id,
      to: values.removal_status,
    });
    return (await this.ledger.get(post.id)) ?? post;
  }

  private warn(settings: CleanupSettings): void {
    for (const warning of settings.warnings) {
      this.log('warn', 'cleanup-setting', { warning });
    }
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: unknown,
  ): void {
    this.logger[level](`instagram-content.${event} ${JSON.stringify(fields)}`);
  }
}

/* What a scheduled post's row must still be for a run to take it. */
function expectation(post: LedgerPost) {
  return {
    publicationStatus: ['published' as const],
    mediaId: post.mediaId,
    removalStatus: [post.removalStatus],
    removalClaimToken: null,
  };
}

function planned(post: LedgerPost) {
  return {
    id: post.id,
    runKey: post.runKey,
    contentType: post.contentType,
    kind: post.kind,
    mediaId: post.mediaId,
    permalink: post.permalink,
    expiresAt: post.expiresAt,
  };
}

function outcome(post: LedgerPost, result: RemovalOutcome, why: string) {
  return { id: post.id, runKey: post.runKey, outcome: result, why };
}
