import { Module } from '@nestjs/common';
import { InstagramPostsModule } from '../instagram-posts/instagram-posts.module';
import { R2Module } from '../r2/r2.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { UsersModule } from '../users/users.module';
import { MusicTrendsService } from './music-trends.service';
import { SocialVideoAssetsService } from './social-video-assets.service';
import { SocialVideoCleanupService } from './social-video-cleanup.service';
import { SocialVideoGeneratorService } from './social-video-generator.service';
import { SocialVideoHistoryService } from './social-video-history.service';
import { SocialVideoPublisherService } from './social-video-publisher.service';
import { SocialVideosController } from './social-videos.controller';
import { SocialVideosCronService } from './social-videos-cron.service';
import { SocialVideosService } from './social-videos.service';
import { VideoRendererService } from './video-renderer.service';

/*
 * The daily short videos for Instagram Reels and TikTok, rendered with
 * Remotion (apps/api/video-composition) from the events the Instagram posts pick
 * from. docs/social-videos.md.
 */
@Module({
  imports: [SupabaseModule, R2Module, UsersModule, InstagramPostsModule],
  controllers: [SocialVideosController],
  providers: [
    SocialVideosService,
    SocialVideosCronService,
    SocialVideoGeneratorService,
    SocialVideoPublisherService,
    SocialVideoCleanupService,
    SocialVideoHistoryService,
    SocialVideoAssetsService,
    VideoRendererService,
    MusicTrendsService,
  ],
})
export class SocialVideosModule {}
