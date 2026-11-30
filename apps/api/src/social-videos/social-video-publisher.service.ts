import { Injectable, Logger } from '@nestjs/common';
import {
  InstagramApiError,
  InstagramGraphService,
  instagramErrorMessage,
  PublishResult,
} from '../instagram-posts/instagram-graph.service';
import { R2Service } from '../r2/r2.service';
import { SocialVideoConfig } from './social-video-config';
import {
  PublicationRecord,
  PublicationStatus,
  SocialVideoHistoryService,
  VideoRecord,
} from './social-video-history.service';
import { retryDelayMinutes } from './social-video-rules';

/*
 * Takes each open publication one step at a time, so that a restart never
 * loses one: every step is written before the next starts. For Instagram:
 * a Reels container for the stored MP4, a poll of its status until
 * Instagram has processed it, then media_publish, the only call that posts.
 * A publication whose media_publish gave no clear answer is reconciled from
 * the container's status before anything is tried again. TikTok's are
 * posted by an admin (see SocialVideosService.confirm), so nothing happens
 * to them here.
 */

/* A tick polls a container this many times, this far apart; a container
 * still processing after that is polled again on the next tick. Meta's
 * guide suggests once a minute for up to five minutes. */
const POLLS_PER_TICK = 6;
const POLL_INTERVAL_MS = 20_000;

/* Instagram drops containers that aren't published within a day. */
const CONTAINER_LIFETIME_MS = 24 * 60 * 60 * 1000;

/* A publication left 'publishing' this long was interrupted between its
 * claim and its container. A container alone posts nothing, so it is safe
 * to try again. */
const STALE_PUBLISHING_MS = 15 * 60 * 1000;

const OPEN: PublicationStatus[] = ['awaiting_approval', 'ready', 'failed'];

export interface PublicationStep {
  publicationId: string;
  videoId: string;
  platform: string;
  from: PublicationStatus;
  to: PublicationStatus;
  note?: string;
}

@Injectable()
export class SocialVideoPublisherService {
  private readonly logger = new Logger(SocialVideoPublisherService.name);

  /* Waits between polls; the specs replace it. */
  private sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  constructor(
    private readonly history: SocialVideoHistoryService,
    private readonly graph: InstagramGraphService,
    private readonly r2Service: R2Service,
  ) {}

  /** Takes a publication one step further, if one is due. */
  async advance(
    publication: PublicationRecord,
    video: VideoRecord,
    config: SocialVideoConfig,
    now = new Date(),
  ): Promise<PublicationStep | null> {
    if (publication.platform !== 'instagram' || publication.mode !== 'api') {
      return null;
    }
    switch (publication.status) {
      case 'failed':
        return this.retryIfDue(publication, video, config, now);
      case 'ready':
        return this.start(publication, video, config, now);
      case 'publishing':
        return this.recoverInterrupted(publication, now);
      case 'processing':
        return this.poll(publication, config, now);
      case 'unknown':
        return this.reconcile(publication, config, now);
      default:
        return null;
    }
  }

  /** Abandons a publication now (an admin's call); true when it changed. */
  async abandon(
    publication: PublicationRecord,
    reason: string,
    now = new Date(),
  ): Promise<boolean> {
    return this.history.updatePublication(publication.id, [...OPEN, 'manual'], {
      status: 'abandoned',
      abandoned_at: now.toISOString(),
      error: reason,
    });
  }

  private async retryIfDue(
    publication: PublicationRecord,
    video: VideoRecord,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    if (
      publication.nextAttemptAt &&
      Date.parse(publication.nextAttemptAt) > now.getTime()
    ) {
      return null;
    }
    if (publication.attempts >= config.maxRetries) {
      const done = await this.history.updatePublication(
        publication.id,
        ['failed'],
        {
          status: 'abandoned',
          abandoned_at: now.toISOString(),
        },
      );
      return done
        ? this.step(publication, 'abandoned', 'retries used up')
        : null;
    }
    const reopened = await this.history.updatePublication(
      publication.id,
      ['failed'],
      {
        status: 'ready',
        container_id: null,
        next_attempt_at: null,
      },
    );
    if (!reopened) return null;
    return this.start(
      { ...publication, status: 'ready', containerId: null },
      video,
      config,
      now,
    );
  }

