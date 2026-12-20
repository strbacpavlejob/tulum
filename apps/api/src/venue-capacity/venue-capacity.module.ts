import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { UsersModule } from '../users/users.module';
import { VenueCapacityFilterService } from './venue-capacity-filter.service';
import { VenueCapacityController } from './venue-capacity.controller';
import { VenueCapacityService } from './venue-capacity.service';

@Module({
  imports: [SupabaseModule, UsersModule],
  controllers: [VenueCapacityController],
  providers: [VenueCapacityFilterService, VenueCapacityService],
  exports: [VenueCapacityFilterService],
})
export class VenueCapacityModule {}
