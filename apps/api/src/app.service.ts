import { Injectable } from '@nestjs/common';
import { capacityDisabled } from './common/capacity';

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  /**
   * GET /config: the settings the app reads when it starts, so they change
   * without a new app build. capacity_disabled is the Disable Capacity flag
   * (common/capacity.ts).
   */
  getConfig() {
    return { capacity_disabled: capacityDisabled() };
  }
}
