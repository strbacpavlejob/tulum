import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_MAX_PUBLISH_DELAY_MINUTES,
  maxPublishDelayMinutes,
  NO_DELAY,
  publishDelay,
} from './instagram-publish-delay';

const KEYS = Array.from(
  { length: 400 },
  (_, i) => `2026-12-${String((i % 28) + 1).padStart(2, '0')}T${i}`,
);

describe('maxPublishDelayMinutes', () => {
  it('waits up to 20 minutes unless INSTAGRAM_PUBLISH_DELAY_MINUTES says otherwise', () => {
    expect(maxPublishDelayMinutes(undefined)).toBe(20);
    expect(DEFAULT_MAX_PUBLISH_DELAY_MINUTES).toBe(20);
    expect(maxPublishDelayMinutes('0')).toBe(0);
    expect(maxPublishDelayMinutes(' 30 ')).toBe(30);
  });

  it.each(['31', '-1', '2.5', 'soon', ''])(
    'falls back to 20 for %p',
    (value) => {
      expect(maxPublishDelayMinutes(value)).toBe(20);
    },
  );
});

describe('publishDelay', () => {
  it('gives every run the same delay for a slot, from 0 to the longest', () => {
    const delay = publishDelay('stories', {});
    const delays = KEYS.map(delay);
    expect(KEYS.map(publishDelay('stories', {}))).toEqual(delays);
    expect(Math.min(...delays)).toBe(0);
    expect(Math.max(...delays)).toBe(20);
    expect(delays.every(Number.isInteger)).toBe(true);
  });

  it('spreads the delays, and gives two jobs at the same time different ones', () => {
    const stories = KEYS.map(publishDelay('stories', {}));
    const campaign = KEYS.map(publishDelay('new-year', {}));
    expect(new Set(stories).size).toBe(21);
    const same = stories.filter((minutes, i) => minutes === campaign[i]);
    expect(same.length).toBeLessThan(KEYS.length / 5);
  });

  it('keeps within INSTAGRAM_PUBLISH_DELAY_MINUTES, and waits for nothing with 0', () => {
    const short = publishDelay('reel', {
      INSTAGRAM_PUBLISH_DELAY_MINUTES: '5',
    });
    expect(Math.max(...KEYS.map(short))).toBe(5);
    const none = publishDelay('reel', { INSTAGRAM_PUBLISH_DELAY_MINUTES: '0' });
    expect(KEYS.every((key) => none(key) === 0)).toBe(true);
    expect(NO_DELAY('2026-12-15T17:00')).toBe(0);
  });
});
