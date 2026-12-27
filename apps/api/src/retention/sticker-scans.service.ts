import { Injectable, Logger } from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';
import { StickerScanDto } from './dto/sticker-scan.dto';

const SCANS_TABLE = 'sticker_scans';
/** Postgres's foreign key violation: the caller has no users row (yet). */
const FOREIGN_KEY_VIOLATION = '23503';

/**
 * Every time a sticker's or poster's QR code opens the web app, signed in or
 * not, so the stickers can be compared by how often they are scanned. The
 * guests' first_source only counts the scans that end in a sign-up.
 *
 * Recording is best effort: a failure is logged and the scan is lost. Until
 * the migration that adds the table is applied, nothing is recorded.
 */
@Injectable()
export class StickerScansService {
  private readonly logger = new Logger(StickerScansService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async record(scan: StickerScanDto, userId?: string): Promise<void> {
    const row = {
      source: scan.src,
      path: scan.path ?? null,
      user_id: userId ?? null,
      visitor_id: scan.visitor_id ?? null,
      platform: scan.platform ?? null,
    };
    try {
      let { error } = await this.insert(row);
      // A guest whose account the webhook hasn't created yet still counts.
      if (error?.code === FOREIGN_KEY_VIOLATION && row.user_id) {
        ({ error } = await this.insert({ ...row, user_id: null }));
      }
      if (error) {
        this.logger.warn(
          isMissingTableOrColumn(error)
            ? `Scan not recorded; apply the sticker scans migration (${error.message ?? error.code})`
            : `Scan not recorded: ${error.message ?? error.code}`,
        );
      }
    } catch (err) {
      this.logger.warn(`Scan not recorded: ${(err as Error).message}`);
    }
  }

  private async insert(row: Record<string, unknown>) {
    return this.supabaseService.getClient().from(SCANS_TABLE).insert(row);
  }
}
