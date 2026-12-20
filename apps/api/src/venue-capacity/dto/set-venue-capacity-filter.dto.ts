import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import {
  VENUE_CAPACITY_ORDER,
  type VenueCapacityCategory,
} from '../venue-capacity';

export class SetVenueCapacityFilterDto {
  @ApiProperty({
    description:
      "Whether discovery (the feed, the map's pins, search and the guest site's map) leaves out the events of venues below the minimum. Off, every venue's events show, as before the filter.",
  })
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({
    description:
      'The smallest capacity category whose venues show, in the order XS < S < M < L < XL < XXL.',
    enum: VENUE_CAPACITY_ORDER,
    example: 'L',
  })
  @IsIn(VENUE_CAPACITY_ORDER)
  minimumCapacity!: VenueCapacityCategory;

  @ApiProperty({
    description:
      'Whether venues of unknown capacity (UNKNOWN, which includes those not researched yet) show too.',
  })
  @IsBoolean()
  includeUnknownCapacity!: boolean;
}
