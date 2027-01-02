import { describe, expect, it } from '@jest/globals';
import { COPY } from './instagram-copy';
import {
  buildNewYearCaption,
  campaignDay,
  DEFAULT_NEW_YEAR_COOLDOWNS,
  DEFAULT_NEW_YEAR_POSTS,
  DEFAULT_NEW_YEAR_STORIES,
  dueNewYearSlot,
  estimateDailyUsage,
  hasNewYearPostOn,
  isLiveMusic,
  newYearBalance,
  newYearCampaign,
  newYearCooldowns,
  newYearCountdown,
  newYearCoverage,
  newYearDateRange,
  newYearPart,
  newYearPostWindow,
  NewYearPromotion,
  newYearReservation,
  newYearSchedules,
  newYearSlots,
  newYearStoryDay,
  newYearStoryWindow,
  newYearTiers,
  nextNewYearSlots,
  parseNewYearSchedule,
  pickNewYearPost,
  pickNewYearStories,
  themeOrder,
  withoutReserved,
} from './instagram-new-year-rules';
import {
  EventGroup,
  GROUP_VENUE_TYPES,
  PostEvent,
  titleKey,
} from './instagram-post-rules';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';

// In December Belgrade is an hour ahead of UTC.
const EVE_START = new Date('2026-12-30T23:00:00Z');
const NEW_YEARS_DAY_END = new Date('2027-01-01T23:00:00Z');
const CAMPAIGN = newYearCampaign(new Date('2026-12-02T12:00:00Z'));
const COOLDOWNS = DEFAULT_NEW_YEAR_COOLDOWNS;
const GROUPS: EventGroup[] = ['clubs', 'bars', 'taverns', 'culture', 'food'];

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'bars';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2026-12-31T21:00:00Z',
    pictureUrl: `https://img.tulum-app.com/event-images/${overrides.id}.webp`,
    venueId: `venue-${overrides.id}`,
    venueName: `Venue ${overrides.id}`,
    venueType: GROUP_VENUE_TYPES[group][0],
    group,
    instagramHandle: null,
    guestCount: 0,
    ...overrides,
  };
}

/* count New Year events at as many venues, every group in turns, from the
 * eve's 13:00 to its 23:00 (Belgrade) and every fifth on New Year's Day. */
function newYearEvents(count: number): PostEvent[] {
  return Array.from({ length: count }, (_, i) =>
    event({
      id: `nye-${i}`,
      group: GROUPS[i % GROUPS.length],
      startsAt:
        i % 5 === 4
          ? `2027-01-01T${String(10 + (i % 12)).padStart(2, '0')}:00:00Z`
          : `2026-12-31T${String(12 + (i % 11)).padStart(2, '0')}:00:00Z`,
    }),
  );
}

function shown(
  eventId: string,
  format: 'feed' | 'story',
  at: string,
  title = `Event ${eventId}`,
): NewYearPromotion {
  return { eventId, title, format, at };
}

/* A repeatable stand-in for Math.random. */
function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

describe('newYearCampaign', () => {
  it("covers New Year's Eve and Day in Belgrade, from December on", () => {
    expect(CAMPAIGN).toEqual({
      occasion: 'new-year',
      year: 2026,
      anchor: '2026-12-31',
      eve: '2026-12-31',
      newYearsDay: '2027-01-01',
      from: EVE_START,
      until: NEW_YEARS_DAY_END,
    });
  });

  it('is still the night just past in January, and the next one after', () => {
    expect(newYearCampaign(new Date('2027-01-01T12:00:00Z')).year).toBe(2026);
    expect(newYearCampaign(new Date('2027-03-01T12:00:00Z')).year).toBe(2027);
  });

  it("counts days from the eve by Belgrade's date", () => {
    expect(campaignDay(new Date('2026-12-03T12:00:00Z'), CAMPAIGN)).toBe(-28);
    // 00:30 on the eve in Belgrade, still the 30th in UTC.
    expect(campaignDay(new Date('2026-12-30T23:30:00Z'), CAMPAIGN)).toBe(0);
    expect(campaignDay(new Date('2027-01-01T12:00:00Z'), CAMPAIGN)).toBe(1);
  });
});

