import { describe, expect, it } from '@jest/globals';
import {
  dailyLimit,
  DEFAULT_DAILY_LIMIT,
  publishingAllowance,
} from './instagram-publishing-budget';

describe('dailyLimit', () => {
  it('allows 10 publications in 24 hours unless INSTAGRAM_DAILY_LIMIT says otherwise', () => {
    expect(dailyLimit(undefined)).toBe(10);
    expect(DEFAULT_DAILY_LIMIT).toBe(10);
    expect(dailyLimit(' 14 ')).toBe(14);
  });

  it.each(['0', '101', '7.5', 'many', ''])(
    'falls back to 10 for %p',
    (value) => {
      expect(dailyLimit(value)).toBe(10);
    },
  );
});

describe('publishingAllowance', () => {
  it("keeps below Tulum's limit, or the account's when that is lower", () => {
    const quota = { used: 6, total: 100 };
    expect(publishingAllowance(quota, 'feed', 1)).toBe(1);
    // A daily story run leaves two for the day's carousel and reel.
    expect(publishingAllowance(quota, 'daily-story', 3)).toBe(2);
    // A campaign story run leaves one for the carousel.
    expect(publishingAllowance(quota, 'campaign-story', 3)).toBe(3);
    expect(publishingAllowance({ used: 10, total: 100 }, 'feed', 1)).toBe(0);
    expect(publishingAllowance({ used: 10, total: 100 }, 'feed', 1, 20)).toBe(
      1,
    );
    expect(publishingAllowance({ used: 4, total: 5 }, 'feed', 1, 20)).toBe(1);
    expect(publishingAllowance({ used: 5, total: 5 }, 'feed', 1, 20)).toBe(0);
  });

  it('lets an evergreen post wait while the day leaves less than five', () => {
    const quota = { used: 6, total: 100 };
    expect(publishingAllowance(quota, 'evergreen', 1, 10)).toBe(0);
    expect(
      publishingAllowance({ used: 5, total: 100 }, 'evergreen', 1, 10),
    ).toBe(1);
    expect(publishingAllowance(quota, 'feed', 1, 10)).toBe(1);
  });

  it("lets everything through when the quota couldn't be read", () => {
    expect(publishingAllowance(null, 'daily-story', 2)).toBe(2);
  });
});
