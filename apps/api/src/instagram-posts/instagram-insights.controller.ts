import {
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../common/guards/admin.guard';
import {
  InsightsRun,
  InsightsTableMissingError,
  InstagramInsightsService,
  StoredInsights,
} from './instagram-insights.service';

const MAX_LIMIT = 200;

// Instagram's insights of the account's posts, as the daily job read them,
// and a way to run that job now: admin-only.
@ApiTags('instagram-content')
@UseGuards(AdminGuard)
@Controller('instagram-content/insights')
export class InstagramInsightsController {
  constructor(private readonly insights: InstagramInsightsService) {}

  /**
   * GET /instagram-content/insights
   *
   * The newest captures: each post's reach, shares, saves, follows and
   * more, two days and a week after it went up.
   */
  @Get()
  @ApiOperation({
    summary: 'List the insights read for the account’s posts',
    description:
      'The newest captures first: each feed post’s or reel’s metrics as Instagram gave them two days (day2) and a week (day7) after it went up. Reads the database only.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1 to 200, 50 by default',
  })
  async list(
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ): Promise<StoredInsights[]> {
    return answer(() =>
      this.insights.list(Math.min(Math.max(limit, 1), MAX_LIMIT)),
    );
  }

  /**
   * POST /instagram-content/insights/run
   *
   * Reads the insights that are due now, as the daily run at 05:20 does.
   */
  @Post('run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Read the insights that are due now',
    description:
      'What the daily run does: reads Instagram’s insights of the posts that are due (two days and a week after each went up, once each) and stores them. Reads Instagram and writes only social_media_post_insights. Stops at the first refusal while the token lacks instagram_manage_insights.',
  })
  run(): Promise<InsightsRun> {
    return this.insights.captureDue();
  }
}

/* The table's absence as an HTTP answer. */
async function answer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof InsightsTableMissingError) {
      throw new ServiceUnavailableException(error.message);
    }
    throw error;
  }
}
