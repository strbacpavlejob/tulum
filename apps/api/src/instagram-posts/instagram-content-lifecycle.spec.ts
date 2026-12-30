import { afterEach, describe, expect, it } from '@jest/globals';
import {
  dailyExpiry,
  DEFAULT_SEASONAL_GRACE_HOURS,
  DEFAULT_WEEKLY_EXPIRY_TIME,
  hasLifecycleExpiry,
  isRemovable,
  newYearContent,
  reelContent,
  seasonalExpiry,
  seasonalGraceHours,
  storyContent,
  venueFeatureContent,
  weeklyExpiry,
  weeklyExpiryTime,
  weeklyPostContent,
  weekStart,
} from './instagram-content-lifecycle';
import { newYearCampaign } from './instagram-new-year-rules';

const ENV_KEYS = [
  'INSTAGRAM_WEEKLY_EXPIRES_AT',
  'INSTAGRAM_SEASONAL_GRACE_HOURS',
] as const;

describe('content lifecycle', () => {
  afterEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
  });

  describe('weekStart', () => {
    it('is the Monday of a Belgrade date', () => {
      expect(weekStart('2026-12-28')).toBe('2026-12-28');
      expect(weekStart('2026-12-30')).toBe('2026-12-28');
      expect(weekStart('2027-01-03')).toBe('2026-12-28');
      expect(weekStart('2027-01-04')).toBe('2027-01-04');
    });
  });

  describe('weeklyExpiry', () => {
    it('is the Monday after the week, at 06:00 in Belgrade', () => {
      // Monday to Sunday all expire on 4 January, 06:00 CET.
      for (const date of ['2026-12-28', '2026-12-31', '2027-01-03']) {
        expect(weeklyExpiry(date).toISOString()).toBe(
          '2027-01-04T05:00:00.000Z',
        );
      }
      expect(weeklyExpiry('2027-01-04').toISOString()).toBe(
        '2027-01-11T05:00:00.000Z',
      );
    });

    it('keeps Belgrade time when the clocks change on the week’s Sunday', () => {
      // Summer time starts on Sunday 28 March 2027: 06:00 CEST.
      expect(weeklyExpiry('2027-03-22').toISOString()).toBe(
        '2027-03-29T04:00:00.000Z',
      );
      expect(weeklyExpiry('2027-03-28').toISOString()).toBe(
        '2027-03-29T04:00:00.000Z',
      );
      // It ends on Sunday 31 October 2027: 06:00 CET.
      expect(weeklyExpiry('2027-10-25').toISOString()).toBe(
        '2027-11-01T05:00:00.000Z',
      );
      expect(weeklyExpiry('2027-10-31').toISOString()).toBe(
        '2027-11-01T05:00:00.000Z',
      );
    });

    it('takes another time of day', () => {
      expect(weeklyExpiry('2026-12-30', '09:30').toISOString()).toBe(
        '2027-01-04T08:30:00.000Z',
      );
    });
  });

  describe('weeklyExpiryTime', () => {
    it('reads HH:MM and falls back to 06:00', () => {
      expect(weeklyExpiryTime(undefined)).toBe(DEFAULT_WEEKLY_EXPIRY_TIME);
      expect(weeklyExpiryTime('07:30')).toBe('07:30');
      expect(weeklyExpiryTime(' 7:05 ')).toBe('07:05');
      for (const bad of ['', 'noon', '24:00', '06:60', '6']) {
        expect(weeklyExpiryTime(bad)).toBe(DEFAULT_WEEKLY_EXPIRY_TIME);
      }
    });
  });

  describe('dailyExpiry', () => {
    it('is the next morning at 06:00, or when the last event ends, by 12:00', () => {
      const ends = (iso: string) =>
        dailyExpiry('2026-12-30', new Date(iso)).toISOString();
      // Over at 03:00: 06:00 CET.
      expect(ends('2026-12-31T02:00:00Z')).toBe('2026-12-31T05:00:00.000Z');
      // Over at 08:30: then.
      expect(ends('2026-12-31T07:30:00Z')).toBe('2026-12-31T07:30:00.000Z');
      // Over in the afternoon: 12:00.
      expect(ends('2026-12-31T13:00:00Z')).toBe('2026-12-31T11:00:00.000Z');
    });

    it('is 12:00 without the events’ end, so that it never goes early', () => {
      expect(dailyExpiry('2026-12-30', null).toISOString()).toBe(
        '2026-12-31T11:00:00.000Z',
      );
      expect(dailyExpiry('2026-12-30', new Date('nope')).toISOString()).toBe(
        '2026-12-31T11:00:00.000Z',
      );
    });

    it('keeps Belgrade time on the night the clocks go forward', () => {
      expect(dailyExpiry('2027-03-27', null).toISOString()).toBe(
        '2027-03-28T10:00:00.000Z',
      );
      expect(
        dailyExpiry(
          '2027-03-27',
          new Date('2027-03-28T01:30:00Z'),
        ).toISOString(),
      ).toBe('2027-03-28T04:00:00.000Z');
    });
  });

  describe('seasonalExpiry', () => {
    it('is the campaign’s end plus the grace period', () => {
      const campaign = newYearCampaign(new Date('2026-12-30T12:00:00Z'));
      expect(seasonalExpiry(campaign.until).toISOString()).toBe(
        '2027-01-02T05:00:00.000Z',
      );
      expect(seasonalExpiry(campaign.until, 0).toISOString()).toBe(
        '2027-01-01T23:00:00.000Z',
      );
    });

    it('reads the grace period, 0 to 72 hours', () => {
      expect(seasonalGraceHours(undefined)).toBe(DEFAULT_SEASONAL_GRACE_HOURS);
      expect(seasonalGraceHours('0')).toBe(0);
      expect(seasonalGraceHours('72')).toBe(72);
      for (const bad of ['', '73', '-1', '2.5', 'soon']) {
        expect(seasonalGraceHours(bad)).toBe(DEFAULT_SEASONAL_GRACE_HOURS);
      }
    });
  });

  describe('which content expires', () => {
    it('takes down weekly, seasonal and daily content only', () => {
      expect(isRemovable('weekly')).toBe(true);
      expect(isRemovable('seasonal')).toBe(true);
      expect(isRemovable('daily')).toBe(true);
      expect(isRemovable('evergreen')).toBe(false);
      expect(isRemovable('ephemeral')).toBe(false);
    });

    it('checks each lifecycle has the expiry it asks for', () => {
      const at = new Date('2027-01-04T05:00:00Z');
      expect(
        hasLifecycleExpiry({
          lifecycle: 'weekly',
          expiresAt: at,
          campaignId: null,
        }),
      ).toBe(true);
      expect(
        hasLifecycleExpiry({
          lifecycle: 'weekly',
          expiresAt: null,
          campaignId: null,
        }),
      ).toBe(false);
      expect(
        hasLifecycleExpiry({
          lifecycle: 'evergreen',
          expiresAt: at,
          campaignId: null,
        }),
      ).toBe(false);
      expect(
        hasLifecycleExpiry({
          lifecycle: 'ephemeral',
          expiresAt: null,
          campaignId: null,
        }),
      ).toBe(true);
      expect(
        hasLifecycleExpiry({
          lifecycle: 'seasonal',
          expiresAt: at,
          campaignId: null,
        }),
      ).toBe(false);
    });
  });

  describe('each job’s content', () => {
    it('makes a weekly post weekly, until the Monday after its week', () => {
      expect(weeklyPostContent('bars', '2026-12-31')).toEqual({
        contentType: 'weekly_post',
        kind: 'bars',
        campaignId: null,
        mediaFormat: 'carousel',
        lifecycle: 'weekly',
        expiresAt: new Date('2027-01-04T05:00:00Z'),
        contentDate: '2026-12-31',
      });
      process.env.INSTAGRAM_WEEKLY_EXPIRES_AT = '07:00';
      expect(weeklyPostContent('week', '2026-12-28').expiresAt).toEqual(
        new Date('2027-01-04T06:00:00Z'),
      );
    });

    it('makes the New Year carousels seasonal and its stories ephemeral', () => {
      const campaign = newYearCampaign(new Date('2026-12-30T12:00:00Z'));
      expect(newYearContent('carousel', campaign, '2026-12-30')).toEqual({
        contentType: 'campaign_post',
        kind: 'new-year',
        campaignId: 'new-year-2026',
        mediaFormat: 'carousel',
        lifecycle: 'seasonal',
        expiresAt: new Date('2027-01-02T05:00:00Z'),
        contentDate: '2026-12-30',
      });
      process.env.INSTAGRAM_SEASONAL_GRACE_HOURS = '24';
      expect(
        newYearContent('carousel', campaign, '2026-12-31').expiresAt,
      ).toEqual(new Date('2027-01-02T23:00:00Z'));
      expect(newYearContent('story', campaign, '2026-12-31')).toMatchObject({
        contentType: 'campaign_story',
        campaignId: 'new-year-2026',
        mediaFormat: 'story',
        lifecycle: 'ephemeral',
        expiresAt: null,
      });
    });

    it('makes a venue feature evergreen: it never expires', () => {
      expect(venueFeatureContent('2027-01-05')).toEqual({
        contentType: 'venue_feature',
        kind: null,
        campaignId: null,
        mediaFormat: 'image',
        lifecycle: 'evergreen',
        expiresAt: null,
        contentDate: '2027-01-05',
      });
    });

    it('makes a story ephemeral', () => {
      expect(storyContent('2026-12-30')).toMatchObject({
        contentType: 'story',
        lifecycle: 'ephemeral',
        expiresAt: null,
      });
    });

    it('makes the night’s reel daily and the others weekly', () => {
      expect(reelContent('tonight', '2026-12-30')).toMatchObject({
        contentType: 'reel',
        kind: 'tonight',
        mediaFormat: 'reel',
        lifecycle: 'daily',
        expiresAt: new Date('2026-12-31T11:00:00Z'),
      });
      expect(
        reelContent('tonight', '2026-12-30', new Date('2026-12-31T03:00:00Z'))
          .expiresAt,
      ).toEqual(new Date('2026-12-31T05:00:00Z'));
      for (const theme of ['week', 'culture', 'food', 'bars', 'clubs']) {
        expect(reelContent(theme, '2026-12-30')).toMatchObject({
          lifecycle: 'weekly',
          expiresAt: new Date('2027-01-04T05:00:00Z'),
        });
      }
    });

    it('gives every job’s content the expiry its lifecycle asks for', () => {
      const campaign = newYearCampaign(new Date('2026-12-30T12:00:00Z'));
      for (const content of [
        weeklyPostContent('week', '2026-12-28'),
        newYearContent('carousel', campaign, '2026-12-30'),
        newYearContent('story', campaign, '2026-12-30'),
        storyContent('2026-12-30'),
        venueFeatureContent('2026-12-30'),
        reelContent('tonight', '2026-12-30'),
        reelContent('week', '2026-12-28'),
      ]) {
        expect(hasLifecycleExpiry(content)).toBe(true);
      }
    });
  });
});
