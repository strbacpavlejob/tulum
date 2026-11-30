import { Injectable, Logger } from '@nestjs/common';
import { R2Service } from '../r2/r2.service';
import { SocialVideoConfig } from './social-video-config';
import {
  PublicationStatus,
  SocialVideoHistoryService,
  VideoRecord,
} from './social-video-history.service';

/*
 * Rendered videos are temporary: the MP4 and its cover stay in R2 only
 * while a platform still needs them. They go as soon as every platform the
 * video went to has it (published) or never will (abandoned), and at the
 * latest when the retention period ends, which also abandons what is still
 * waiting (an approval, a manual TikTok post, a failed try). A failed
 * deletion is tried again by the hourly sweep, which also deletes files in
 * the temporary folder that no video row names. Only keys under the
 * temporary prefix are ever deleted: the permanent assets can't be.
 */

const DONE: PublicationStatus[] = ['published', 'abandoned'];

/* Abandoned when the retention ends; publications Instagram is working on
 * are left to the publisher, which gives them up after their tries. */
const EXPIRES: PublicationStatus[] = [
  'awaiting_approval',
  'ready',
  'failed',
  'manual',
];

export interface SweepResult {
  expired: number;
  deleted: number;
  failed: number;
  orphans: number;
}

@Injectable()
export class SocialVideoCleanupService {
  private readonly logger = new Logger(SocialVideoCleanupService.name);

  constructor(
    private readonly history: SocialVideoHistoryService,
    private readonly r2Service: R2Service,
  ) {}

  /**
   * Deletes a video's files if no platform needs them any more: 'deleted',
   * 'kept' (still needed, or nothing to delete) or 'failed'.
   */
  async cleanupVideo(
    video: VideoRecord,
    config: SocialVideoConfig,
    now = new Date(),
  ): Promise<'deleted' | 'kept' | 'failed'> {
    const keys = [video.videoObjectKey, video.coverObjectKey].filter(
      (key): key is string => key !== null,
    );
    if (keys.length === 0 || !filesNoLongerNeeded(video, config, now)) {
      return 'kept';
    }
    const claimed = await this.history.updateVideo(
      video.id,
      { cleanup_status: 'pending' },
      { cleanup: ['retained', 'failed'] },
    );
    if (!claimed) return 'kept';

    try {
      for (const key of keys) {
        if (!key.startsWith(config.tempPrefix)) {
          throw new Error(
            `${key} is outside ${config.tempPrefix}; not deleted`,
          );
        }
        await this.r2Service.deleteObject(key);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.history.updateVideo(
        video.id,
        {
          cleanup_status: 'failed',
          cleanup_attempts: video.cleanupAttempts + 1,
          cleanup_error: message,
        },
        { cleanup: ['pending'] },
      );
      this.log('error', 'files-not-deleted', {
        videoId: video.id,
        keys,
        error: message,
      });
      return 'failed';
    }

    await this.history.updateVideo(
      video.id,
      {
        cleanup_status: 'cleaned_up',
        video_object_key: null,
        cover_object_key: null,
        assets_deleted_at: now.toISOString(),
        cleanup_error: null,
      },
      { cleanup: ['pending'] },
    );
    this.log('log', 'files-deleted', { videoId: video.id, keys });
    return 'deleted';
  }

  /**
   * The hourly pass: abandons what waited past the retention, deletes the
   * files no platform needs (again, where a deletion failed), and removes
   * files in the temporary folder that no video names once they are older
   * than the retention.
   */
  async sweep(
    config: SocialVideoConfig,
    now = new Date(),
  ): Promise<SweepResult> {
    const result: SweepResult = {
      expired: 0,
      deleted: 0,
      failed: 0,
      orphans: 0,
    };
    const videos = await this.history.videosWithFiles();
    for (const video of videos) {
      if (expired(video, config, now)) {
        for (const publication of video.publications) {
          if (!EXPIRES.includes(publication.status)) continue;
          const done = await this.history.updatePublication(
            publication.id,
            [publication.status],
            {
              status: 'abandoned',
              abandoned_at: now.toISOString(),
              error: `Not published within ${config.retentionHours} hours`,
            },
          );
          if (done) {
            result.expired += 1;
            publication.status = 'abandoned';
            this.log('warn', 'publication-expired', {
              videoId: video.id,
              platform: publication.platform,
            });
          }
        }
      }
      const outcome = await this.cleanupVideo(video, config, now);
      if (outcome === 'deleted') result.deleted += 1;
      if (outcome === 'failed') result.failed += 1;
    }
    result.orphans = await this.deleteOrphans(
      config,
      now,
      new Set(videos.flatMap((v) => [v.videoObjectKey, v.coverObjectKey])),
    );
    if (result.expired + result.deleted + result.failed + result.orphans > 0) {
      this.log('log', 'sweep-finished', { ...result });
    }
    return result;
  }

  /* Files in the temporary folder older than the retention that no video
   * row names: a run that died after uploading, or old previews. */
  private async deleteOrphans(
    config: SocialVideoConfig,
    now: Date,
    named: Set<string | null>,
  ): Promise<number> {
    const cutoff = now.getTime() - config.retentionHours * 3_600_000;
    let deleted = 0;
    const objects = await this.r2Service.listObjects(config.tempPrefix);
    for (const object of objects) {
      if (
        !object.key.startsWith(config.tempPrefix) ||
        named.has(object.key) ||
        !object.lastModified ||
        object.lastModified.getTime() > cutoff
      ) {
        continue;
      }
      try {
        await this.r2Service.deleteObject(object.key);
        deleted += 1;
      } catch (error) {
        this.log('warn', 'orphan-not-deleted', {
          key: object.key,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (deleted > 0) this.log('log', 'orphans-deleted', { count: deleted });
    return deleted;
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`social-videos.${event} ${JSON.stringify(fields)}`);
  }
}

/* Whether the retention has ended for a video: counted from its render. */
function expired(
  video: VideoRecord,
  config: SocialVideoConfig,
  now: Date,
): boolean {
  const since = Date.parse(video.renderedAt ?? video.createdAt);
  return now.getTime() - since >= config.retentionHours * 3_600_000;
}

/**
 * Whether no platform needs a video's files: every publication is done, or
 * the retention has ended and none is being worked on. A video that went to
 * no platform (both were off) keeps them until the retention ends.
 */
export function filesNoLongerNeeded(
  video: VideoRecord,
  config: SocialVideoConfig,
  now: Date,
): boolean {
  const pastRetention = expired(video, config, now);
  if (video.publications.length === 0) return pastRetention;
  return video.publications.every(
    (publication) =>
      DONE.includes(publication.status) ||
      (pastRetention && publication.status === 'unknown'),
  );
}