describe('the schedules', () => {
  const posts = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_POSTS, 5);
  const stories = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_STORIES, 3);
  const perDay = (times: typeof posts.times, day: number) =>
    times.filter((time) => time.day === day);

  it('posts a carousel of five every evening to 14 December, then four evenings a week, at noon on the eve and once on New Year’s Day', () => {
    expect(posts.invalid).toEqual([]);
    expect(posts.times).toHaveLength(31);
    expect(posts.times[0]).toEqual({ day: -28, time: '20:00', events: 5 });
    expect(perDay(posts.times, -17)).toEqual([
      { day: -17, time: '20:00', events: 5 },
    ]);
    // From 15 December: 2026's Tuesdays, Wednesdays, Saturdays and Sundays.
    const later = posts.times.filter(({ day }) => day >= -16 && day <= -1);
    expect(later.map(({ day }) => day)).toEqual([
      -16, -15, -12, -11, -9, -8, -5, -4, -2, -1,
    ]);
    const weekdays = later.map(({ day }) =>
      new Date(Date.UTC(2026, 11, 31 + day)).getUTCDay(),
    );
    expect(new Set(weekdays)).toEqual(new Set([0, 2, 3, 6]));
    expect(later.every(({ time }) => time === '20:00')).toBe(true);
    expect(perDay(posts.times, 0)).toEqual([
      { day: 0, time: '12:00', events: 5 },
    ]);
    expect(perDay(posts.times, 1)).toEqual([
      { day: 1, time: '13:00', events: 5 },
    ]);
  });

  it('tells two or three stories an evening, two runs on the eve and one on New Year’s Day', () => {
    expect(stories.invalid).toEqual([]);
    // 3–10 December: two events at 19:00.
    expect(perDay(stories.times, -28)).toEqual([
      { day: -28, time: '19:00', events: 2 },
    ]);
    expect(perDay(stories.times, -21)).toEqual([
      { day: -21, time: '19:00', events: 2 },
    ]);
    // 11–14 December: three at 19:00.
    expect(perDay(stories.times, -20)).toEqual([
      { day: -20, time: '19:00', events: 3 },
    ]);
    expect(perDay(stories.times, -17)).toEqual([
      { day: -17, time: '19:00', events: 3 },
    ]);
    // From 15 December: two at 19:00.
    expect(perDay(stories.times, -16)).toEqual([
      { day: -16, time: '19:00', events: 2 },
    ]);
    expect(perDay(stories.times, -1)).toEqual([
      { day: -1, time: '19:00', events: 2 },
    ]);
    // The eve: two runs of two; New Year's Day: one.
    expect(perDay(stories.times, 0)).toEqual([
      { day: 0, time: '13:00', events: 2 },
      { day: 0, time: '18:00', events: 2 },
    ]);
    expect(perDay(stories.times, 1)).toEqual([
      { day: 1, time: '16:00', events: 2 },
    ]);
    expect(stories.times).toHaveLength(42);
    expect(stories.times.reduce((sum, time) => sum + time.events, 0)).toBe(88);
  });

  it('reads lists, ranges across the new year, times in any order and event counts', () => {
    expect(
      parseNewYearSchedule(
        '12-31@16:00, 11:00x4; 12-30..01-01@9:30; 12-31@11:00 x 2',
        '',
        3,
      ),
    ).toEqual({
      times: [
        { day: -1, time: '09:30', events: 3 },
        { day: 0, time: '09:30', events: 3 },
        { day: 0, time: '11:00', events: 2 },
        { day: 0, time: '16:00', events: 4 },
        { day: 1, time: '09:30', events: 3 },
      ],
      invalid: [],
    });
  });

  it('reports the entries it leaves out', () => {
    expect(
      parseNewYearSchedule(
        '12-30..12-28@20:00; 11-30@20:00; 12-31@25:00; 12-31; 01-15@10:00; 12-31@10:00x0; 12-31@10:00x11; 12-29@20:00x5',
        '',
        5,
      ),
    ).toEqual({
      times: [{ day: -2, time: '20:00', events: 5 }],
      invalid: [
        '12-30..12-28@20:00',
        '11-30@20:00',
        '12-31@25:00',
        '12-31',
        '01-15@10:00',
        '12-31@10:00x0',
        '12-31@10:00x11',
      ],
    });
  });

  it('has no times for "off" or an empty value, and reads the environment', () => {
    expect(
      parseNewYearSchedule('off', DEFAULT_NEW_YEAR_POSTS, 5).times,
    ).toEqual([]);
    expect(parseNewYearSchedule(' ', DEFAULT_NEW_YEAR_POSTS, 5).times).toEqual(
      [],
    );
    expect(
      newYearSchedules({ INSTAGRAM_NEW_YEAR_POSTS: 'off' }).posts.times,
    ).toEqual([]);
    expect(newYearSchedules({}).stories.times).toHaveLength(42);
  });

  it('reads the cooldowns, and keeps the defaults for values out of range', () => {
    expect(newYearCooldowns({})).toEqual({
      feed: 7,
      story: 3,
      lastMinuteFrom: -3,
    });
    expect(
      newYearCooldowns({
        INSTAGRAM_NEW_YEAR_POST_COOLDOWN_DAYS: '5',
        INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS: '2',
        INSTAGRAM_NEW_YEAR_LAST_MINUTE_FROM: '12-29',
      }),
    ).toEqual({ feed: 5, story: 2, lastMinuteFrom: -2 });
    expect(
      newYearCooldowns({
        INSTAGRAM_NEW_YEAR_POST_COOLDOWN_DAYS: '0',
        INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS: 'soon',
        INSTAGRAM_NEW_YEAR_LAST_MINUTE_FROM: '11-28',
      }),
    ).toEqual(DEFAULT_NEW_YEAR_COOLDOWNS);
  });
});

