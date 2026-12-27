import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { UserId } from '../common/decorators/user-id.decorator';
import { StickerScanDto } from './dto/sticker-scan.dto';
import { StickerScansService } from './sticker-scans.service';

@ApiTags('sticker-scans')
@Controller('sticker-scans')
export class StickerScansController {
  constructor(private readonly scans: StickerScansService) {}

  /**
   * Public: the web app sends one when a QR code opened it. With a valid
   * Bearer token the scan is kept with that guest.
   */
  @Post()
  @Public()
  @ApiSecurity({})
  @HttpCode(HttpStatus.NO_CONTENT)
  async record(@Body() dto: StickerScanDto, @UserId() userId?: string) {
    await this.scans.record(dto, userId);
  }
}
