import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../common/guards/admin.guard';
import { InstagramContentCleanupService } from './instagram-content-cleanup.service';
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
  LedgerPost,
  PublicationStatus,
  RemovalStatus,
} from './instagram-content-ledger.service';
import {
  InstagramContentRecoveryService,
  LedgerConfirmationError,
} from './instagram-content-recovery.service';

const STATUSES: PublicationStatus[] = [
  'publishing',
  'published',
  'failed',
  'unknown',
];

const REMOVALS: RemovalStatus[] = [
  'none',
  'scheduled',
  'removing',
  'manual',
  'removed',
  'kept',
];

const MAX_LIMIT = 200;

// The ledger of what the API put on Instagram, and a person's answers for
// the publications that ended without a clear one — admin-only.
@ApiTags('instagram-content')
@UseGuards(AdminGuard)
@Controller('instagram-content')
export class InstagramContentController {
  constructor(
    private readonly ledger: InstagramContentLedgerService,
    private readonly recovery: InstagramContentRecoveryService,
    private readonly cleanup: InstagramContentCleanupService,
  ) {}

  /**
   * GET /instagram-content/posts
   *
   * The ledger's rows, newest first. status=unknown lists the
   * publications waiting for a person, with what the recovery found.
   */
  @Get('posts')
  @ApiOperation({
    summary: "List the ledger of the API's Instagram posts",
    description:
      'Each media item the API published or tried to: its lifecycle and expiry, its outcome, how its media ID is known, and for an unclear publication the container status and the posts that could be it. Changes nothing.',
  })
  @ApiQuery({ name: 'status', required: false, enum: STATUSES })
  @ApiQuery({ name: 'removal', required: false, enum: REMOVALS })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async list(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('removal') removal?: string,
  ) {
    if (status && !STATUSES.includes(status as PublicationStatus)) {
      throw new BadRequestException(`status is one of ${STATUSES.join(', ')}`);
    }
    if (removal && !REMOVALS.includes(removal as RemovalStatus)) {
      throw new BadRequestException(`removal is one of ${REMOVALS.join(', ')}`);
    }
    const count = limit ? Number(limit) : 50;
    if (!Number.isInteger(count) || count < 1 || count > MAX_LIMIT) {
      throw new BadRequestException(`limit is 1 to ${MAX_LIMIT}`);
    }
    return answer(() =>
      this.ledger.list(
        status as PublicationStatus | undefined,
        count,
        removal as RemovalStatus | undefined,
      ),
    );
  }

  /**
   * GET /instagram-content/cleanup/plan
   *
   * The cleanup's dry run: its settings, and what a run now would do with
   * each due post. Changes nothing.
   */
  @Get('cleanup/plan')
  @ApiOperation({
    summary: 'Show what the cleanup would take down now',
    description:
      'The cleanup settings (enabled, method, interval, limits, whether the delete token is set) and each expired post with what a run now would do: delete it through the API, put it on the manual list, or wait for a retry. Changes nothing.',
  })
  plan() {
    return answer(() => this.cleanup.plan());
  }

  /**
   * POST /instagram-content/posts/:id/removed
   *
   * A person archived or deleted the post in the Instagram app.
   */
  @Post('posts/:id/removed')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record that a post was archived or deleted by hand',
    description:
      'For a weekly, seasonal or daily post that is scheduled for removal, on the manual list or kept: marks it removed by hand. Touches nothing on Instagram.',
  })
  markRemoved(@Param('id', ParseUUIDPipe) id: string): Promise<LedgerPost> {
    return answer(() => this.cleanup.markRemoved(id));
  }

  /**
   * POST /instagram-content/posts/:id/keep
   *
   * A person keeps the post up: no cleanup run takes it down.
   */
  @Post('posts/:id/keep')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Keep a post up',
    description:
      'For a post scheduled for removal or on the manual list: no cleanup run takes it down.',
  })
  keep(@Param('id', ParseUUIDPipe) id: string): Promise<LedgerPost> {
    return answer(() => this.cleanup.keep(id));
  }

  /**
   * POST /instagram-content/posts/:id/delete?confirm=<media id>
   *
   * Deletes one post through Instagram's API now: the test deletion on a
   * post a person chose, before the cleanup may delete by itself.
   */
  @Post('posts/:id/delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete one post through Instagram now',
    description:
      "Permanently deletes the post from Instagram with INSTAGRAM_DELETE_ACCESS_TOKEN, whether or not the cleanup is on. confirm must repeat the post's media ID. Only a weekly, seasonal or daily post whose media ID came from Instagram's answer or a person, still on the account. Deleting can't be undone: likes, comments and insights go with it.",
  })
  @ApiQuery({ name: 'confirm', required: true })
  deleteOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('confirm') confirm?: string,
  ): Promise<LedgerPost> {
    if (!confirm) {
      throw new BadRequestException("confirm repeats the post's media ID");
    }
    return answer(() => this.cleanup.deleteOne(id, confirm));
  }

  /**
   * POST /instagram-content/posts/:id/media?mediaId=
   *
   * A person confirms which post an unclear publication made, or replaces
   * a recovered one. The post must be the account's, of the publication's
   * kind, made after it started, and in no other row.
   */
  @Post('posts/:id/media')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm the post an unclear publication made',
    description:
      "Checks with Instagram that the post is the account's, of the right kind and made after the publication started, then records its media ID as confirmed. Only a confirmed or Instagram-given ID can later be deleted through the API.",
  })
  @ApiQuery({ name: 'mediaId', required: true })
  confirmMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('mediaId') mediaId?: string,
  ): Promise<LedgerPost> {
    if (!mediaId || !/^\d{5,30}$/.test(mediaId)) {
      throw new BadRequestException('mediaId is the post’s numeric media ID');
    }
    return answer(() => this.recovery.confirmMedia(id, mediaId));
  }

  /**
   * POST /instagram-content/posts/:id/not-published
   *
   * A person checked the account: an unclear publication put nothing on it.
   */
  @Post('posts/:id/not-published')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record that an unclear publication put nothing on Instagram',
    description:
      'For a publication still publishing or unknown, without a post: marks it failed. Its Redis record and the publishing history stay as they are.',
  })
  markNotPublished(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LedgerPost> {
    return answer(() => this.recovery.markNotPublished(id));
  }
}

/* The ledger's errors as HTTP answers. */
async function answer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ContentLedgerMissingError) {
      throw new ServiceUnavailableException(error.message);
    }
    if (error instanceof LedgerConfirmationError) {
      if (error.reason === 'not-found') {
        throw new NotFoundException(error.message);
      }
      if (error.reason === 'conflict') {
        throw new ConflictException(error.message);
      }
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