describe('the slots', () => {
  const posts = parseNewYearSchedule(
    undefined,
    DEFAULT_NEW_YEAR_POSTS,
    5,
  ).times;
  const stories = parseNewYearSchedule(
    undefined,
    DEFAULT_NEW_YEAR_STORIES,
    3,
  ).times;

  it('runs a slot from its time until 45 minutes after, Belgrade time, with its events', () => {
    expect(dueNewYearSlot(new Date('2026-12-03T19:20:00Z'), posts)).toEqual({
      key: '2026-12-03T20:00',
      date: '2026-12-03',
      time: '20:00',
      at: new Date('2026-12-03T19:00:00Z'),
      events: 5,
    });
    expect(dueNewYearSlot(new Date('2026-12-03T18:05:00Z'), stories)).toEqual(
      expect.objectContaining({ key: '2026-12-03T19:00', events: 2 }),
    );
    expect(dueNewYearSlot(new Date('2026-12-03T18:55:00Z'), posts)).toBeNull();
    expect(dueNewYearSlot(new Date('2026-12-03T19:45:00Z'), posts)).toBeNull();
    // Nothing before 3 December.
    expect(dueNewYearSlot(new Date('2026-12-02T19:10:00Z'), posts)).toBeNull();
  });

  it('crosses into the new year: New Year’s Day belongs to the night before', () => {
    expect(dueNewYearSlot(new Date('2027-01-01T12:10:00Z'), posts)?.key).toBe(
      '2027-01-01T13:00',
    );
    expect(
      nextNewYearSlots(new Date('2026-12-31T18:30:00Z'), stories, 3).map(
        (slot) => slot.key,
      ),
    ).toEqual(['2027-01-01T16:00', '2027-01-05T19:00', '2027-01-06T19:00']);
    expect(
      nextNewYearSlots(new Date('2027-01-01T15:30:00Z'), stories).map(
        (slot) => slot.key,
      ),
    ).toEqual(['2027-01-05T19:00']);
    expect(nextNewYearSlots(new Date('2027-01-14T15:30:00Z'), stories)).toEqual(
      [],
    );
  });

  it('lists the next slots', () => {
    expect(
      nextNewYearSlots(new Date('2026-12-02T12:00:00Z'), posts, 2).map(
        (slot) => slot.key,
      ),
    ).toEqual(['2026-12-03T20:00', '2026-12-04T20:00']);
    expect(
      nextNewYearSlots(new Date('2026-12-16T20:00:00Z'), posts, 2).map(
        (slot) => slot.key,
      ),
    ).toEqual(['2026-12-19T20:00', '2026-12-20T20:00']);
    expect(newYearSlots(CAMPAIGN, posts)).toHaveLength(31);
  });

  it('puts each slot its delay after its time, and runs it from then', () => {
    const delay = (key: string) => (key === '2026-12-03T20:00' ? 7 : 0);
    expect(
      dueNewYearSlot(new Date('2026-12-03T19:06:00Z'), posts, delay),
    ).toBeNull();
    expect(
      dueNewYearSlot(new Date('2026-12-03T19:07:00Z'), posts, delay),
    ).toEqual(
      expect.objectContaining({
        key: '2026-12-03T20:00',
        at: new Date('2026-12-03T19:07:00Z'),
      }),
    );
    expect(
      dueNewYearSlot(new Date('2026-12-03T19:51:00Z'), posts, delay),
    ).not.toBeNull();
    expect(
      dueNewYearSlot(new Date('2026-12-03T19:52:00Z'), posts, delay),
    ).toBeNull();
    expect(
      nextNewYearSlots(new Date('2026-12-03T19:00:00Z'), posts, 1, delay)[0],
    ).toEqual(expect.objectContaining({ key: '2026-12-03T20:00' }));
  });

  it('knows the days the campaign posts a carousel', () => {
    const now = new Date('2026-12-14T09:00:00Z');
    expect(hasNewYearPostOn('2026-12-15', now, posts)).toBe(true);
    expect(hasNewYearPostOn('2026-12-17', now, posts)).toBe(false);
    expect(hasNewYearPostOn('2027-01-01', now, posts)).toBe(true);
    expect(hasNewYearPostOn('2026-12-15', now, [])).toBe(false);
  });
});

describe('newYearReservation', () => {
  const on = newYearSchedules({});
  const off = newYearSchedules({
    INSTAGRAM_NEW_YEAR_POSTS: 'off',
    INSTAGRAM_NEW_YEAR_STORIES: 'off',
  });

  it("keeps New Year's Eve and Day for the campaign while it is on", () => {
    const reserved = newYearReservation(new Date('2026-12-28T09:00:00Z'), on);
    expect(reserved).toEqual({ from: EVE_START, until: NEW_YEARS_DAY_END });

    const events = [
      event({ id: 'before', startsAt: '2026-12-30T22:00:00Z' }),
      event({ id: 'eve', startsAt: '2026-12-30T23:00:00Z' }),
      event({ id: 'day', startsAt: '2027-01-01T22:59:00Z' }),
      event({ id: 'after', startsAt: '2027-01-01T23:00:00Z' }),
    ];
    expect(withoutReserved(events, reserved).map((e) => e.id)).toEqual([
      'before',
      'after',
    ]);
    expect(withoutReserved(events, null)).toHaveLength(4);
  });

  it('keeps nothing when the campaign is off, or over', () => {
    expect(newYearReservation(new Date('2026-12-28T09:00:00Z'), off)).toBe(
      null,
    );
    expect(newYearReservation(new Date('2027-01-15T09:00:00Z'), on)).toBe(null);
  });
});

describe('what a run shows', () => {
  it("shows the events still to come on New Year's Eve and Day, never ones that started", () => {
    expect(
      newYearPostWindow(new Date('2026-12-03T19:00:00Z'), CAMPAIGN),
    ).toEqual({ from: EVE_START, until: NEW_YEARS_DAY_END });
    const eveMorning = new Date('2026-12-31T10:00:00Z');
    expect(newYearPostWindow(eveMorning, CAMPAIGN).from).toEqual(eveMorning);
    // A story's event starts an hour or more after it.
    expect(newYearStoryWindow(eveMorning, CAMPAIGN)).toEqual({
      from: new Date('2026-12-31T11:00:00Z'),
      until: NEW_YEARS_DAY_END,
    });
  });

  it('counts the days down to the eve', () => {
    expect(newYearCountdown(new Date('2026-12-03T19:00:00Z'), CAMPAIGN)).toBe(
      '28 days to go',
    );
    expect(newYearCountdown(new Date('2026-12-30T19:00:00Z'), CAMPAIGN)).toBe(
      'Tomorrow',
    );
    // 00:30 on the eve, Belgrade time.
    expect(newYearCountdown(new Date('2026-12-30T23:30:00Z'), CAMPAIGN)).toBe(
      'Tonight',
    );
    expect(
      newYearCountdown(new Date('2027-01-01T12:00:00Z'), CAMPAIGN),
    ).toBeNull();
  });

  it('counts down and names the days in Serbian and Russian', () => {
    const december = new Date('2026-12-03T19:00:00Z');
    expect(newYearCountdown(december, CAMPAIGN, 'sr')).toBe('Još 28 dana');
    expect(newYearCountdown(december, CAMPAIGN, 'ru')).toBe('Ещё 28 дней');
    expect(
      newYearCountdown(new Date('2026-12-30T19:00:00Z'), CAMPAIGN, 'sr'),
    ).toBe('Sutra');
    expect(
      newYearCountdown(new Date('2026-12-30T23:30:00Z'), CAMPAIGN, 'ru'),
    ).toBe('Сегодня');

    const window = {
      from: new Date('2026-12-30T23:00:00Z'),
      until: NEW_YEARS_DAY_END,
    };
    expect(newYearDateRange(window, CAMPAIGN, 'sr')).toBe('31. dec – 1. jan');
    expect(newYearDateRange(window, CAMPAIGN, 'ru')).toBe('31 дек. – 1 янв.');
    expect(newYearStoryDay('2026-12-31T21:00:00Z', 'sr')).toBe(
      'Doček Nove godine',
    );
    expect(newYearStoryDay('2027-01-01T18:00:00Z', 'ru')).toBe('1 января');
  });

  it('names the days it covers', () => {
    const range = (from: string) =>
      newYearDateRange(
        { from: new Date(from), until: NEW_YEARS_DAY_END },
        CAMPAIGN,
      );
    expect(range('2026-12-30T23:00:00Z')).toBe('31 Dec – 1 Jan');
    expect(range('2027-01-01T11:00:00Z')).toBe('1 Jan');
  });

  it("tells the eve's matinées, its night, live music and New Year's Day apart", () => {
    const part = (startsAt: string) => newYearPart({ startsAt });
    expect(part('2026-12-31T12:00:00Z')).toBe('matinee');
    expect(part('2026-12-31T21:00:00Z')).toBe('night');
    // Midnight is what the sources store when they give no time.
    expect(part('2026-12-30T23:00:00Z')).toBe('night');
    expect(part('2027-01-01T01:00:00Z')).toBe('night');
    expect(part('2026-12-31T23:00:00Z')).toBe('new-years-day');
    expect(part('2027-01-01T18:00:00Z')).toBe('new-years-day');

    expect(newYearStoryDay('2026-12-31T12:00:00Z')).toBe("New Year's Eve");
    expect(newYearStoryDay('2027-01-01T01:00:00Z')).toBe("New Year's Eve");
    expect(newYearStoryDay('2027-01-01T18:00:00Z')).toBe("New Year's Day");

    expect(isLiveMusic(event({ id: 'gig', group: 'culture' }))).toBe(true);
    expect(
      isLiveMusic(event({ id: 'band', title: 'Doček uz Neverne Bebe bend' })),
    ).toBe(true);
    expect(isLiveMusic(event({ id: 'tag', tags: ['Live music'] }))).toBe(true);
    expect(isLiveMusic(event({ id: 'dj', title: 'Techno NYE' }))).toBe(false);
    expect(newYearBalance(event({ id: 'gig', group: 'culture' }))).toBe(
      'live-music',
    );
  });
});

