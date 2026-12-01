import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../common/guards/admin.guard';
import type { VideoPlatform } from './social-video-history.service';
import { isVideoTheme, VIDEO_THEMES } from './social-video-rules';
import type { VideoTheme } from './video-props';
import {
  SocialVideosService,
  VideoNotFoundError,
} from './social-videos.service';

const PLATFORMS: VideoPlatform[] = ['instagram', 'tiktok'];

// The daily reels and the TikTok videos made on the dashboard — admin-only.
// docs/social-videos.md.
@ApiTags('social-videos')
@UseGuards(AdminGuard)
@Controller('social-videos')
export class SocialVideosController {
  constructor(private readonly socialVideosService: SocialVideosService) {}

  @Get('plan')
  @ApiOperation({
    summary: "Show the videos' settings and today's plan",
    description:
      "The settings and their warnings, whether R2, Instagram and the history are set up, today's theme and the events it could show, the capybaras and tracks in R2, and the last week's videos. Changes nothing.",
  })
  plan() {
    return this.socialVideosService.plan();
  }

  @Get()
  @ApiOperation({
    summary: "List the last month's videos",
    description:
      'Reels and TikTok videos (kind), each with its events, music, capybaras, file links (while they exist) and where it went: per platform its status, caption, link and errors.',
  })
  list() {
    return this.socialVideosService.list();
  }

  @Get('preview')
  @ApiOperation({
    summary: 'Show the latest preview',
    description:
      'The latest dry run, made here or by the daily dry run: rendering (with its stage and progress) or done (the video, too few events, or the error); preview is null when there is none. Changes nothing.',
  })
  async preview() {
    // Wrapped: a bare null would go out as an empty body, which isn't JSON.
    return { preview: await this.socialVideosService.latestRender('preview') };
  }

  @Get('tiktok')
  @ApiOperation({
    summary: 'Show the latest TikTok video made here',
    description:
      'Rendering (with its stage and progress) or done (the video and its row, too few events, or the error); render is null when there is none. Changes nothing.',
  })
  async latestTikTok() {
    return { render: await this.socialVideosService.latestRender('tiktok') };
  }

  @Post('tiktok')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Make a TikTok video now',
    description:
      "Today's theme unless one is given, any day, whatever the reels' settings. The answer comes at once ('started', or 'in-progress' while another render runs); the video renders in the background into R2 and is recorded with a manual TikTok publication (its caption and a sound to add in the app), to post by hand and confirm. GET /social-videos/tiktok shows how it gets on.",
  })
  @ApiQuery({ name: 'theme', required: false, enum: VIDEO_THEMES })
  tiktok(@Query('theme') theme?: string) {
    return this.socialVideosService.startTikTok({ theme: parseTheme(theme) });
  }

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Render a video now',
    description:
      "Today's theme unless one is given. With dryRun=true it is a preview of the reel: the answer comes at once ('started', or 'in-progress' while another render runs), the video renders in the background into R2, nothing is recorded or published, and GET /social-videos/preview shows how it gets on. Otherwise the video is recorded and published as a reel like a scheduled one, and the answer waits for the render.",
  })
  @ApiQuery({ name: 'theme', required: false, enum: VIDEO_THEMES })
  @ApiQuery({ name: 'dryRun', required: false, type: Boolean })
  generate(@Query('theme') theme?: string, @Query('dryRun') dryRun?: string) {
    return this.socialVideosService.generateNow({
      theme: parseTheme(theme),
      dryRun: dryRun !== 'false',
    });
  }

  @Post('tick')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Run the heartbeat's work now",
    description:
      'What the ten-minute cron does: renders what is due, retries, and takes each open publication a step. Respects every setting.',
  })
  tick() {
    return this.socialVideosService.tick();
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Approve a video's reel" })
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.withVideo(() => this.socialVideosService.approve(id));
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a manual post (TikTok)',
    description:
      'After posting the video in the TikTok app: marks it published, with its link if given. The temporary file is deleted once no platform needs it.',
  })
  @ApiQuery({ name: 'platform', required: false, enum: PLATFORMS })
  @ApiQuery({ name: 'permalink', required: false })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('platform') platform = 'tiktok',
    @Query('permalink') permalink?: string,
  ) {
    return this.withVideo(() =>
      this.socialVideosService.confirm(
        id,
        parsePlatform(platform),
        permalink?.trim() || null,
      ),
    );
  }

  @Post(':id/abandon')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Give up a video's publication",
    description:
      'One platform, or all when none is given. Publications Instagram is processing are left.',
  })
  @ApiQuery({ name: 'platform', required: false, enum: PLATFORMS })
  abandon(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('platform') platform?: string,
  ) {
    return this.withVideo(() =>
      this.socialVideosService.abandon(
        id,
        platform ? parsePlatform(platform) : undefined,
      ),
    );
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Try a failed or abandoned publication again' })
  @ApiQuery({ name: 'platform', required: true, enum: PLATFORMS })
  retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('platform') platform: string,
  ) {
    return this.withVideo(() =>
      this.socialVideosService.retry(id, parsePlatform(platform)),
    );
  }

  private async withVideo<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof VideoNotFoundError) {
        throw new NotFoundException(`No video ${error.message}`);
      }
      throw error;
    }
  }
}

function parseTheme(value: string | undefined): VideoTheme | undefined {
  if (value === undefined || value === '') return undefined;
  if (!isVideoTheme(value)) {
    throw new BadRequestException(`theme is one of ${VIDEO_THEMES.join(', ')}`);
  }
  return value;
}

function parsePlatform(value: string): VideoPlatform {
  if (!(PLATFORMS as string[]).includes(value)) {
    throw new BadRequestException(`platform is one of ${PLATFORMS.join(', ')}`);
  }
  return value as VideoPlatform;
}
