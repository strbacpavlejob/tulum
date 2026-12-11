import { Injectable, Logger } from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';

const GUESTS_TABLE = 'guests';
/**
 * A source's tag: a QR poster's p07 from /e/{id}?src=p07, or a sticker's
 * s-etf from /?src=s-etf.
 */
const SOURCE_TAG = /^[A-Za-z0-9_-]{1,32}$/;
/** Where the app runs, e.g. web-ios or web-android-instagram. */
const PLATFORM_TAG = /^[a-z0-9-]{1,64}$/;

/**
 * Where each guest came from: the platform they signed up on, the first event
 * they joined, and their first source: the sticker or link they signed up
 * from, or else the QR poster of their first event. Kept to measure
 * Maskenbal and the sticker campaign, and to plan the native launch. Each
 * value is written once, the first time, and never overwritten.
 *
 * Recording is best effort: a failure is logged and never fails the request
 * it rides on. Until the migration that adds the columns is applied, nothing
 * is recorded.
 */
@Injectable()
export class AttributionService {
  private readonly logger = new Logger(AttributionService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  async recordSignupPlatform(userId: string, platform: unknown): Promise<void> {
    if (typeof platform !== 'string' || !PLATFORM_TAG.test(platform)) return;
    await this.setOnce(userId, 'signup_platform', {
      signup_platform: platform,
    });
  }

  /** At onboarding; source is the sticker or link the guest came from. */
  async recordFirstSource(userId: string, source: unknown): Promise<void> {
    if (typeof source !== 'string' || !SOURCE_TAG.test(source)) return;
    await this.setOnce(userId, 'first_source', { first_source: source });
  }

  /**
   * On a guest's first join; source is the QR poster's tag, if any. It
   * becomes the first source only when onboarding recorded none.
   */
  async recordFirstEvent(
    userId: string,
    eventId: string,
    source: unknown,
  ): Promise<void> {
    const first = await this.setOnce(userId, 'first_event_id', {
      first_event_id: eventId,
    });
    if (first) await this.recordFirstSource(userId, source);
  }

  /**
   * Writes values on the guest's row while column is still empty. True when
   * it wrote them.
   */
  private async setOnce(
    userId: string,
    column: string,
    values: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      const { data, error } = await this.db
        .from(GUESTS_TABLE)
        .update(values)
        .eq('user_id', userId)
        .is(column, null)
        .select('user_id');
      if (error) {
        this.logger.warn(
          isMissingTableOrColumn(error)
            ? `Attribution not recorded; apply the attribution migration (${error.message ?? error.code})`
            : `Attribution not recorded: ${error.message ?? error.code}`,
        );
        return false;
      }
      return Array.isArray(data) && data.length > 0;
    } catch (err) {
      this.logger.warn(`Attribution not recorded: ${(err as Error).message}`);
      return false;
    }
  }
}
