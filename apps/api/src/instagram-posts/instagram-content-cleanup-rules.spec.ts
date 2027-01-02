import { describe, expect, it } from '@jest/globals';
import {
  cleanupSettings,
  deletionFailure,
  retryMinutes,
} from './instagram-content-cleanup-rules';
import { InstagramApiError } from './instagram-graph.service';

describe('cleanup rules', () => {
  it('is off and manual unless set otherwise', () => {
    expect(cleanupSettings({})).toEqual({
      enabled: false,
      method: 'manual',
      intervalMinutes: 60,
      maxPerRun: 3,
      maxAttempts: 5,
      warnings: [],
    });
    expect(
      cleanupSettings({
        INSTAGRAM_CLEANUP_ENABLED: 'on',
        INSTAGRAM_CLEANUP_METHOD: 'API',
        INSTAGRAM_CLEANUP_INTERVAL_MINUTES: '30',
        INSTAGRAM_CLEANUP_MAX_PER_RUN: '1',
        INSTAGRAM_CLEANUP_MAX_ATTEMPTS: '2',
      }),
    ).toMatchObject({
      enabled: true,
      method: 'api',
      intervalMinutes: 30,
      maxPerRun: 1,
      maxAttempts: 2,
    });
  });

  it('keeps the safe default for a value it can’t read, and says so', () => {
    const settings = cleanupSettings({
      INSTAGRAM_CLEANUP_ENABLED: 'maybe',
      INSTAGRAM_CLEANUP_METHOD: 'delete',
      INSTAGRAM_CLEANUP_MAX_PER_RUN: '50',
    });

    expect(settings).toMatchObject({
      enabled: false,
      method: 'manual',
      maxPerRun: 3,
    });
    expect(settings.warnings).toHaveLength(3);
  });

  it('waits 30 minutes after a failed deletion, then twice as long, at most a day', () => {
    expect([1, 2, 3, 4, 7, 10].map(retryMinutes)).toEqual([
      30, 60, 120, 240, 1440, 1440,
    ]);
  });

  it('tells what an error means for the post and the run', () => {
    const error = (code: number, subcode?: number, refused = true) =>
      new InstagramApiError('x', refused, code, subcode);

    expect(deletionFailure(error(190)).action).toBe('stop');
    expect(deletionFailure(error(10)).action).toBe('stop');
    expect(deletionFailure(error(400, 2207005)).action).toBe('stop');
    expect(deletionFailure(error(4)).action).toBe('retry');
    expect(deletionFailure(error(613)).action).toBe('retry');
    expect(deletionFailure(error(-1, 2207073)).action).toBe('manual');
    // Gone, or not readable: never counted as removed.
    expect(deletionFailure(error(100, 33))).toEqual({
      action: 'manual',
      why: expect.stringContaining('may be gone already'),
    });
    expect(deletionFailure(error(1, undefined, false)).action).toBe('retry');
    expect(deletionFailure(error(1)).action).toBe('manual');
    expect(deletionFailure(new Error('socket hang up')).action).toBe('retry');
  });
});