describe('newYearTiers', () => {
  // Saturday 12 December, 20:00 in Belgrade.
  const SAT = new Date('2026-12-12T19:00:00Z');
  const tiersAt = (
    now: Date,
    promotions: NewYearPromotion[],
    format: 'feed' | 'story',
    events = newYearEvents(6),
  ) => newYearTiers(events, promotions, format, now, CAMPAIGN, COOLDOWNS);
  const ids = (events: PostEvent[]) => events.map((e) => e.id);

  it('takes never-shown events first, then those new to the format, then repeats shown longest ago', () => {
    const tiers = tiersAt(
      SAT,
      [
        shown('nye-1', 'story', '2026-12-10T18:00:00Z'),
        shown('nye-2', 'feed', '2026-12-04T19:00:00Z'),
        shown('nye-3', 'feed', '2026-12-03T19:00:00Z'),
        shown('nye-3', 'story', '2026-12-08T18:00:00Z'),
      ],
      'feed',
    );
    expect(ids(tiers.unshown)).toEqual(['nye-0', 'nye-4', 'nye-5']);
    expect(ids(tiers.newToFormat)).toEqual(['nye-1']);
    // nye-2 was last shown on the 4th, nye-3 on the 8th.
    expect(ids(tiers.repeats)).toEqual(['nye-2', 'nye-3']);
  });

  it('repeats the venues with more Instagram followers first among those shown as long ago', () => {
    const events = newYearEvents(3).map((event, i) => ({
      ...event,
      venueFollowers: [500, 80_000, 4_000][i],
    }));
    const tiers = tiersAt(
      SAT,
      events.map((event) => shown(event.id, 'feed', '2026-12-04T19:00:00Z')),
      'feed',
      events,
    );
    expect(ids(tiers.repeats)).toEqual(['nye-1', 'nye-2', 'nye-0']);
  });

  it('never shows an event twice a day, in a carousel and a story alike', () => {
    const tiers = tiersAt(
      SAT,
      [
        shown('nye-1', 'story', '2026-12-12T18:00:00Z'),
        // 00:30 on the 12th in Belgrade, the 11th in UTC.
        shown('nye-2', 'feed', '2026-12-11T23:30:00Z'),
      ],
      'feed',
    );
    expect(ids(tiers.shownToday)).toEqual(['nye-1', 'nye-2']);
    expect(ids(tiers.unshown)).not.toContain('nye-1');
  });

  it('waits a week for a carousel and three days for a story to repeat an event', () => {
    const promotions = [
      shown('nye-1', 'feed', '2026-12-06T19:00:00Z'),
      shown('nye-2', 'feed', '2026-12-05T19:00:00Z'),
      shown('nye-3', 'story', '2026-12-10T18:00:00Z'),
      shown('nye-4', 'story', '2026-12-09T18:00:00Z'),
    ];
    const feed = tiersAt(SAT, promotions, 'feed');
    expect(ids(feed.coolingDown)).toEqual(['nye-1']);
    expect(ids(feed.repeats)).toEqual(['nye-2']);

    const story = tiersAt(SAT, promotions, 'story');
    expect(ids(story.coolingDown)).toEqual(['nye-3']);
    expect(ids(story.repeats)).toEqual(['nye-4']);
  });

  it('lets any event repeat the next day from 28 December', () => {
    const promotions = [
      shown('nye-1', 'feed', '2026-12-27T19:00:00Z'),
      shown('nye-2', 'story', '2026-12-28T11:00:00Z'),
    ];
    // 29 December, 20:00.
    const lastMinute = new Date('2026-12-29T19:00:00Z');
    expect(ids(tiersAt(lastMinute, promotions, 'feed').repeats)).toEqual([
      'nye-1',
    ]);
    expect(ids(tiersAt(lastMinute, promotions, 'story').repeats)).toEqual([
      'nye-2',
    ]);
    // On the 27th itself the week still holds.
    expect(
      ids(
        tiersAt(
          new Date('2026-12-27T19:00:00Z'),
          [shown('nye-1', 'feed', '2026-12-26T19:00:00Z')],
          'feed',
        ).coolingDown,
      ),
    ).toEqual(['nye-1']);
  });

  it('counts an act shown at another venue as shown, Cyrillic titles included', () => {
    const events = [
      event({ id: 'a', title: 'Горан Вандерас' }),
      event({ id: 'b', title: 'Горан Вандерас', venueId: 'other' }),
      event({ id: 'c', title: 'Здравко Чолић' }),
    ];
    const tiers = tiersAt(
      SAT,
      [shown('a', 'feed', '2026-12-04T19:00:00Z', 'Горан Вандерас')],
      'feed',
      events,
    );
    expect(ids(tiers.repeats)).toEqual(['a', 'b']);
    expect(ids(tiers.unshown)).toEqual(['c']);
    expect(titleKey('Горан Вандерас')).not.toBe(titleKey('Здравко Чолић'));
  });
});

