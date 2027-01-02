import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  instagramEnabled,
  POST_TIME_ZONE,
} from '../instagram-posts/instagram-post-rules';
import { SocialVideosService } from './social-videos.service';

@Injectable()
export class SocialVideosCronService {
  private readonly logger = new Logger(SocialVideosCronService.name);

  constructor(private readonly socialVideosService: SocialVideosService) {}

  // Every ten minutes, so that SOCIAL_VIDEO_GENERATE_AT and _PUBLISH_AT (09:00
  // and 12:00 Belgrade time by default) can change without a deploy. A tick
  // with nothing due reads the settings and stops; with
  // SOCIAL_VIDEO_ENABLED off it touches nothing.
  @Cron('*/10 * * * *', { name: 'social-videos', timeZone: POST_TIME_ZONE })
  async tick(): Promise<void> {
    // INSTAGRAM_ENABLED off stops the renders and reels with every other
    // Instagram job; the sweep still deletes files.
    if (!instagramEnabled(process.env.INSTAGRAM_ENABLED)) return;
    try {
      await this.socialVideosService.tick();
    } catch (error) {
      this.logger.error(
        'social-videos.tick-failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // Hourly: deletes the files no platform needs, abandons what waited past
  // SOCIAL_VIDEO_TEMP_RETENTION_HOURS, removes stray temporary files, and
  // refreshes the trending sounds when that is set up and due.
  @Cron('35 * * * *', { name: 'social-videos-sweep', timeZone: POST_TIME_ZONE })
  async sweep(): Promise<void> {
    try {
      await this.socialVideosService.sweep();
    } catch (error) {
      this.logger.error(
        'social-videos.sweep-failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
