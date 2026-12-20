import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CAPACITY_CONFIDENCES,
  VENUE_CAPACITIES,
  type CapacityConfidence,
  type VenueCapacity,
} from '../venue-capacity';

/** Sizes past this are a typo: Belgrade Arena holds about 20,000. */
const MAX_PEOPLE = 100000;

/**
 * What an admin can give back to research: their classification stays
 * (manual) unless they release it (needs_review).
 */
export const OVERRIDE_STATUSES = ['manual', 'needs_review'] as const;

export class UpdateVenueCapacityDto {
  @ApiProperty({ enum: VENUE_CAPACITIES, example: 'L' })
  @IsIn(VENUE_CAPACITIES)
  capacity_category!: VenueCapacity;

  @ApiProperty({ enum: CAPACITY_CONFIDENCES, example: 'HIGH' })
  @IsIn(CAPACITY_CONFIDENCES)
  capacity_confidence!: CapacityConfidence;

  @ApiPropertyOptional({
    description: 'Estimated minimum capacity, people. Null clears it.',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PEOPLE)
  capacity_estimate_min?: number | null;

  @ApiPropertyOptional({
    description: 'Estimated maximum capacity, people. Null clears it.',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PEOPLE)
  capacity_estimate_max?: number | null;

  @ApiPropertyOptional({
    description:
      'The capacity the venue or an official document states, people. Null clears it.',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PEOPLE)
  capacity_verified?: number | null;

  @ApiPropertyOptional({
    description: 'Why: what the classification rests on. Null clears it.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  capacity_notes?: string | null;

  @ApiPropertyOptional({
    description: 'Links to the evidence. Left out, the saved ones stay.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUrl({ require_protocol: true }, { each: true })
  capacity_sources?: string[];

  @ApiPropertyOptional({
    description:
      'manual (the default) keeps research from changing it; needs_review hands it back to research.',
    enum: OVERRIDE_STATUSES,
  })
  @IsOptional()
  @IsIn(OVERRIDE_STATUSES)
  capacity_status?: (typeof OVERRIDE_STATUSES)[number];
}