describe('themeOrder', () => {
  const at = (date: string, time = '20:00') => ({ date, time });

  it('takes the five themes in turns, a day at a time', () => {
    const firsts = [
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ].map((date) => themeOrder(at(date), 0, CAMPAIGN)[0]);
    expect(new Set(firsts).size).toBe(5);
    expect(themeOrder(at('2026-12-03'), 0, CAMPAIGN)).toHaveLength(5);
  });

  it('leads with the last-minute plans on 30 December and the eve’s afternoon, and the matinées on its morning', () => {
    expect(themeOrder(at('2026-12-30'), 0, CAMPAIGN)[0]).toBe('last-minute');
    expect(
      themeOrder(at('2026-12-31', '11:00'), 0, CAMPAIGN).slice(0, 2),
    ).toEqual(['matinee', 'last-minute']);
    expect(themeOrder(at('2026-12-31', '16:00'), 1, CAMPAIGN)[0]).toBe(
      'last-minute',
    );
    expect(themeOrder(at('2027-01-01', '13:00'), 0, CAMPAIGN)).toEqual([
      'new-years-day',
    ]);
  });
});

describe('pickNewYearPost', () => {
  const NOW = new Date('2026-12-12T19:00:00Z');
  const tiers = (events: PostEvent[], promotions: NewYearPromotion[] = []) =>
    newYearTiers(events, promotions, 'feed', NOW, CAMPAIGN, COOLDOWNS);

  it('shows five never-shown events of one theme when enough fit it', () => {
    const events = [
      ...Array.from({ length: 6 }, (_, i) =>
        event({ id: `club-${i}`, group: 'clubs' }),
      ),
      event({ id: 'bar-1' }),
    ];
    const pick = pickNewYearPost(tiers(events), 5, ['club', 'matinee']);
    expect(pick.theme).toBe('club');
    expect(pick.events).toHaveLength(5);
    expect(pick.events.every((e) => e.group === 'clubs')).toBe(true);
  });

  it('mixes the groups and parts of the night when no theme has enough', () => {
    const events = newYearEvents(8);
    const pick = pickNewYearPost(tiers(events), 5, ['club', 'live-music']);
    expect(pick.theme).toBeNull();
    expect(pick.events).toHaveLength(5);
    expect(new Set(pick.events.map((e) => e.group)).size).toBe(5);
  });

  it('never lets a theme pass over a never-shown event for a repeat', () => {
    const events = newYearEvents(6);
    const promotions = events
      .slice(0, 3)
      .map((e) => shown(e.id, 'feed', '2026-12-04T19:00:00Z'));
    const pick = pickNewYearPost(tiers(events, promotions), 5, ['club']);
    const fresh = new Set(events.slice(3).map((e) => e.id));
    // Every never-shown event is in, then the repeats.
    expect(pick.events.filter((e) => fresh.has(e.id))).toHaveLength(3);
    expect(pick.events).toHaveLength(5);
  });

  it('fills up with events new to carousels, then the repeats shown longest ago', () => {
    const events = newYearEvents(5);
    const pick = pickNewYearPost(
      tiers(events, [
        shown('nye-0', 'story', '2026-12-10T18:00:00Z'),
        shown('nye-1', 'feed', '2026-12-05T19:00:00Z'),
        shown('nye-2', 'feed', '2026-12-03T19:00:00Z'),
        shown('nye-3', 'feed', '2026-12-04T19:00:00Z'),
      ]),
      3,
      [],
    );
    expect(pick.events.map((e) => e.id).sort()).toEqual([
      'nye-0',
      'nye-2',
      'nye-4',
    ]);
  });

  it('shows a venue once, and fewer events when no more can be shown', () => {
    const events = [
      event({ id: 'a', venueId: 'same' }),
      event({ id: 'b', venueId: 'same', title: 'Another night' }),
      event({ id: 'c' }),
    ];
    const pick = pickNewYearPost(tiers(events), 5, []);
    expect(pick.events.map((e) => e.id).sort()).toEqual(['a', 'c']);
  });
});

describe('pickNewYearStories', () => {
  const NOW = new Date('2026-12-12T18:00:00Z');

  it('picks never-shown events first, then events new to stories, then repeats', () => {
    const events = newYearEvents(4);
    const tiers = newYearTiers(
      events,
      [
        shown('nye-0', 'feed', '2026-12-05T19:00:00Z'),
        shown('nye-1', 'story', '2026-12-04T18:00:00Z'),
        shown('nye-2', 'story', '2026-12-06T18:00:00Z'),
      ],
      'story',
      NOW,
      CAMPAIGN,
      COOLDOWNS,
    );
    const picks = pickNewYearStories(tiers, 3, { random: seeded() });
    expect(picks.map((e) => e.id).sort()).toEqual(['nye-0', 'nye-1', 'nye-3']);
  });

  it('adds to a run’s earlier picks without repeating their venue', () => {
    const events = newYearEvents(3);
    const tiers = newYearTiers(events, [], 'story', NOW, CAMPAIGN, COOLDOWNS);
    const picks = pickNewYearStories(tiers, 2, {
      picked: [events[0]],
      random: seeded(),
    });
    expect(picks).toHaveLength(1);
    expect(picks[0].id).not.toBe('nye-0');
  });
});

