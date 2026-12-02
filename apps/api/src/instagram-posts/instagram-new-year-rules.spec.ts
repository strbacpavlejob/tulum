import { describe, expect, it } from '@jest/globals';
import {
  buildNewYearCaption,
  DEFAULT_NEW_YEAR_POSTS,
  DEFAULT_NEW_YEAR_STORIES,
  dueNewYearSlot,
  KEPT_FOR_THE_EVE,
  newYearCampaign,
  newYearCountdown,
  newYearDateRange,
  newYearPart,
  newYearPostWindow,
  newYearReservation,
  newYearSchedules,
  newYearStoryDay,
  newYearStoryEvents,
  newYearStoryWindow,
  nextNewYearSlot,
  parseNewYearSchedule,
  usableEvents,
  withoutReserved,
} from './instagram-new-year-rules';
import {
  GROUP_VENUE_TYPES,
  pickEvents,
  PostEvent,
} from './instagram-post-rules';

// In December Belgrade is an hour ahead of UTC.
const EVE_START = new Date('2026-12-30T23:00:00Z');
const NEW_YEARS_DAY_END = new Date('2027-01-01T23:00:00Z');
const CAMPAIGN = newYearCampaign(new Date('2026-12-02T12:00:00Z'));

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

describe('newYearCampaign', () => {
  it("covers New Year's Eve and Day in Belgrade, from December on", () => {
    expect(CAMPAIGN).toEqual({
      year: 2026,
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
});

describe('parseNewYearSchedule', () => {
  it('posts and tells stories more often as the night comes closer', () => {
    const posts = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_POSTS);
    expect(posts.invalid).toEqual([]);
    expect(posts.times).toEqual([
      { day: -13, time: '20:00' },
      { day: -10, time: '20:00' },
      { day: -7, time: '20:00' },
      { day: -4, time: '20:00' },
      { day: -2, time: '20:00' },
      { day: -1, time: '20:00' },
      { day: 0, time: '11:00' },
      { day: 1, time: '13:00' },
    ]);

    const stories = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_STORIES);
    expect(stories.invalid).toEqual([]);
    const perDay = new Map<number, number>();
    for (const { day } of stories.times) {
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
    expect(perDay.get(-10)).toBe(1);
    expect(perDay.get(-1)).toBe(3);
    expect(perDay.get(0)).toBe(4);
    expect(perDay.get(1)).toBe(2);
    expect(stories.times).toHaveLength(22);
  });

  it('reads lists, ranges across the new year and times in any order, without repeats', () => {
    expect(
      parseNewYearSchedule(
        '12-31@16:00, 11:00; 12-30..01-01@9:30; 12-31@11:00',
        '',
      ),
    ).toEqual({
      times: [
        { day: -1, time: '09:30' },
        { day: 0, time: '09:30' },
        { day: 0, time: '11:00' },
        { day: 0, time: '16:00' },
        { day: 1, time: '09:30' },
      ],
      invalid: [],
    });
  });

  it('reports the entries it leaves out', () => {
    expect(
      parseNewYearSchedule(
        '12-30..12-28@20:00; 11-30@20:00; 12-31@25:00; 12-31; 01-02@10:00; 12-29@20:00',
        '',
      ),
    ).toEqual({
      times: [{ day: -2, time: '20:00' }],
      invalid: [
        '12-30..12-28@20:00',
        '11-30@20:00',
        '12-31@25:00',
        '12-31',
        '01-02@10:00',
      ],
    });
  });

  it('has no times for "off" or an empty value', () => {
    expect(parseNewYearSchedule('off', DEFAULT_NEW_YEAR_POSTS).times).toEqual(
      [],
    );
    expect(parseNewYearSchedule(' ', DEFAULT_NEW_YEAR_POSTS).times).toEqual([]);
  });

  it('reads the environment, and how many stories a run shows', () => {
    expect(
      newYearSchedules({ INSTAGRAM_NEW_YEAR_POSTS: 'off' }).posts.times,
    ).toEqual([]);
    expect(newYearSchedules({}).stories.times).toHaveLength(22);
    expect(newYearStoryEvents(undefined)).toEqual({ min: 3, max: 3 });
    expect(newYearStoryEvents('2-4')).toEqual({ min: 2, max: 4 });
  });
});

describe('the slots', () => {
  const posts = parseNewYearSchedule(undefined, DEFAULT_NEW_YEAR_POSTS).times;

  it('runs a slot from its time until 45 minutes after, Belgrade time', () => {
    expect(
      dueNewYearSlot(new Date('2026-12-18T19:20:00Z'), posts),
    ).toMatchObject({
      key: '2026-12-18T20:00',
      at: new Date('2026-12-18T19:00:00Z'),
    });
    expect(dueNewYearSlot(new Date('2026-12-18T18:55:00Z'), posts)).toBeNull();
    expect(dueNewYearSlot(new Date('2026-12-18T19:45:00Z'), posts)).toBeNull();
    // New Year's Day still belongs to the campaign of the night before.
    expect(dueNewYearSlot(new Date('2027-01-01T12:10:00Z'), posts)?.key).toBe(
      '2027-01-01T13:00',
    );
  });

  it('knows the next slot, until the last has passed', () => {
    expect(nextNewYearSlot(new Date('2026-12-02T12:00:00Z'), posts)?.key).toBe(
      '2026-12-18T20:00',
    );
    expect(nextNewYearSlot(new Date('2026-12-31T09:00:00Z'), posts)?.key).toBe(
      '2026-12-31T11:00',
    );
    expect(nextNewYearSlot(new Date('2027-01-01T13:00:00Z'), posts)).toBeNull();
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
    expect(newYearReservation(new Date('2027-01-02T09:00:00Z'), on)).toBe(null);
  });
});

describe('what a run shows', () => {
  it("shows the events still to come on New Year's Eve and Day", () => {
    expect(
      newYearPostWindow(new Date('2026-12-29T19:00:00Z'), CAMPAIGN),
    ).toEqual({ from: EVE_START, until: NEW_YEARS_DAY_END });
    const eveMorning = new Date('2026-12-31T10:00:00Z');
    expect(newYearPostWindow(eveMorning, CAMPAIGN).from).toEqual(eveMorning);
    // A story's event starts an hour or more after it.
    expect(newYearStoryWindow(eveMorning, CAMPAIGN)).toEqual({
      from: new Date('2026-12-31T11:00:00Z'),
      until: NEW_YEARS_DAY_END,
    });
  });

  it('leaves some events to the eve until it comes', () => {
    const day = (date: string) => new Date(`${date}T12:00:00Z`);
    expect(usableEvents(20, day('2026-12-30'), CAMPAIGN)).toBe(
      20 - KEPT_FOR_THE_EVE,
    );
    expect(usableEvents(5, day('2026-12-30'), CAMPAIGN)).toBe(0);
    expect(usableEvents(20, day('2026-12-31'), CAMPAIGN)).toBe(20);
    expect(usableEvents(20, day('2027-01-01'), CAMPAIGN)).toBe(20);
  });

  it('counts the days down to the eve', () => {
    expect(newYearCountdown(new Date('2026-12-18T19:00:00Z'), CAMPAIGN)).toBe(
      '13 days to go',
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

  it('names the days it covers', () => {
    const range = (from: string) =>
      newYearDateRange(
        { from: new Date(from), until: NEW_YEARS_DAY_END },
        CAMPAIGN,
      );
    expect(range('2026-12-30T23:00:00Z')).toBe('31 Dec – 1 Jan');
    expect(range('2027-01-01T11:00:00Z')).toBe('1 Jan');
  });

  it("tells the eve's matinées and night from New Year's Day", () => {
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
  });

  it('spreads a post over the matinées, the night and New Year’s Day', () => {
    const events = [
      event({ id: 'mat-1', startsAt: '2026-12-31T11:00:00Z' }),
      event({ id: 'mat-2', startsAt: '2026-12-31T12:00:00Z' }),
      event({ id: 'mat-3', startsAt: '2026-12-31T13:00:00Z' }),
      event({ id: 'mat-4', startsAt: '2026-12-31T14:00:00Z' }),
      event({ id: 'night-1', startsAt: '2026-12-31T21:00:00Z' }),
      event({ id: 'night-2', startsAt: '2026-12-31T22:00:00Z' }),
      event({ id: 'day-1', startsAt: '2027-01-01T18:00:00Z' }),
    ];
    const parts = pickEvents(events, 'bars', 4, newYearPart).map((e) =>
      newYearPart(e),
    );
    expect(parts).toEqual(['matinee', 'matinee', 'night', 'new-years-day']);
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

  it('asks for a save or send, counts down, lists the events with their time and venue, and adds five hashtags', () => {
    const caption = buildNewYearCaption(events, {
      campaign: CAMPAIGN,
      window,
      at: new Date('2026-12-29T19:00:00Z'),
    });
    const lines = caption.split('\n');

    expect(lines[0]).toMatch(/^[A-Z' ?0-9]+ \S+$/u);
    expect(lines[1]).toBe(
      "New Year's Eve in Belgrade 🎆 31 Dec – 1 Jan · 2 days to go",
    );
    expect(caption).toContain(
      '🍸 Thu 31 Dec 13:00 · NYE Matinée at @cheri.bar\n🪩 Thu 31 Dec 22:00 · Doček Hot Mess at @hotmess\n🍺 Thu 31 Dec · Doček u kafani at Venue untimed',
    );
    expect(caption).toContain('tulum-app.com');
    expect(caption.split('\n').at(-1)).toBe(
      '#beograd #belgrade #tulumapp #novagodina #doceknovegodine',
    );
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
    expect(hooks).toContain('WHERE ARE YOU RINGING IN 2027? 🎆');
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
      "New Year's Eve in Belgrade 🎆 31 Dec – 1 Jan · tonight",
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
      "THE PARTY ISN'T OVER 🥂",
      "New Year's Day in Belgrade 🥂 1 Jan",
    ]);
  });
});
