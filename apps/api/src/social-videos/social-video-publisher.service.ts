import { Injectable, Logger } from '@nestjs/common';
import {
  InstagramContentLedgerService,
  LedgerPublication,
} from '../instagram-posts/instagram-content-ledger.service';
import { reelContent } from '../instagram-posts/instagram-content-lifecycle';
import {
  InstagramApiError,
  InstagramGraphService,
  instagramErrorMessage,
  PublishResult,
} from '../instagram-posts/instagram-graph.service';
import {
  MediaCandidate,
  mediaCandidates,
  uniqueMatch,
} from '../instagram-posts/instagram-media-match';
import { PublicationHistoryService } from '../instagram-posts/publication-history.service';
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
 * a Reels container for the stored MP4, with the track from Instagram's
 * library the video was given, a poll of its status until Instagram has
 * processed it, then media_publish, the only call that posts. A
 * publication whose media_publish gave no clear answer is reconciled from
 * the container's status before anything is tried again. A reel that is up
 * gets its row in the ledger of what the API published, which says when it
 * expires (instagram-content-ledger.service.ts). A reel goes out
 * without its track rather than not at all: when Instagram refuses the
 * track, and on the last try after failed ones. TikTok's are posted by an
 * admin (see SocialVideosService.confirm), so nothing happens to them here.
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