describe('newYearCoverage', () => {
  it('counts the events shown, those left, the repeats and each format', () => {
    const events = newYearEvents(10);
    const coverage = newYearCoverage(events, [
      shown('nye-0', 'feed', '2026-12-03T19:00:00Z'),
      shown('nye-1', 'feed', '2026-12-03T19:00:00Z'),
      shown('nye-1', 'story', '2026-12-05T18:00:00Z'),
      shown('nye-2', 'story', '2026-12-04T18:00:00Z'),
      shown('nye-0', 'feed', '2026-12-12T19:00:00Z'),
    ]);
    expect(coverage).toEqual({
      available: 10,
      promoted: 3,
      remaining: 7,
      percent: 30,
      repeats: 2,
      byFormat: {
        feed: { events: 2, showings: 3 },
        story: { events: 2, showings: 2 },
      },
    });
    expect(newYearCoverage([], []).percent).toBe(0);
  });
});

describe('estimateDailyUsage', () => {
  it('plans at most 8 a day from 15 December, the weekly post stepping aside for the campaign’s carousels', () => {
    const days = estimateDailyUsage(CAMPAIGN, newYearSchedules({}), {
      dailyStoryRuns: 1,
      dailyStoryEvents: 2,
      weeklyPostWeekdays: new Set([1, 2, 3, 4, 5, 6]),
      reelsPerDay: 1,
    });
    expect(days[0]).toEqual({
      date: '2026-12-03',
      campaignPosts: 1,
      campaignStories: 2,
      dailyStories: 2,
      weeklyPost: 0,
      reel: 1,
      total: 6,
    });
    // Thursday 17 December: the weekly post, no campaign carousel.
    expect(days.find((day) => day.date === '2026-12-17')).toEqual({
      date: '2026-12-17',
      campaignPosts: 0,
      campaignStories: 2,
      dailyStories: 2,
      weeklyPost: 1,
      reel: 1,
      total: 6,
    });
    const eve = days.find((day) => day.date === '2026-12-31');
    expect(eve).toMatchObject({
      campaignPosts: 1,
      campaignStories: 4,
      weeklyPost: 0,
      total: 8,
    });
    const fromThe15th = days.filter(
      (day) => day.date >= '2026-12-15' && day.date <= '2027-01-01',
    );
    expect(Math.max(...fromThe15th.map((day) => day.total))).toBe(8);
    expect(
      fromThe15th.every((day) => day.campaignPosts + day.weeklyPost <= 1),
    ).toBe(true);
    expect(days).toHaveLength(40);
    const january = days.filter((day) => day.date >= '2027-01-02');
    expect(january.map((day) => day.date)).toEqual([
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
      '2027-01-14',
    ]);
    expect(Math.max(...january.map((day) => day.total))).toBe(8);
    expect(
      january.every((day) => day.campaignPosts + day.weeklyPost <= 1),
    ).toBe(true);
  });
});

