import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InstagramContentCleanupService } from './instagram-content-cleanup.service';
import { InstagramContentRecoveryService } from './instagram-content-recovery.service';
import { instagramEnabled, POST_TIME_ZONE } from './instagram-post-rules';

@Injectable()
export class InstagramContentCronService {
  private readonly logger = new Logger(InstagramContentCronService.name);

  constructor(
    private readonly recovery: InstagramContentRecoveryService,
    private readonly cleanup: InstagramContentCleanupService,
  ) {}

  // Hourly, away from the posts' 18:05 runs: settles the ledger's
  // publications that ended without a clear answer. It reads Instagram and
  // writes the ledger only; with nothing open it is one database read.
  @Cron('40 * * * *', {
    name: 'instagram-content-recovery',
    timeZone: POST_TIME_ZONE,
  })
  async recover(): Promise<void> {
    try {
      await this.recovery.recover();
    } catch (error) {
      this.logger.error(
        'Recovering the ledger’s unclear publications failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // Every five minutes; a run happens once each
  // INSTAGRAM_CLEANUP_INTERVAL_MINUTES (60), and only while
  // INSTAGRAM_CLEANUP_ENABLED is on and INSTAGRAM_ENABLED isn't off.
  @Cron('*/5 * * * *', {
    name: 'instagram-content-cleanup',
    timeZone: POST_TIME_ZONE,
  })
  async removeExpired(): Promise<void> {
    if (!instagramEnabled(process.env.INSTAGRAM_ENABLED)) return;
    try {
      await this.cleanup.runIfDue();
    } catch (error) {
      this.logger.error(
        'Taking expired Instagram posts down failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
