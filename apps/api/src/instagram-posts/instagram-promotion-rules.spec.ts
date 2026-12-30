import { describe, expect, it } from '@jest/globals';
import {
  belowVenueLimit,
  countsTowardVenueLimit,
  postChannel,
  promotedIn,
  venuePromotionCounts,
  venueWeeklyLimit,
  weekStart,
  weekWindow,
  WeekPromotion,
} from './instagram-promotion-rules';

describe('promotion rules', () => {
  it("calls Monday's post the overview, and the groups' posts feed", () => {
    expect(postChannel('week')).toBe('overview');
    expect(postChannel('culture')).toBe('feed');
  });

  it("knows a moment's week, Monday to Monday in Belgrade, over the clock change", () => {
    // Sunday 3 January 2027, 23:30 in Belgrade; then Monday 00:30.
    expect(weekStart(new Date('2027-01-03T22:30:00Z'))).toBe('2026-12-28');
    expect(weekStart(new Date('2027-01-03T23:30:00Z'))).toBe('2027-01-04');
    // The week of 29 March 2027 starts in winter time and ends in summer time.
    expect(weekWindow(new Date('2027-03-31T12:00:00Z'))).toEqual({
      from: new Date('2027-03-28T22:00:00Z'),
      until: new Date('2027-04-04T22:00:00Z'),
    });
    expect(weekWindow(new Date('2027-03-24T12:00:00Z'))).toEqual({
      from: new Date('2027-03-21T23:00:00Z'),
      until: new Date('2027-03-28T22:00:00Z'),
    });
  });

  it('keeps an event out of the channels it was promoted in, and a row from before the channels out of every one', () => {
    const promoted = [
      { eventId: 'a', title: 'A', channel: 'story' as const },
      { eventId: 'b', title: 'B', channel: 'overview' as const },
      { eventId: 'c', title: 'C', channel: null },
    ];
    expect(promotedIn(promoted, 'story').map((p) => p.eventId)).toEqual([
      'a',
      'c',
    ]);
    expect(promotedIn(promoted, 'feed').map((p) => p.eventId)).toEqual(['c']);
  });

  it('reads INSTAGRAM_VENUE_WEEKLY_LIMIT: 1 to 20, else 3', () => {
    expect(venueWeeklyLimit(undefined)).toBe(3);
    expect(venueWeeklyLimit('5')).toBe(5);
    for (const value of ['0', '21', '2.5', 'off', '']) {
      expect(venueWeeklyLimit(value)).toBe(3);
    }
  });

  it('counts stories, group posts and reels, but not the overview or the New Year campaign', () => {
    const row = (channel: WeekPromotion['channel'], runKey: string) => ({
      venueId: 'v1',
      channel,
      runKey,
    });
    expect(
      countsTowardVenueLimit(row('story', 'story:2026-12-28T17:00:a')),
    ).toBe(true);
    expect(
      countsTowardVenueLimit(row('feed', 'feed:2026-12-29:culture:a')),
    ).toBe(true);
    expect(countsTowardVenueLimit(row('reel', 'reel:x'))).toBe(true);
    expect(
      countsTowardVenueLimit(row('overview', 'feed:2026-12-28:week:a')),
    ).toBe(false);
    expect(
      countsTowardVenueLimit(row('feed', 'feed:new-year:2026-12-31-a:b')),
    ).toBe(false);
    expect(
      countsTowardVenueLimit(row('story', 'story:new-year:2026-12-31T12:00:b')),
    ).toBe(false);
    // Rows from before the channels, told apart by their run keys.
    expect(countsTowardVenueLimit(row(null, 'feed:2026-12-28:week:a'))).toBe(
      false,
    );
    expect(countsTowardVenueLimit(row(null, 'feed:2026-12-29:food:a'))).toBe(
      true,
    );
    expect(countsTowardVenueLimit(row(null, 'story:2026-12-28T17:00:a'))).toBe(
      true,
    );
  });

  it('leaves out the venues at the limit', () => {
    const counts = venuePromotionCounts([
      { venueId: 'v1', channel: 'story', runKey: 'story:a' },
      { venueId: 'v1', channel: 'feed', runKey: 'feed:b:bars:c' },
      { venueId: 'v1', channel: 'overview', runKey: 'feed:b:week:c' },
      { venueId: 'v2', channel: 'story', runKey: 'story:d' },
    ]);
    expect(counts).toEqual(
      new Map([
        ['v1', 2],
        ['v2', 1],
      ]),
    );
    const events = [{ venueId: 'v1' }, { venueId: 'v2' }, { venueId: 'v3' }];
    expect(belowVenueLimit(events, counts, 2)).toEqual([
      { venueId: 'v2' },
      { venueId: 'v3' },
    ]);
  });
});