describe('Serbian New Year', () => {
  // 13 and 14 January, the Julian calendar's New Year, from 2 January.
  const SERBIAN = newYearCampaign(new Date('2027-01-05T12:00:00Z'));
  const SERBIAN_EVE_START = new Date('2027-01-12T23:00:00Z');
  const SERBIAN_DAY_END = new Date('2027-01-14T23:00:00Z');
  const posts = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_POSTS, 5);
  const stories = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_STORIES, 3);

  it('follows New Year’s Day, counting the schedules from 31 December', () => {
    expect(SERBIAN).toEqual({
      occasion: 'serbian-new-year',
      year: 2026,
      anchor: '2026-12-31',
      eve: '2027-01-13',
      newYearsDay: '2027-01-14',
      from: SERBIAN_EVE_START,
      until: SERBIAN_DAY_END,
    });
    // New Year's Day is still the first night's; the 2nd is the second's.
    expect(newYearCampaign(new Date('2027-01-01T22:30:00Z')).occasion).toBe(
      'new-year',
    );
    expect(newYearCampaign(new Date('2027-01-01T23:30:00Z')).occasion).toBe(
      'serbian-new-year',
    );
    expect(campaignDay(new Date('2027-01-10T12:00:00Z'), SERBIAN)).toBe(-3);
  });

  it('posts four evenings a week from 5 January, at noon on the eve and on the 14th', () => {
    const january = newYearSlots(SERBIAN, posts.times).filter(
      (slot) => slot.date >= '2027-01-02',
    );
    expect(january.map((slot) => slot.key)).toEqual([
      '2027-01-05T20:00',
      '2027-01-06T20:00',
      '2027-01-09T20:00',
      '2027-01-10T20:00',
      '2027-01-12T20:00',
      '2027-01-13T12:00',
      '2027-01-14T13:00',
    ]);
    expect(
      dueNewYearSlot(new Date('2027-01-13T11:10:00Z'), posts.times)?.key,
    ).toBe('2027-01-13T12:00');
    expect(
      newYearSlots(SERBIAN, stories.times)
        .filter((slot) => slot.date >= '2027-01-13')
        .map((slot) => slot.key),
    ).toEqual(['2027-01-13T13:00', '2027-01-13T18:00', '2027-01-14T16:00']);
    expect(hasNewYearPostOn('2027-01-09', SERBIAN_EVE_START, posts.times)).toBe(
      true,
    );
    expect(hasNewYearPostOn('2027-01-08', SERBIAN_EVE_START, posts.times)).toBe(
      false,
    );
  });

  it('keeps its own events from 2 January, then nothing after the 14th', () => {
    const on = newYearSchedules({});
    expect(newYearReservation(new Date('2027-01-02T09:00:00Z'), on)).toEqual({
      from: SERBIAN_EVE_START,
      until: SERBIAN_DAY_END,
    });
    expect(
      newYearPostWindow(new Date('2027-01-05T19:00:00Z'), SERBIAN),
    ).toEqual({ from: SERBIAN_EVE_START, until: SERBIAN_DAY_END });
  });

  it('tells its night from its day, and counts down to it', () => {
    const part = (startsAt: string) => newYearPart({ startsAt });
    expect(part('2027-01-13T12:00:00Z')).toBe('matinee');
    expect(part('2027-01-13T21:00:00Z')).toBe('night');
    expect(part('2027-01-14T01:00:00Z')).toBe('night');
    expect(part('2027-01-14T18:00:00Z')).toBe('new-years-day');
    expect(
      themeOrder({ date: '2027-01-14', time: '13:00' }, 0, SERBIAN),
    ).toEqual(['new-years-day']);
    expect(
      themeOrder({ date: '2027-01-13', time: '12:00' }, 0, SERBIAN)[0],
    ).toBe('matinee');
    expect(newYearCountdown(new Date('2027-01-10T19:00:00Z'), SERBIAN)).toBe(
      '3 days to go',
    );
    expect(
      newYearDateRange(
        { from: SERBIAN_EVE_START, until: SERBIAN_DAY_END },
        SERBIAN,
      ),
    ).toBe('13 – 14 Jan');
    expect(
      newYearStoryDay('2027-01-13T21:00:00Z', 'en', 'serbian-new-year'),
    ).toBe('Serbian New Year');
    expect(
      newYearStoryDay('2027-01-14T18:00:00Z', 'sr', 'serbian-new-year'),
    ).toBe('14. januar');
    expect(
      newYearStoryDay('2027-01-13T21:00:00Z', 'ru', 'serbian-new-year'),
    ).toBe('Старый Новый год');
  });

  it('writes its captions with its own heading and hashtags', () => {
    const events = [
      event({ id: 'night', group: 'clubs', startsAt: '2027-01-13T21:00:00Z' }),
      event({ id: 'day', startsAt: '2027-01-14T18:00:00Z' }),
    ];
    const window = { from: SERBIAN_EVE_START, until: SERBIAN_DAY_END };
    const caption = buildNewYearCaption(events, {
      campaign: SERBIAN,
      window,
      at: new Date('2027-01-10T19:00:00Z'),
    });
    expect(caption.split('\n')[1]).toBe(
      'Serbian New Year in Belgrade 🎆 13-14 Jan, 3 days to go',
    );
    expect(caption.split('\n').at(-1)).toBe(
      '#belgrade #tulumapp #srpskanovagodina #beogradnocu',
    );
    const serbian = buildNewYearCaption(events, {
      campaign: SERBIAN,
      window,
      at: new Date('2027-01-10T19:00:00Z'),
      theme: 'club',
      language: 'sr',
    });
    expect(serbian.split('\n')[1]).toBe(
      'Srpska Nova u klubu 🪩 13-14. jan, još 3 dana',
    );
  });
});

describe('buildNewYearCaption', () => {
  const events = [
    event({
      id: 'mat',
      title: 'NYE Matinée',
      startsAt: '2026-12-31T12:00:00Z',
      instagramHandle: 'cheri.bar',
    }),
    event({
      id: 'night',
      title: '#Doček @ Hot Mess',
      group: 'clubs',
      startsAt: '2026-12-31T21:00:00Z',
      instagramHandle: 'hotmess',
    }),
    event({
      id: 'untimed',
      title: 'Doček u kafani',
      group: 'taverns',
      startsAt: '2026-12-30T23:00:00Z',
    }),
  ];
  const window = { from: EVE_START, until: NEW_YEARS_DAY_END };

  it('asks for a save or send, counts down, lists the events with their time and venue (untagged: the slides tag them), and adds four hashtags', () => {
    const caption = buildNewYearCaption(events, {
      campaign: CAMPAIGN,
      window,
      at: new Date('2026-12-29T19:00:00Z'),
    });
    const lines = caption.split('\n');

    // One ask, in sentence case: capitals read as shouting.
    expect(
      COPY.en.newYear.eveHooks.map((hook) => hook.replace('{year}', '2027')),
    ).toContain(lines[0]);
    expect(lines[0]).toMatch(/^[A-Z][a-z]/);
    expect(lines[1]).toBe(
      "New Year's Eve in Belgrade 🎆 31 Dec - 1 Jan, 2 days to go",
    );
    expect(caption).toContain(
      'Thu 31 Dec 13:00 - NYE Matinée at Venue mat\nThu 31 Dec 22:00 - Doček Hot Mess at Venue night\nThu 31 Dec - Doček u kafani at Venue untimed',
    );
    // No second ask (a question for the comments), and no link, which a
    // caption can't open.
    expect(caption).not.toContain('tulum-app.com');
    expect(caption).not.toContain('👇');
    expect(caption.split('\n').at(-1)).toBe(
      '#belgrade #tulumapp #novagodina #doceknovegodine',
    );
  });

  it('names its theme in the heading', () => {
    const caption = buildNewYearCaption(events, {
      campaign: CAMPAIGN,
      window,
      at: new Date('2026-12-05T19:00:00Z'),
      theme: 'club',
    });
    expect(caption.split('\n')[1]).toBe(
      "New Year's Eve: Club Edition 🪩 31 Dec - 1 Jan, 26 days to go",
    );
  });

  it('writes Serbian and Russian, themes too', () => {
    const serbian = buildNewYearCaption(events, {
      campaign: CAMPAIGN,
      window,
      at: new Date('2026-12-05T19:00:00Z'),
      theme: 'club',
      language: 'sr',
    });
    expect(serbian.split('\n')[1]).toBe(
      'Doček u klubu 🪩 31. dec - 1. jan, još 26 dana',
    );
    expect(serbian).toContain('Čet 31. dec 13:00 - NYE Matinée 📍 Venue mat');
    expect(serbian).toContain('Na Tulumu vidiš ko je na tvojoj žurci za doček');

    const russian = buildNewYearCaption(events.slice(0, 1), {
      campaign: CAMPAIGN,
      window: {
        from: new Date('2027-01-01T12:00:00Z'),
        until: NEW_YEARS_DAY_END,
      },
      at: new Date('2027-01-01T12:00:00Z'),
      language: 'ru',
    });
    expect(russian.split('\n').slice(0, 2)).toEqual([
      'Праздник продолжается 🥂',
      '1 января в Белграде 🥂 1 янв.',
    ]);
  });

  it('takes turns between asks by the hour, one of them naming the new year', () => {
    const hooks = [19, 20, 21].map(
      (hour) =>
        buildNewYearCaption(events, {
          campaign: CAMPAIGN,
          window,
          at: new Date(`2026-12-29T${hour}:00:00Z`),
        }).split('\n')[0],
    );
    expect(new Set(hooks).size).toBe(3);
    expect(hooks).toContain('Where are you ringing in 2027? 🎆');
  });

  it("calls it tonight on the eve, and New Year's Day after it", () => {
    const eve = buildNewYearCaption(events, {
      campaign: CAMPAIGN,
      window: {
        from: new Date('2026-12-31T10:00:00Z'),
        until: NEW_YEARS_DAY_END,
      },
      at: new Date('2026-12-31T10:00:00Z'),
    });
    expect(eve.split('\n')[1]).toBe(
      "New Year's Eve in Belgrade 🎆 31 Dec - 1 Jan, tonight",
    );

    const day = buildNewYearCaption(events.slice(0, 1), {
      campaign: CAMPAIGN,
      window: {
        from: new Date('2027-01-01T12:00:00Z'),
        until: NEW_YEARS_DAY_END,
      },
      at: new Date('2027-01-01T12:00:00Z'),
    });
    expect(day.split('\n').slice(0, 2)).toEqual([
      "The party isn't over 🥂",
      "New Year's Day in Belgrade 🥂 1 Jan",
    ]);
  });
});

