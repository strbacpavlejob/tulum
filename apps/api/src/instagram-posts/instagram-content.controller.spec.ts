import { describe, expect, it, jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InstagramContentController } from './instagram-content.controller';
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
  LedgerPost,
} from './instagram-content-ledger.service';
import {
  InstagramContentRecoveryService,
  LedgerConfirmationError,
} from './instagram-content-recovery.service';

const ID = 'f5f8b2e0-bfcf-4a77-90b7-e7631f38a101';

function setup() {
  const ledger = {
    list: jest.fn<(status?: string, limit?: number) => Promise<LedgerPost[]>>(
      () => Promise.resolve([]),
    ),
  };
  const recovery = {
    confirmMedia: jest.fn<(id: string, mediaId: string) => Promise<LedgerPost>>(
      () => Promise.resolve({} as LedgerPost),
    ),
    markNotPublished: jest.fn<(id: string) => Promise<LedgerPost>>(() =>
      Promise.resolve({} as LedgerPost),
    ),
  };
  const controller = new InstagramContentController(
    ledger as unknown as InstagramContentLedgerService,
    recovery as unknown as InstagramContentRecoveryService,
  );
  return { controller, ledger, recovery };
}

describe('InstagramContentController', () => {
  it('lists the ledger by status, 50 rows unless asked for 1 to 200', async () => {
    const { controller, ledger } = setup();

    await controller.list();
    await controller.list('unknown', '200');

    expect(ledger.list.mock.calls).toEqual([
      [undefined, 50],
      ['unknown', 200],
    ]);
    await expect(controller.list('gone')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.list(undefined, '0')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('takes only a numeric media ID to confirm', async () => {
    const { controller, recovery } = setup();

    expect(() => controller.confirmMedia(ID, 'abc')).toThrow(
      BadRequestException,
    );
    expect(() => controller.confirmMedia(ID)).toThrow(BadRequestException);
    await controller.confirmMedia(ID, '18121314686157336');
    expect(recovery.confirmMedia).toHaveBeenCalledWith(ID, '18121314686157336');
  });

  it("answers the ledger's refusals with their HTTP statuses", async () => {
    const { controller, recovery, ledger } = setup();
    const refusal = (reason: 'not-found' | 'conflict' | 'invalid') =>
      Promise.reject(new LedgerConfirmationError('no', reason));

    recovery.markNotPublished.mockImplementationOnce(() =>
      refusal('not-found'),
    );
    await expect(controller.markNotPublished(ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    recovery.markNotPublished.mockImplementationOnce(() => refusal('conflict'));
    await expect(controller.markNotPublished(ID)).rejects.toBeInstanceOf(
      ConflictException,
    );
    recovery.confirmMedia.mockImplementationOnce(() => refusal('invalid'));
    await expect(
      controller.confirmMedia(ID, '18121314686157336'),
    ).rejects.toBeInstanceOf(BadRequestException);
    ledger.list.mockImplementationOnce(() =>
      Promise.reject(new ContentLedgerMissingError()),
    );
    await expect(controller.list()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
