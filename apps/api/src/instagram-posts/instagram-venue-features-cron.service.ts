import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';
import { instagramEnabled, POST_TIME_ZONE } from './instagram-post-rules';
import { publishDelay } from './instagram-publish-delay';
import { InstagramVenueFeaturesService } from './instagram-venue-features.service';

@Injectable()
export class InstagramVenueFeaturesCronService {
  private readonly logger = new Logger(InstagramVenueFeaturesCronService.name);

  constructor(private readonly features: InstagramVenueFeaturesService) {}

  // Belgrade time: at 13:05 on the scheduled days, then hourly until 16:05
  // in case a run fails or the day's budget is full. A day's feature goes
  // out once. Each run waits the day's delay first, so that it doesn't go
  // out at the same minute every time.
  @Cron('5 13-16 * * *', {
    name: 'instagram-venue-features',
    timeZone: POST_TIME_ZONE,
  })
  async publishScheduled(): Promise<void> {
    if (!instagramEnabled(process.env.INSTAGRAM_ENABLED)) return;
    try {
      const date = calendarDateInZone(new Date(), POST_TIME_ZONE);
      const minutes = publishDelay('venue-feature')(date);
      await new Promise((resolve) => setTimeout(resolve, minutes * 60_000));
      await this.features.publishScheduled();
    } catch (error) {
      this.logger.error(
        'Scheduled Instagram venue feature failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
