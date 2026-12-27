import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AttributionService } from './attribution.service';
import { ConsentsController } from './consents.controller';
import { ConsentsService } from './consents.service';
import { StickerScansController } from './sticker-scans.controller';
import { StickerScansService } from './sticker-scans.service';

/**
 * Consent to contact guests later, where each guest came from, and how often
 * each sticker is scanned.
 */
@Module({
  imports: [SupabaseModule],
  controllers: [ConsentsController, StickerScansController],
  providers: [ConsentsService, AttributionService, StickerScansService],
  exports: [ConsentsService, AttributionService],
})
export class RetentionModule {}
