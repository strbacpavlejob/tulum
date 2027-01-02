import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';
import { instagramEnabled, POST_TIME_ZONE } from './instagram-post-rules';
import { InstagramPostsService } from './instagram-posts.service';
import { publishDelay } from './instagram-publish-delay';

@Injectable()
export class InstagramPostsCronService {
  private readonly logger = new Logger(InstagramPostsCronService.name);

  constructor(private readonly instagramPostsService: InstagramPostsService) {}

  // Belgrade time: at 18:05, after the day's scrape and picture jobs, then
  // every hour until 21:05 in case a run fails. A day's post goes out once;
  // the runs after it find it recorded and stop. Each run waits the day's
  // delay first (up to INSTAGRAM_PUBLISH_DELAY_MINUTES), so that the post
  // doesn't go out at the same minute every day.
  @Cron('5 18-21 * * *', {
    name: 'instagram-posts-daily',
    timeZone: POST_TIME_ZONE,
  })
  async publishScheduledPost(): Promise<void> {
    if (!instagramEnabled(process.env.INSTAGRAM_ENABLED)) return;
    try {
      const date = calendarDateInZone(new Date(), POST_TIME_ZONE);
      const minutes = publishDelay('weekly-post')(date);
      await new Promise((resolve) => setTimeout(resolve, minutes * 60_000));
      const run = await this.instagramPostsService.publishScheduledPost();
      if (run.outcome === 'not-configured') {
        this.logger.log(
          `Instagram ${run.kind} post for ${run.date} skipped: INSTAGRAM_ACCESS_TOKEN is not set`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Scheduled Instagram post failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
