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
import { InstagramPostsService } from './instagram-posts.service';
import { InstagramStoriesService } from './instagram-stories.service';

const FORMATS = ['post', 'story'] as const;

// The New Year campaign on Tulum's Instagram account — admin-only.
@ApiTags('instagram-new-year')
@UseGuards(AdminGuard)
@Controller('instagram-new-year')
export class InstagramNewYearController {
  constructor(
    private readonly instagramPostsService: InstagramPostsService,
    private readonly instagramStoriesService: InstagramStoriesService,
  ) {}

  /**
   * GET /instagram-new-year/plan
   *
   * The campaign's schedules, the slots running now and next, and what a
   * post and a run of stories now would show. Draws nothing and changes
   * nothing.
   */
  @Get('plan')
  @ApiOperation({
    summary: 'Show the Instagram New Year campaign',
    description:
      "The campaign's post and story times, whether Instagram, R2 and the history are set up, the slots running now with their records, and the New Year's Eve and Day events a post and a run of stories now would show.",
  })
  async plan() {
    const [post, stories] = await Promise.all([
      this.instagramPostsService.planNewYearPost(),
      this.instagramStoriesService.planNewYearStories(),
    ]);
    return { post, stories };
  }

  /**
   * POST /instagram-new-year/publish
   *
   * Publishes a campaign post (once a day) or a run of campaign stories
   * now, outside the schedule. No event is promoted twice. With
   * dryRun=true they are only drawn and stored in R2, and their links
   * returned.
   */
  @Post('publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish a New Year post or stories now',
    description:
      "Picks New Year's Eve and Day events that haven't been promoted, and publishes a carousel of them or a story for each of a few. With dryRun they are only stored, and their links returned.",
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
