import { describe, expect, it } from '@jest/globals';
import {
  MAX_EVENTS_PER_VENUE,
  overviewVenues,
  planOverview,
  SLIDE_ROOM,
  venueRoom,
  weeklyOverviewEnabled,
} from './instagram-overview-rules';
import { GROUP_VENUE_TYPES, PostEvent } from './instagram-post-rules';

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'bars';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2027-01-05T19:00:00Z',
    pictureUrl: '',
    venueId: 'v1',
    venueName: 'Venue 1',
    venueType: GROUP_VENUE_TYPES[group][0],
    group,
    instagramHandle: null,
    guestCount: 0,
    ...overrides,
  };
}

/* Venue i has `sizes[i]` events and i followers: the last is the most followed. */
function week(sizes: number[]): PostEvent[] {
  return sizes.flatMap((size, i) =>
    Array.from({ length: size }, (_, j) =>
      event({
        id: `v${i}-${j}`,
        venueId: `v${i}`,
        venueName: `Venue ${i}`,
        venueFollowers: i,
        startsAt: `2027-01-0${5 + (j % 5)}T19:00:00Z`,
      }),
    ),
  );
}

describe('weekly overview rules', () => {
  it('is on unless INSTAGRAM_WEEKLY_OVERVIEW is off', () => {
    expect(weeklyOverviewEnabled(undefined)).toBe(true);
    expect(weeklyOverviewEnabled('on')).toBe(true);
    expect(weeklyOverviewEnabled('off')).toBe(false);
    expect(weeklyOverviewEnabled(' FALSE ')).toBe(false);
  });

  it('groups events by venue, most followed first, then busier, each in date order', () => {
    const venues = overviewVenues([
      event({
        id: 'a2',
        venueId: 'a',
        venueName: 'A',
        startsAt: '2027-01-07T19:00:00Z',
      }),
      event({
        id: 'a1',
        venueId: 'a',
        venueName: 'A',
        startsAt: '2027-01-05T19:00:00Z',
      }),
      event({ id: 'b1', venueId: 'b', venueName: 'B', venueFollowers: 500 }),
      event({ id: 'c1', venueId: 'c', venueName: 'C' }),
      // The same act twice at A counts once.
      event({ id: 'a3', venueId: 'a', venueName: 'A', title: 'Event a1' }),
    ]);
    expect(venues.map((v) => v.venueId)).toEqual(['b', 'a', 'c']);
    expect(venues[1].events.map((e) => e.id)).toEqual(['a1', 'a2']);
  });

  it(`shows at most ${MAX_EVENTS_PER_VENUE} events a venue, and counts the others`, () => {
    const [venue] = overviewVenues(week([5]));
    expect(venue.events).toHaveLength(MAX_EVENTS_PER_VENUE);
    expect(venue.hidden).toBe(2);
    expect(venueRoom(venue)).toBe(2 + 3 + 0.8);
  });

  it('never splits a venue, fills each slide in order, and counts what it leaves out', () => {
    const events = week(Array.from({ length: 60 }, (_, i) => (i % 5) + 1));
    const plan = planOverview(events, 3);

    expect(plan.slides).toHaveLength(3);
    const venues = plan.slides.flat();
    expect(new Set(venues.map((v) => v.venueId)).size).toBe(venues.length);
    for (const slide of plan.slides) {
      expect(
        slide.reduce((room, v) => room + venueRoom(v), 0),
      ).toBeLessThanOrEqual(SLIDE_ROOM);
    }
    // The most followed venues, in rank order.
    expect(venues[0].venueId).toBe('v59');
    expect(plan.shown).toHaveLength(
      venues.reduce((sum, v) => sum + v.events.length, 0),
    );
    expect(plan.more).toBe(events.length - plan.shown.length);
    expect(plan.shown.map((e) => e.startsAt)).toEqual(
      [...plan.shown.map((e) => e.startsAt)].sort(),
    );
  });

  it('shows everything on one slide when the week is quiet', () => {
    const plan = planOverview(week([1, 2]), 8);
    expect(plan.slides).toHaveLength(1);
    expect(plan.more).toBe(0);
    expect(planOverview([], 8)).toEqual({ slides: [], shown: [], more: 0 });
  });
});
