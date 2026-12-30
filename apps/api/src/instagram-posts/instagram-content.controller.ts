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
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
  LedgerPost,
  PublicationStatus,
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
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async list(@Query('status') status?: string, @Query('limit') limit?: string) {
    if (status && !STATUSES.includes(status as PublicationStatus)) {
      throw new BadRequestException(`status is one of ${STATUSES.join(', ')}`);
    }
    const count = limit ? Number(limit) : 50;
    if (!Number.isInteger(count) || count < 1 || count > MAX_LIMIT) {
      throw new BadRequestException(`limit is 1 to ${MAX_LIMIT}`);
    }
    return answer(() =>
      this.ledger.list(status as PublicationStatus | undefined, count),
    );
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
