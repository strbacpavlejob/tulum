import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ClerkAuthGuard } from './common/guards/clerk-auth.guard';
import { AdminGuard } from './common/guards/admin.guard';
import { CleanupModule } from './cleanup/cleanup.module';
import { ScrapeModule } from './scrape/scrape.module';
import { EventsModule } from './events/events.module';
import { InstagramModule } from './instagram/instagram.module';
import { ChatsModule } from './chats/chats.module';
import { FavoritesModule } from './favorites/favorites.module';
import { GeocoderModule } from './geocoder/geocoder.module';
import { MatchesModule } from './matches/matches.module';
import { StatisticsModule } from './statistics/statistics.module';
import { TicketsModule } from './tickets/tickets.module';
import { UsersModule } from './users/users.module';
import { VenuesModule } from './venues/venues.module';
import { VenuePicturesModule } from './venue-pictures/venue-pictures.module';
import { VenueCapacityModule } from './venue-capacity/venue-capacity.module';
import { ExternalPicturesModule } from './external-pictures/external-pictures.module';
import { InstagramPostsModule } from './instagram-posts/instagram-posts.module';
import { SocialVideosModule } from './social-videos/social-videos.module';
import { RedisModule } from './redis/redis.module';
import { GuestsModule } from './guests/guests.module';
import { SeedModule } from './seed/seed.module';
import { SettingsModule } from './settings/settings.module';
import { ReportsModule } from './reports/reports.module';
import { GuestSafetyModule } from './guest-safety/guest-safety.module';
import { RetentionModule } from './retention/retention.module';

@Module({
  imports: [
    SentryModule.forRoot(),
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    RedisModule,
    CleanupModule,
    ScrapeModule,
    EventsModule,
    InstagramModule,
    ChatsModule,
    FavoritesModule,
    GeocoderModule,
    MatchesModule,
    StatisticsModule,
    TicketsModule,
    UsersModule,
    VenuesModule,
    VenuePicturesModule,
    VenueCapacityModule,
    ExternalPicturesModule,
    InstagramPostsModule,
    SocialVideosModule,
    GuestsModule,
    SeedModule,
    SettingsModule,
    ReportsModule,
    GuestSafetyModule,
    RetentionModule,
  ],
  controllers: [AppController],
  providers: [
    // Reports unexpected errors (not HttpExceptions such as 401 or 404) to
    // Sentry, then answers as Nest's default filter would.
    {
      provide: APP_FILTER,
      useClass: SentryGlobalFilter,
    },
    AppService,
    AdminGuard,
    {
      provide: APP_GUARD,
      useClass: ClerkAuthGuard,
    },
  ],
})
export class AppModule {}
