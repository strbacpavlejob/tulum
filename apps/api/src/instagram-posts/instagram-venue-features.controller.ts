import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../common/guards/admin.guard';
import { InstagramVenueFeaturesService } from './instagram-venue-features.service';

// Evergreen posts that each feature one venue — admin-only.
@ApiTags('instagram-venue-features')
@UseGuards(AdminGuard)
@Controller('instagram-venue-features')
export class InstagramVenueFeaturesController {
  constructor(private readonly features: InstagramVenueFeaturesService) {}

  /**
   * GET /instagram-venue-features/plan
   *
   * The schedule, whether everything is set up, how many venues were
   * featured and the next ones in line. Changes nothing.
   */
  @Get('plan')
  @ApiOperation({
    summary: 'Show the next venue features',
    description:
      'The feature days, whether today is a campaign day, whether Instagram, R2 and the ledger are set up, how many venues were featured, and the next ten in line (most followed first). Changes nothing.',
  })
  plan() {
    return this.features.plan();
  }

  /**
   * POST /instagram-venue-features/publish?dryRun=true
   *
   * Draws the next venue's feature and stores it to look at; without
   * dryRun, publishes it now (once a day).
   */
  @Post('publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish a venue feature now',
    description:
      'Picks the next venue never featured, draws its picture and publishes it, once a day. With dryRun the picture is only stored, and its link returned.',
  })
  @ApiQuery({ name: 'dryRun', required: false, type: Boolean })
  publish(@Query('dryRun') dryRun?: string) {
    return this.features.publish({ dryRun: dryRun === 'true' });
  }
}
