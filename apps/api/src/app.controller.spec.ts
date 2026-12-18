import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('config', () => {
    const flag = process.env.CAPACITY_DISABLED;

    afterEach(() => {
      if (flag === undefined) delete process.env.CAPACITY_DISABLED;
      else process.env.CAPACITY_DISABLED = flag;
    });

    it('has capacity off until CAPACITY_DISABLED=false is set', () => {
      delete process.env.CAPACITY_DISABLED;
      expect(appController.getConfig()).toEqual({ capacity_disabled: true });

      process.env.CAPACITY_DISABLED = 'false';
      expect(appController.getConfig()).toEqual({ capacity_disabled: false });
    });
  });
});