/*
 * The whole campaign, slot by slot, over a set of events: what each run
 * would show with the default schedules and cooldowns.
 */
function simulate(
  events: readonly PostEvent[],
  { stories = true }: { stories?: boolean } = {},
) {
  const schedules = newYearSchedules({});
  const slots = [
    ...newYearSlots(CAMPAIGN, schedules.posts.times).map((slot) => ({
      ...slot,
      format: 'feed' as const,
    })),
    ...(stories
      ? newYearSlots(CAMPAIGN, schedules.stories.times).map((slot) => ({
          ...slot,
          format: 'story' as const,
        }))
      : []),
  ].sort(
    (a, b) =>
      a.at.getTime() - b.at.getTime() || a.format.localeCompare(b.format),
  );
  const promotions: NewYearPromotion[] = [];
  const random = seeded(7);
  const firstShown = new Map<string, string>();

  for (const slot of slots) {
    const window =
      slot.format === 'feed'
        ? newYearPostWindow(slot.at, CAMPAIGN)
        : newYearStoryWindow(slot.at, CAMPAIGN);
    const open = events.filter(
      (e) =>
        Date.parse(e.startsAt) >= window.from.getTime() &&
        Date.parse(e.startsAt) < window.until.getTime(),
    );
    const tiers = newYearTiers(
      open,
      promotions,
      slot.format,
      slot.at,
      CAMPAIGN,
      COOLDOWNS,
    );
    const picks =
      slot.format === 'feed'
        ? pickNewYearPost(tiers, slot.events, themeOrder(slot, 0, CAMPAIGN))
            .events
        : pickNewYearStories(tiers, slot.events, { random });
    for (const pick of picks) {
      promotions.push(shown(pick.id, slot.format, slot.at.toISOString()));
      if (!firstShown.has(pick.id)) firstShown.set(pick.id, slot.date);
    }
  }
  return { promotions, firstShown };
}

describe('the campaign as a whole', () => {
  it('covers 100 events with its carousels alone by 27 December', () => {
    // Twelve evenings to the 14th, then four a week.
    const events = newYearEvents(100);
    const { firstShown } = simulate(events, { stories: false });
    expect(firstShown.size).toBe(100);
    expect([...firstShown.values()].sort().at(-1)).toBe('2026-12-27');
  });

  it('shows every one of 100 events sooner with the stories, and repeats only after that', () => {
    const events = newYearEvents(100);
    const { promotions, firstShown } = simulate(events);
    const lastFirst = [...firstShown.values()].sort().at(-1) as string;
    expect(firstShown.size).toBe(100);
    expect(lastFirst < '2026-12-20').toBe(true);

    // No event is shown twice on a day, in either format.
    const perDay = new Set<string>();
    for (const promotion of promotions) {
      const key = `${promotion.eventId} ${calendarDateInZone(new Date(promotion.at), 'Europe/Belgrade')}`;
      expect(perDay.has(key)).toBe(false);
      perDay.add(key);
    }
    // The first repeat comes only once every event has been shown.
    const seen = new Set<string>();
    const firstRepeat = promotions.find((promotion) => {
      if (seen.has(promotion.eventId)) return true;
      seen.add(promotion.eventId);
      return false;
    });
    expect(firstRepeat).toBeDefined();
    expect(
      calendarDateInZone(new Date(firstRepeat!.at), 'Europe/Belgrade') >=
        lastFirst,
    ).toBe(true);
  });

  it('shows newly imported events in the next runs', () => {
    const early = newYearEvents(10);
    const late = newYearEvents(15).slice(10);
    const schedules = newYearSchedules({});
    const promotions = early.map((e) =>
      shown(e.id, 'feed', '2026-12-04T19:00:00Z'),
    );
    const slot = newYearSlots(CAMPAIGN, schedules.posts.times)[2];
    const tiers = newYearTiers(
      [...early, ...late],
      promotions,
      'feed',
      slot.at,
      CAMPAIGN,
      COOLDOWNS,
    );
    const pick = pickNewYearPost(tiers, slot.events, []);
    expect(pick.events.map((e) => e.id).sort()).toEqual(
      late.map((e) => e.id).sort(),
    );
  });
});
