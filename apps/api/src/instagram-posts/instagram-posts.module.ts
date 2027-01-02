import { Module } from '@nestjs/common';
import { R2Module } from '../r2/r2.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { UsersModule } from '../users/users.module';
import { InstagramContentCleanupService } from './instagram-content-cleanup.service';
import { InstagramContentController } from './instagram-content.controller';
import { InstagramContentCronService } from './instagram-content-cron.service';
import { InstagramContentLedgerService } from './instagram-content-ledger.service';
import { InstagramContentRecoveryService } from './instagram-content-recovery.service';
import { InstagramGraphService } from './instagram-graph.service';
import { InstagramInsightsController } from './instagram-insights.controller';
import { InstagramInsightsService } from './instagram-insights.service';
import { InstagramNewYearController } from './instagram-new-year.controller';
import { InstagramNewYearCronService } from './instagram-new-year-cron.service';
import { InstagramNewYearService } from './instagram-new-year.service';
import { InstagramPostsController } from './instagram-posts.controller';
import { InstagramPostsCronService } from './instagram-posts-cron.service';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { InstagramPostsService } from './instagram-posts.service';
import { InstagramStoriesController } from './instagram-stories.controller';
import { InstagramStoriesCronService } from './instagram-stories-cron.service';
import { InstagramStoriesService } from './instagram-stories.service';
import { InstagramVenueFeaturesCronService } from './instagram-venue-features-cron.service';
import { InstagramVenueFeaturesController } from './instagram-venue-features.controller';
import { InstagramVenueFeaturesService } from './instagram-venue-features.service';
import { PublicationHistoryService } from './publication-history.service';

@Module({
  imports: [SupabaseModule, R2Module, UsersModule],
  controllers: [
    InstagramPostsController,
    InstagramStoriesController,
    InstagramNewYearController,
    InstagramContentController,
    InstagramVenueFeaturesController,
    InstagramInsightsController,
  ],
  providers: [
    InstagramPostsService,
    InstagramPostsDataService,
    InstagramGraphService,
    InstagramPostsCronService,
    InstagramStoriesService,
    InstagramStoriesCronService,
    InstagramNewYearCronService,
    InstagramNewYearService,
    PublicationHistoryService,
    InstagramContentLedgerService,
    InstagramContentRecoveryService,
    InstagramContentCleanupService,
    InstagramContentCronService,
    InstagramVenueFeaturesService,
    InstagramVenueFeaturesCronService,
    InstagramInsightsService,
  ],
  // The short videos (social-videos) publish reels with the same client,
  // pick from the same events, record their reels in the same ledger and
  // their events in the same promotion history.
  exports: [
    InstagramGraphService,
    InstagramPostsDataService,
    InstagramContentLedgerService,
    PublicationHistoryService,
  ],
})
export class InstagramPostsModule {}
