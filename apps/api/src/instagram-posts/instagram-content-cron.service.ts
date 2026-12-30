import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InstagramContentRecoveryService } from './instagram-content-recovery.service';
import { POST_TIME_ZONE } from './instagram-post-rules';

@Injectable()
export class InstagramContentCronService {
  private readonly logger = new Logger(InstagramContentCronService.name);

  constructor(private readonly recovery: InstagramContentRecoveryService) {}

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
}