  /* Creates the container, then polls it. */
  private async start(
    publication: PublicationRecord,
    video: VideoRecord,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    if (Date.parse(publication.publishAfter) > now.getTime()) return null;
    if (!this.graph.isConfigured()) {
      this.log('warn', 'not-configured', {
        publicationId: publication.id,
        error: 'INSTAGRAM_ACCESS_TOKEN is not set',
      });
      return null;
    }
    if (!video.videoObjectKey) {
      const done = await this.history.updatePublication(
        publication.id,
        ['ready'],
        {
          status: 'abandoned',
          abandoned_at: now.toISOString(),
          error: 'The video file is gone',
        },
      );
      return done
        ? this.step(publication, 'abandoned', 'video file gone')
        : null;
    }

    const attempts = publication.attempts + 1;
    const claimed = await this.history.updatePublication(
      publication.id,
      ['ready'],
      {
        status: 'publishing',
        attempts,
        attempt_started_at: now.toISOString(),
        error: null,
      },
    );
    if (!claimed) return null;

    let containerId: string;
    try {
      await this.graph.renewTokenIfDue(now);
      containerId = await this.graph.createReelContainer({
        videoUrl: this.publicUrl(video.videoObjectKey),
        coverUrl: video.coverObjectKey
          ? this.publicUrl(video.coverObjectKey)
          : null,
        caption: publication.caption ?? '',
        shareToFeed: config.shareToFeed,
      });
    } catch (error) {
      return this.fail(
        { ...publication, attempts },
        'publishing',
        error,
        config,
        now,
      );
    }
    await this.history.updatePublication(publication.id, ['publishing'], {
      status: 'processing',
      container_id: containerId,
    });
    this.log('log', 'container-created', {
      publicationId: publication.id,
      videoId: video.id,
      containerId,
      attempt: attempts,
    });
    return this.poll(
      {
        ...publication,
        status: 'processing',
        attempts,
        containerId,
        attemptStartedAt: now.toISOString(),
      },
      config,
      now,
    );
  }

  /* Polls the container, and publishes it once Instagram has processed it. */
  private async poll(
    publication: PublicationRecord,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    const containerId = publication.containerId;
    if (!containerId) {
      return this.fail(
        publication,
        'processing',
        new Error('No container'),
        config,
        now,
      );
    }
    for (let poll = 1; poll <= POLLS_PER_TICK; poll++) {
      let status: { statusCode: string; status: string | null };
      try {
        status = await this.graph.containerStatus(containerId);
      } catch (error) {
        this.log('warn', 'status-unread', {
          publicationId: publication.id,
          containerId,
          error: instagramErrorMessage(error),
        });
        return null;
      }
      if (status.statusCode === 'FINISHED') {
        return this.publish(publication, containerId, config, now);
      }
      if (status.statusCode === 'PUBLISHED') {
        return this.markFound(publication, 'processing', now);
      }
      if (status.statusCode === 'ERROR' || status.statusCode === 'EXPIRED') {
        return this.fail(
          { ...publication, containerId: null },
          'processing',
          new Error(
            `Container ${status.statusCode}: ${status.status ?? 'no detail'}`,
          ),
          config,
          now,
        );
      }
      const started = Date.parse(
        publication.attemptStartedAt ?? publication.createdAt,
      );
      if (now.getTime() - started > CONTAINER_LIFETIME_MS) {
        return this.fail(
          { ...publication, containerId: null },
          'processing',
          new Error('The container was still processing after 24 hours'),
          config,
          now,
        );
      }
      if (poll < POLLS_PER_TICK) await this.sleep(POLL_INTERVAL_MS);
    }
    return null;
  }

  private async publish(
    publication: PublicationRecord,
    containerId: string,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    const result: PublishResult =
      await this.graph.publishReadyContainer(containerId);
    if (result.status === 'published') {
      const done = await this.history.updatePublication(
        publication.id,
        ['processing'],
        {
          status: 'published',
          media_id: result.mediaId,
          permalink: result.permalink,
          published_at: now.toISOString(),
          error: null,
          next_attempt_at: null,
        },
      );
      return done
        ? this.step(
            publication,
            'published',
            result.permalink ?? result.mediaId,
          )
        : null;
    }
    if (result.status === 'unknown') {
      // The reel may be up: reconcile before anything is tried again.
      const done = await this.history.updatePublication(
        publication.id,
        ['processing'],
        {
          status: 'unknown',
          error: result.error,
        },
      );
      return done ? this.step(publication, 'unknown', result.error) : null;
    }
    return this.fail(
      { ...publication, containerId: null },
      'processing',
      new Error(result.error),
      config,
      now,
    );
  }

