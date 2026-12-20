import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserId } from '../common/decorators/user-id.decorator';
import { AdminGuard } from '../common/guards/admin.guard';
import { SetVenueCapacityFilterDto } from './dto/set-venue-capacity-filter.dto';
import { UpdateVenueCapacityDto } from './dto/update-venue-capacity.dto';
import { VenueCapacityFilterService } from './venue-capacity-filter.service';
import { VenueCapacityService } from './venue-capacity.service';

// Decides which events guests can discover, and lists every venue's
// research — admin-only.
@ApiTags('venue-capacity')
@UseGuards(AdminGuard)
@Controller('venue-capacity')
export class VenueCapacityController {
  constructor(
    private readonly filterService: VenueCapacityFilterService,
    private readonly venueCapacityService: VenueCapacityService,
  ) {}

  @Get('filter')
  @ApiOperation({ summary: 'Read the venue capacity filter' })
  getFilter() {
    return this.filterService.getFilter();
  }

  @Put('filter')
  @ApiOperation({
    summary: 'Change the venue capacity filter',
    description:
      'Takes effect on the next request, in the app and on the guest site, without a new build. Events stay reachable by their link, a venue QR code, tickets, matches and chats.',
  })
  setFilter(@Body() body: SetVenueCapacityFilterDto, @UserId() userId: string) {
    return this.filterService.setFilter(body, userId);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Count classifications, and what each threshold would show',
  })
  getSummary() {
    return this.venueCapacityService.summary();
  }

  @Get('venues')
  @ApiOperation({
    summary: "Every venue's capacity classification and evidence",
  })
  listVenues() {
    return this.venueCapacityService.listVenues();
  }

  @Get('upcoming-events')
  @ApiOperation({
    summary: "Every venue's upcoming events, the filter aside",
    description:
      'For admin tools such as Outreach: the public feed leaves out the venues the filter hides.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number })
  listUpcomingEvents(
    @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
  ) {
    return this.venueCapacityService.upcomingEvents(
      Math.min(Math.max(days, 1), 92),
    );
  }

  @Patch('venues/:id')
  @ApiOperation({
    summary: "Override a venue's capacity classification",
    description:
      'Marked manual, so research never changes it; capacity_status needs_review hands it back to research.',
  })
  overrideVenue(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateVenueCapacityDto,
    @UserId() userId: string,
  ) {
    return this.venueCapacityService.overrideVenue(id, body, userId);
  }
}
