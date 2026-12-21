import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { UserId } from '../common/decorators/user-id.decorator';
import { AdminGuard } from '../common/guards/admin.guard';
import { VenuesService } from './venues.service';

@ApiTags('venues')
@Controller('venues')
export class VenuesController {
  constructor(private readonly venuesService: VenuesService) {}

  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async uploadVenueImage(
    @UserId() userId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('venue_id') venueId?: string,
  ) {
    return this.venuesService.uploadVenueImage(userId, venueId, file);
  }

  @Delete('upload')
  @HttpCode(HttpStatus.OK)
  async deleteVenueImage(
    @UserId() userId: string,
    @Query('file') fileName: string,
  ) {
    await this.venuesService.deleteVenueImage(userId, fileName);
    return { success: true };
  }

  @Get()
  async getVenues(@Query('host_id') hostId?: string) {
    return this.venuesService.getVenues(hostId);
  }

  @Post()
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(FileInterceptor('picture'))
  async createVenue(
    @UserId() userId: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() picture?: Express.Multer.File,
  ) {
    return this.venuesService.createVenue(userId, body, picture);
  }

  @Get(':id')
  async getVenue(@Param('id', ParseUUIDPipe) id: string) {
    return this.venuesService.getVenueById(id);
  }

  /** Public: a venue's name and type, for the page that shows a venue its
   * stickers before they are printed (tulum-app.com/venue-stickers/<id>). */
  @Get(':id/public')
  @Public()
  @ApiSecurity({})
  async getPublicVenue(@Param('id', ParseUUIDPipe) id: string) {
    return this.venuesService.getPublicVenue(id);
  }

  @Patch(':id')
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(FileInterceptor('picture'))
  async updateVenue(
    @Param('id', ParseUUIDPipe) id: string,
    @UserId() userId: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() picture?: Express.Multer.File,
  ) {
    return this.venuesService.updateVenue(id, userId, body, picture);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async deleteVenue(
    @Param('id', ParseUUIDPipe) id: string,
    @UserId() userId: string,
  ) {
    await this.venuesService.deleteVenue(id, userId);
    return { success: true };
  }

  // ─── Venue Contact ───────────────────────────────────────────────────────────

  @Get(':id/contact')
  async getVenueContact(@Param('id', ParseUUIDPipe) id: string) {
    return this.venuesService.getVenueContact(id);
  }

  @Post(':id/contact')
  async upsertVenueContact(
    @Param('id', ParseUUIDPipe) id: string,
    @UserId() userId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.venuesService.upsertVenueContact(id, userId, body);
  }

  @Delete(':id/contact')
  @HttpCode(HttpStatus.OK)
  async deleteVenueContact(
    @Param('id', ParseUUIDPipe) id: string,
    @UserId() userId: string,
  ) {
    await this.venuesService.deleteVenueContact(id, userId);
    return { success: true };
  }

  @Post(':id/contact/import-from-instagram')
  async importContactFromInstagram(
    @Param('id', ParseUUIDPipe) id: string,
    @UserId() userId: string,
    @Body('instagram_handle') instagramHandle: string,
  ) {
    return this.venuesService.importContactFromInstagram(
      id,
      userId,
      instagramHandle,
    );
  }

  // ─── Instagram Picture Refresh ───────────────────────────────────────────────

  // Refreshes every venue through paid scrapes — admin-only. Hosts refresh
  // their own venue with the :id route below.
  @Post('refresh-instagram-picture')
  @UseGuards(AdminGuard)
  async refreshAllGoOutInstagramPictures() {
    return this.venuesService.refreshAllGoOutInstagramPictures();
  }

  @Post(':id/refresh-instagram-picture')
  async refreshInstagramPicture(
    @Param('id', ParseUUIDPipe) id: string,
    @UserId() userId: string,
  ) {
    return this.venuesService.refreshInstagramPicture(id, userId);
  }
}
