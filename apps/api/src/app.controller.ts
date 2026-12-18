import { Controller, Get } from '@nestjs/common';
import { ApiSecurity } from '@nestjs/swagger';
import { Public } from './common/decorators/public.decorator';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /** Public — the app reads it at launch, before sign-in too. */
  @Get('config')
  @Public()
  @ApiSecurity({})
  getConfig() {
    return this.appService.getConfig();
  }
}
