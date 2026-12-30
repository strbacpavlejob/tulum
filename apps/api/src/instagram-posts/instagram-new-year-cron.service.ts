import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { instagramEnabled, POST_TIME_ZONE } from './instagram-post-rules';
import { InstagramPostsService } from './instagram-posts.service';
import { InstagramStoriesService } from './instagram-stories.service';

@Injectable()
export class InstagramNewYearCronService {
  private readonly logger = new Logger(InstagramNewYearCronService.name);

  constructor(
    private readonly instagramPostsService: InstagramPostsService,
    private readonly instagramStoriesService: InstagramStoriesService,
  ) {}

  // Every five minutes, like the daily stories, so that the times in
  // INSTAGRAM_NEW_YEAR_POSTS and INSTAGRAM_NEW_YEAR_STORIES can change
  // without a deploy. Outside the campaign's slots a tick does nothing;
  // within them, a slot runs once, and a failed one is tried again 10 and
  // 30 minutes after its time.
  @Cron('*/5 * * * *', {
    name: 'instagram-new-year',
    timeZone: POST_TIME_ZONE,
  })
  async publishDue(): Promise<void> {
    if (!instagramEnabled(process.env.INSTAGRAM_ENABLED)) return;
    try {
      const run = await this.instagramPostsService.publishDueNewYearPost();
      if (run?.outcome === 'not-configured') {
        this.logger.log(
          `Instagram New Year post for ${run.newYearSlot} skipped: ${run.error}`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Scheduled Instagram New Year post failed',
        error instanceof Error ? error.stack : String(error),
      );
    }

    try {
      await this.instagramStoriesService.publishDueNewYearStories();
    } catch (error) {
      this.logger.error(
        'Scheduled Instagram New Year stories failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