  /* A media_publish without a clear answer: the container says whether it
   * went out. */
  private async reconcile(
    publication: PublicationRecord,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    if (!publication.containerId) return null;
    let status: { statusCode: string };
    try {
      status = await this.graph.containerStatus(publication.containerId);
    } catch (error) {
      this.log('warn', 'status-unread', {
        publicationId: publication.id,
        error: instagramErrorMessage(error),
      });
      return null;
    }
    if (status.statusCode === 'PUBLISHED') {
      return this.markFound(publication, 'unknown', now);
    }
    if (status.statusCode === 'FINISHED') {
      // Not posted: publishing the same container again can't post twice.
      const reopened = await this.history.updatePublication(
        publication.id,
        ['unknown'],
        {
          status: 'processing',
        },
      );
      return reopened
        ? this.publish(
            { ...publication, status: 'processing' },
            publication.containerId,
            config,
            now,
          )
        : null;
    }
    if (status.statusCode === 'ERROR' || status.statusCode === 'EXPIRED') {
      return this.fail(
        { ...publication, containerId: null },
        'unknown',
        new Error(`Container ${status.statusCode}`),
        config,
        now,
      );
    }
    return null;
  }

  /* The container is published: find the reel for its link. */
  private async markFound(
    publication: PublicationRecord,
    from: PublicationStatus,
    now: Date,
  ): Promise<PublicationStep | null> {
    const since = new Date(
      Date.parse(publication.attemptStartedAt ?? publication.createdAt),
    );
    const firstLine = (publication.caption ?? '').split('\n')[0];
    const found = await this.graph
      .findRecentVideo(since, firstLine)
      .catch(() => null);
    const done = await this.history.updatePublication(publication.id, [from], {
      status: 'published',
      media_id: found?.mediaId ?? null,
      permalink: found?.permalink ?? null,
      published_at: now.toISOString(),
      error: found ? null : 'Published; the reel was not found on the account',
    });
    return done
      ? this.step({ ...publication, status: from }, 'published', 'reconciled')
      : null;
  }

  private async recoverInterrupted(
    publication: PublicationRecord,
    now: Date,
  ): Promise<PublicationStep | null> {
    const started = Date.parse(
      publication.attemptStartedAt ?? publication.createdAt,
    );
    if (now.getTime() - started < STALE_PUBLISHING_MS) return null;
    const done = await this.history.updatePublication(
      publication.id,
      ['publishing'],
      {
        status: 'failed',
        next_attempt_at: now.toISOString(),
        error: 'Interrupted before Instagram had the container',
      },
    );
    return done ? this.step(publication, 'failed', 'interrupted') : null;
  }

  /* A failed attempt: tried again later, or given up after the last try. */
  private async fail(
    publication: PublicationRecord,
    from: PublicationStatus,
    error: unknown,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    const message = instagramErrorMessage(error);
    const last = publication.attempts >= config.maxRetries;
    const refused = error instanceof InstagramApiError && error.refused;
    const changes = last
      ? { status: 'abandoned', abandoned_at: now.toISOString() }
      : {
          status: 'failed',
          next_attempt_at: new Date(
            now.getTime() + retryDelayMinutes(publication.attempts) * 60_000,
          ).toISOString(),
        };
    const done = await this.history.updatePublication(publication.id, [from], {
      ...changes,
      container_id: publication.containerId,
      error: message,
    });
    if (!done) return null;
    this.log('error', last ? 'publication-abandoned' : 'publication-failed', {
      publicationId: publication.id,
      videoId: publication.videoId,
      attempt: publication.attempts,
      refused,
      error: message,
      retryAt: last ? undefined : changes.next_attempt_at,
    });
    return this.step(publication, last ? 'abandoned' : 'failed', message);
  }

  private publicUrl(key: string): string {
    return `${this.r2Service.publicBaseUrl}/${key}`;
  }

  private step(
    publication: PublicationRecord,
    to: PublicationStatus,
    note?: string,
  ): PublicationStep {
    if (to === 'published') {
      this.log('log', 'publication-published', {
        publicationId: publication.id,
        videoId: publication.videoId,
        platform: publication.platform,
        note,
      });
    }
    return {
      publicationId: publication.id,
      videoId: publication.videoId,
      platform: publication.platform,
      from: publication.status,
      to,
      note,
    };
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`social-videos.${event} ${JSON.stringify(fields)}`);
  }
}
