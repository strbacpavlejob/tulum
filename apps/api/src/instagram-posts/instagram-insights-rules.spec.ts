import { describe, expect, it } from '@jest/globals';
import {
  BASIC_METRICS,
  dueCapture,
  FEED_METRICS,
  InsightsCapture,
  insightsEnabled,
  insightsProduct,
  isPermissionError,
  isTooFewViewers,
  isUnsupportedMetric,
  metricsFor,
  parseInsights,
  REEL_METRICS,
} from './instagram-insights-rules';

// Monday 4 January 2027, 05:20 Belgrade: the daily run.
const NOW = new Date('2027-01-04T04:20:00Z');
const HOUR = 60 * 60 * 1000;

const ago = (hours: number) =>
  new Date(NOW.getTime() - hours * HOUR).toISOString();
const have = (...captures: InsightsCapture[]) => new Set(captures);

describe('instagram insights rules', () => {
  describe('dueCapture', () => {
    it('reads a post first 50 hours after it went up', () => {
      expect(dueCapture(ago(49), have(), NOW)).toBeNull();
      expect(dueCapture(ago(50), have(), NOW)).toBe('day2');
      expect(dueCapture(ago(6 * 24), have(), NOW)).toBe('day2');
    });

    it('reads it again a week after', () => {
      expect(dueCapture(ago(6 * 24), have('day2'), NOW)).toBeNull();
      expect(dueCapture(ago(7 * 24), have('day2'), NOW)).toBe('day7');
      expect(dueCapture(ago(7 * 24), have('day2', 'day7'), NOW)).toBeNull();
    });

    it('reads a post first seen after a week only once', () => {
      expect(dueCapture(ago(30 * 24), have(), NOW)).toBe('day7');
      expect(dueCapture(ago(30 * 24), have('day7'), NOW)).toBeNull();
    });

    it('skips a post without a time it can read', () => {
      expect(dueCapture('not a date', have(), NOW)).toBeNull();
    });
  });

  it('reads feed posts and reels, not stories or ads', () => {
    expect(insightsProduct({ mediaProductType: 'FEED' })).toBe('FEED');
    expect(insightsProduct({ mediaProductType: 'REELS' })).toBe('REELS');
    expect(insightsProduct({ mediaProductType: 'STORY' })).toBeNull();
    expect(insightsProduct({ mediaProductType: 'AD' })).toBeNull();
    expect(insightsProduct({ mediaProductType: null })).toBeNull();
  });

  it('asks a feed post for follows and a reel for its watch time', () => {
    expect(metricsFor('FEED')).toBe(FEED_METRICS);
    expect(metricsFor('REELS')).toBe(REEL_METRICS);
    expect(FEED_METRICS).toEqual(
      expect.arrayContaining(['reach', 'shares', 'saved', 'follows']),
    );
    expect(REEL_METRICS).toEqual(
      expect.arrayContaining(['reach', 'shares', 'ig_reels_avg_watch_time']),
    );
    expect(REEL_METRICS).not.toContain('follows');
    for (const metric of BASIC_METRICS) {
      expect(FEED_METRICS).toContain(metric);
      expect(REEL_METRICS).toContain(metric);
    }
  });

  describe('parseInsights', () => {
    it('reads each metric’s number', () => {
      expect(
        parseInsights({
          data: [
            { name: 'reach', period: 'lifetime', values: [{ value: 61 }] },
            { name: 'shares', period: 'lifetime', values: [{ value: 2 }] },
            { name: 'total_interactions', total_value: { value: 5 } },
          ],
        }),
      ).toEqual({ reach: 61, shares: 2, total_interactions: 5 });
    });

    it('leaves out a metric without a number', () => {
      expect(
        parseInsights({
          data: [
            { name: 'reach', values: [] },
            { name: 'saved', values: [{ value: '3' }] },
            { name: 'views', values: [{ value: Number.NaN }] },
            { values: [{ value: 4 }] },
            { name: 'likes', values: [{ value: 0 }] },
          ],
        }),
      ).toEqual({ likes: 0 });
    });

    it('reads nothing from an answer without data', () => {
      expect(parseInsights({})).toEqual({});
      expect(parseInsights(null)).toEqual({});
      expect(parseInsights({ data: 'x' })).toEqual({});
    });
  });

  describe('Instagram’s errors', () => {
    it('tells a missing permission', () => {
      expect(
        isPermissionError({
          code: 10,
          message: '(#10) Application does not have permission for this action',
        }),
      ).toBe(true);
      expect(
        isPermissionError({
          code: 200,
          message: 'Requires instagram_manage_insights permission',
        }),
      ).toBe(true);
      expect(
        isPermissionError({
          code: 10,
          message: '(#10) Not enough viewers for the media to show insights',
        }),
      ).toBe(false);
      expect(isPermissionError({ code: 100, message: 'permission' })).toBe(
        false,
      );
    });

    it('tells a post with too few viewers', () => {
      expect(
        isTooFewViewers({
          code: 10,
          message: '(#10) Not enough viewers for the media to show insights',
        }),
      ).toBe(true);
      expect(
        isTooFewViewers({
          code: 10,
          message: 'Application does not have permission',
        }),
      ).toBe(false);
    });

    it('tells a metric the post doesn’t support', () => {
      expect(
        isUnsupportedMetric({
          code: 100,
          message:
            '(#100) The Media Insights API does not support the reels_skip_rate metric for this media product type.',
        }),
      ).toBe(true);
      expect(
        isUnsupportedMetric({ code: 100, message: 'Unsupported get request.' }),
      ).toBe(false);
    });
  });

  it('runs unless INSTAGRAM_INSIGHTS is off', () => {
    expect(insightsEnabled(undefined)).toBe(true);
    expect(insightsEnabled('')).toBe(true);
    expect(insightsEnabled('on')).toBe(true);
    for (const off of ['off', 'OFF', 'false', '0', 'no', ' off ']) {
      expect(insightsEnabled(off)).toBe(false);
    }
  });
});
