import {
  BadRequestException,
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
import { InstagramNewYearService } from './instagram-new-year.service';
import { InstagramPostsService } from './instagram-posts.service';
import { InstagramStoriesService } from './instagram-stories.service';

const FORMATS = ['post', 'story'] as const;

// The New Year campaign on Tulum's Instagram account — admin-only.
@ApiTags('instagram-new-year')
@UseGuards(AdminGuard)
@Controller('instagram-new-year')
export class InstagramNewYearController {
  constructor(
    private readonly instagramNewYearService: InstagramNewYearService,
    private readonly instagramPostsService: InstagramPostsService,
    private readonly instagramStoriesService: InstagramStoriesService,
  ) {}

  /**
   * GET /instagram-new-year/plan
   *
   * The campaign's schedules and next slots, how many of New Year's events
   * it has shown and how often, the estimated daily API use, and what a
   * post and a run of stories now would show. Draws nothing and changes
   * nothing.
   */
  @Get('plan')
  @ApiOperation({
    summary: 'Show the Instagram New Year campaign',
    description:
      "The campaign's post and story slots with their event counts, the next ten, its cooldowns, its coverage (New Year's events available, shown, left, repeats and showings by format), each day's estimated Instagram API use with the account's last 24 hours, and what a carousel and a run of stories now would show.",
  })
  async plan() {
    const [campaign, post, stories] = await Promise.all([
      this.instagramNewYearService.overview(),
      this.instagramPostsService.planNewYearPost(),
      this.instagramStoriesService.planNewYearStories(),
    ]);
    return { campaign, post, stories };
  }

  /**
   * POST /instagram-new-year/publish
   *
   * Publishes a campaign post (once a day) or a run of campaign stories
   * now, outside the schedule, under the campaign's rules. With dryRun=true
   * they are only drawn and stored in R2, and their links returned: no
   * history is written and no slot used.
   */
  @Post('publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish a New Year post or stories now',
    description:
      "Picks New Year's Eve and Day events, never-shown ones first, and publishes a carousel of them or a story for each of a few. With dryRun they are only stored, and their links returned.",
  })
  @ApiQuery({ name: 'format', required: true, enum: FORMATS })
  @ApiQuery({
    name: 'dryRun',
    required: false,
    type: Boolean,
    description: 'Draw and store the pictures, but post nothing',
  })
  publish(@Query('format') format?: string, @Query('dryRun') dryRun?: string) {
    const options = { dryRun: dryRun === 'true' };
    if (format === 'post') {
      return this.instagramPostsService.publishNewYearPost(options);
    }
    if (format === 'story') {
      return this.instagramStoriesService.publishNewYearStories(options);
    }
    throw new BadRequestException(`format is one of ${FORMATS.join(', ')}`);
  }
}