/* An answer about the track rather than the video. */
const AUDIO_ERROR = /audio/i;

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
    private readonly ledger: InstagramContentLedgerService,
    private readonly promotions: PublicationHistoryService,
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
        return this.poll(publication, video, config, now);
      case 'unknown':
        return this.reconcile(publication, video, config, now);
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

    const reel = {
      videoUrl: this.publicUrl(video.videoObjectKey),
      coverUrl: video.coverObjectKey
        ? this.publicUrl(video.coverObjectKey)
        : null,
      caption: publication.caption ?? '',
      shareToFeed: config.shareToFeed,
    };
    let audioId = reelAudio(video, attempts, config);
    let containerId: string;
    try {
      await this.graph.renewTokenIfDue(now);
      try {
        containerId = await this.graph.createReelContainer({
          ...reel,
          audioId,
        });
      } catch (error) {
        // A refused request made nothing, so it can go again without the track.
        if (!audioId || !isAudioRefusal(error)) throw error;
        await this.dropAudio(video, error);
        audioId = null;
        containerId = await this.graph.createReelContainer(reel);
      }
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
      audioId,
    });
    return this.poll(
      {
        ...publication,
        status: 'processing',
        attempts,
        containerId,
        attemptStartedAt: now.toISOString(),
      },
      video,
      config,
      now,
    );
  }

  /* Polls the container, and publishes it once Instagram has processed it. */
  private async poll(
    publication: PublicationRecord,
    video: VideoRecord,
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
        return this.publish(publication, video, containerId, config, now);
      }
      if (status.statusCode === 'PUBLISHED') {
        return this.markFound(publication, video, 'processing', now);
      }
      if (status.statusCode === 'ERROR' || status.statusCode === 'EXPIRED') {
        // The next try goes without the track if it was the trouble.
        if (status.status && AUDIO_ERROR.test(status.status)) {
          await this.dropAudio(video, new Error(status.status));
        }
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
    video: VideoRecord,
    containerId: string,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<PublicationStep | null> {
    const result: PublishResult =
      await this.graph.publishReadyContainer(containerId);
    if (result.status === 'published') {
      await this.checkAudio(video, result.mediaId);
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
      if (!done) return null;
      await this.ledger.record(ledgerReel(video, publication), {
        status: 'published',
        mediaId: result.mediaId,
        permalink: result.permalink,
        source: 'publish_response',
        publishedAt: now,
        accountId: result.accountId,
        containerId: result.containerId ?? containerId,
      });
      await this.recordPromotion(video, publication, now, {
        mediaId: result.mediaId,
        permalink: result.permalink,
      });
      return this.step(
        publication,
        'published',
        result.permalink ?? result.mediaId,
      );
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
    video: VideoRecord,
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
      return this.markFound(publication, video, 'unknown', now);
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
            video,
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

  /* The container is published: find the reel for its link. A reel counts
   * as found only when exactly one reel on the account, posted since the
   * attempt started, has its caption (instagram-media-match.ts); otherwise
   * a person confirms it in the ledger. */
  private async markFound(
    publication: PublicationRecord,
    video: VideoRecord,
    from: PublicationStatus,
    now: Date,
  ): Promise<PublicationStep | null> {
    const since = new Date(
      Date.parse(publication.attemptStartedAt ?? publication.createdAt),
    );
    const candidates: MediaCandidate[] = await this.graph
      .recentMedia()
      .then((media) =>
        mediaCandidates(media, {
          format: 'reel',
          caption: publication.caption,
          since,
          until: now,
        }),
      )
      .catch(() => []);
    const found = uniqueMatch(candidates);
    if (found) await this.checkAudio(video, found.mediaId);
    const unfound =
      candidates.length === 0
        ? 'Published; the reel was not found on the account'
        : candidates.length === 1
          ? "Published; 1 reel on the account could be it, but its caption doesn't match: confirm it in the ledger"
          : `Published; ${candidates.length} reels on the account could be it: confirm one in the ledger`;
    const done = await this.history.updatePublication(publication.id, [from], {
      status: 'published',
      media_id: found?.mediaId ?? null,
      permalink: found?.permalink ?? null,
      published_at: now.toISOString(),
      error: found ? null : unfound,
    });
    if (!done) return null;
    const recovery = {
      container: 'PUBLISHED',
      candidates: candidates.map((candidate) => ({
        mediaId: candidate.mediaId,
        permalink: candidate.permalink,
        timestamp: candidate.timestamp,
        captionMatches: candidate.captionMatches,
      })),
    };
    await this.ledger.record(
      ledgerReel(video, publication),
      found
        ? {
            status: 'published',
            mediaId: found.mediaId,
            permalink: found.permalink,
            source: 'recovered',
            publishedAt: found.timestamp ? new Date(found.timestamp) : now,
            containerId: publication.containerId ?? undefined,
            recovery: {
              ...recovery,
              note: 'The container was published, and exactly one reel on the account matches it',
            },
          }
        : {
            status: 'unknown',
            error: unfound,
            containerId: publication.containerId ?? undefined,
            recovery: { ...recovery, note: unfound },
          },
    );
    // Up, or maybe up: either way its events count as in a reel.
    await this.recordPromotion(video, publication, now, found ?? null);
    return this.step(
      { ...publication, status: from },
      'published',
      'reconciled',
    );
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

  /* Instagram refused the video's track: later tries go without it. */
  private async dropAudio(video: VideoRecord, error: unknown): Promise<void> {
    const latest = await this.history.video(video.id);
    const music = latest?.music;
    if (!music?.instagram || music.instagram.dropped) return;
    const reason = instagramErrorMessage(error);
    await this.history.updateVideo(video.id, {
      music: { ...music, instagram: { ...music.instagram, dropped: reason } },
    });
    this.log('warn', 'audio-dropped', {
      videoId: video.id,
      audioId: music.instagram.audioId,
      error: reason,
    });
  }

  /* Whether the published reel plays Instagram's track, for the history
   * and the logs; reading it never holds the publication up. */
  private async checkAudio(video: VideoRecord, mediaId: string): Promise<void> {
    if (video.music?.source !== 'instagram') return;
    try {
      const type = await this.graph.mediaAudioType(mediaId);
      const latest = await this.history.video(video.id);
      const music = latest?.music;
      if (music?.instagram) {
        await this.history.updateVideo(video.id, {
          music: {
            ...music,
            instagram: { ...music.instagram, publishedAudio: type },
          },
        });
      }
      this.log(type === 'MUSIC' ? 'log' : 'warn', 'reel-audio', {
        videoId: video.id,
        mediaId,
        mediaAudioType: type,
        audioId: music?.instagram?.audioId,
        dropped: Boolean(music?.instagram?.dropped),
      });
    } catch (error) {
      this.log('warn', 'reel-audio-unread', {
        videoId: video.id,
        mediaId,
        error: instagramErrorMessage(error),
      });
    }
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

  /* Records the reel's events in the promotion history the posts and the
   * Stories share (channel reel), so that they count toward their venues'
   * weekly limit. The reel is out by now, so a failure is only logged. */
  private async recordPromotion(
    video: VideoRecord,
    publication: PublicationRecord,
    now: Date,
    media: { mediaId: string; permalink: string | null } | null,
  ): Promise<void> {
    try {
      await this.promotions.recordReel(
        video.events.map((event) => event.id),
        ledgerReel(video, publication).runKey,
        media,
        now,
      );
    } catch (error) {
      this.log('warn', 'promotion-not-recorded', {
        videoId: video.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`social-videos.${event} ${JSON.stringify(fields)}`);
  }
}

/**
 * The track from Instagram's library an attempt sends: none for a video
 * without one or whose track Instagram refused, and none on the last try
 * after failed ones, in case the track was why they failed.
 */
function reelAudio(
  video: VideoRecord,
  attempt: number,
  config: SocialVideoConfig,
): string | null {
  const music = video.music?.instagram;
  if (video.music?.source !== 'instagram' || !music || music.dropped) {
    return null;
  }
  if (attempt > 1 && attempt >= config.maxRetries) return null;
  return music.audioId;
}

/* What the ledger keeps of a reel: the night's reel expires the next
 * morning, the week's and a group's the Monday after their week. */
function ledgerReel(
  video: VideoRecord,
  publication: PublicationRecord,
): LedgerPublication {
  return {
    content: reelContent(video.theme, video.videoDate),
    runKey: `${video.videoKey}:instagram:${publication.attempts}`,
    caption: publication.caption,
    events: video.events.map((event) => ({
      id: event.id,
      title: event.title,
      venueId: event.venueId,
      venue: event.venue,
      startsAt: event.startsAt,
    })),
    videoId: video.id,
    startedAt: new Date(publication.attemptStartedAt ?? publication.createdAt),
  };
}

function isAudioRefusal(error: unknown): boolean {
  return (
    error instanceof InstagramApiError &&
    error.refused &&
    AUDIO_ERROR.test(error.message)
  );
}
