import { Module } from '@nestjs/common';
import { R2Module } from '../r2/r2.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { UsersModule } from '../users/users.module';
import { InstagramGraphService } from './instagram-graph.service';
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
import { PublicationHistoryService } from './publication-history.service';

@Module({
  imports: [SupabaseModule, R2Module, UsersModule],
  controllers: [
    InstagramPostsController,
    InstagramStoriesController,
    InstagramNewYearController,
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
  ],
  // The short videos (social-videos) publish reels with the same client and
  // pick from the same events.
  exports: [InstagramGraphService, InstagramPostsDataService],
})
export class InstagramPostsModule {}
