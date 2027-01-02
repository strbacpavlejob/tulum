import { describe, expect, it } from '@jest/globals';
import {
  GROUP_VENUE_TYPES,
  PostEvent,
} from '../instagram-posts/instagram-post-rules';
import {
  buildReelCaption,
  buildTikTokCaption,
  CaptionEvent,
  ctaOptions,
  parseTimeOfDay,
  parseVideoSchedule,
  pickTemplate,
  pickVariation,
  pickVideoEvents,
  reelAsk,
  reelAskCard,
  retryDelayMinutes,
  sceneDay,
  themeEvents,
  themeOn,
  titleOptions,
  videoKey,
  videoSubtitle,
  videoWindow,
  withoutShownEvents,
} from './social-video-rules';

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'bars';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2026-12-04T20:00:00Z',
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

describe('the weekly schedule', () => {
  it('has a video on Monday, Wednesday and Friday', () => {
    const schedule = parseVideoSchedule(undefined);

    expect(
      [
        '2026-11-30',
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
        '2026-12-05',
        '2026-12-06',
      ].map((date) => themeOn(date, schedule)),
    ).toEqual(['week', null, 'bars', null, 'clubs', null, null]);
  });

  it('reads a custom schedule and leaves out what it cannot read', () => {
    const schedule = parseVideoSchedule('fri:clubs, sun:week, fri, xyz:food');

    expect(schedule.byWeekday).toEqual(
      new Map([
        [5, 'clubs'],
        [0, 'week'],
      ]),
    );
    expect(schedule.invalid).toEqual(['fri', 'xyz:food']);
  });

  it('turns the videos off with "off"', () => {
    expect(parseVideoSchedule('off').byWeekday.size).toBe(0);
  });

  it('reads times of day', () => {
    expect(parseTimeOfDay('9:05', '09:00')).toBe('09:05');
    expect(parseTimeOfDay('25:00', '09:00')).toBe('09:00');
    expect(parseTimeOfDay(undefined, '12:00')).toBe('12:00');
  });
});

describe('videoWindow', () => {
  it('covers the rest of the week from an hour after publishing', () => {
    // Tuesday 1 December, published at 12:00 Belgrade (11:00 UTC).
    const window = videoWindow('culture', '2026-12-01', '12:00');

    expect(window.publishAt.toISOString()).toBe('2026-12-01T11:00:00.000Z');
    expect(window.from.toISOString()).toBe('2026-12-01T12:00:00.000Z');
    // Monday 7 December, 00:00 in Belgrade.
    expect(window.until.toISOString()).toBe('2026-12-06T23:00:00.000Z');
    expect(window.lastDate).toBe('2026-12-06');
  });

  it("covers tonight's events until six the next morning", () => {
    const window = videoWindow('tonight', '2026-12-05', '12:00');

    expect(window.until.toISOString()).toBe('2026-12-06T05:00:00.000Z');
    expect(videoSubtitle('tonight', window)).toBe('Saturday 5 Dec');
  });

  it('names the days a week video covers', () => {
    expect(
      videoSubtitle('week', videoWindow('week', '2026-11-30', '12:00')),
    ).toBe('30 Nov – 6 Dec');
  });

  it('speaks Serbian and Russian', () => {
    const tonight = videoWindow('tonight', '2026-12-05', '12:00');
    const week = videoWindow('week', '2026-11-30', '12:00');
    const publishAt = new Date('2026-12-05T11:00:00Z');

    expect(videoSubtitle('tonight', tonight, 'sr')).toBe('Subota 5. dec');
    expect(videoSubtitle('tonight', tonight, 'ru')).toBe('Суббота 5 дек.');
    expect(videoSubtitle('week', week, 'sr')).toBe('30. nov – 6. dec');
    expect(sceneDay('tonight', '2026-12-05T21:00:00Z', publishAt, 'sr')).toBe(
      'Večeras',
    );
    expect(sceneDay('clubs', '2026-12-05T21:00:00Z', publishAt, 'ru')).toBe(
      'Сб, 5 дек.',
    );
    expect(titleOptions('tonight', 'sr')).toContain('Gde večeras');
    expect(ctaOptions('ru')).toContain('Находите события. Знакомьтесь.');
  });

  it("calls a tonight video's events by their evening", () => {
    const publishAt = new Date('2026-12-05T11:00:00Z');

    expect(sceneDay('tonight', '2026-12-05T21:00:00Z', publishAt)).toBe(
      'Tonight',
    );
    expect(sceneDay('clubs', '2026-12-05T21:00:00Z', publishAt)).toBe(
      'Sat 5 Dec',
    );
  });
});

describe('which events a video shows', () => {
  it("keeps the theme's groups and events with a title to show", () => {
    const events = [
      event({ id: 'bar' }),
      event({ id: 'tavern', group: 'taverns' }),
      event({ id: 'club', group: 'clubs' }),
      event({ id: 'emoji', title: '🎉🎉' }),
    ];

    expect(themeEvents(events, 'bars').map((e) => e.id)).toEqual([
      'bar',
      'tavern',
    ]);
    expect(themeEvents(events, 'tonight').map((e) => e.id)).toEqual([
      'bar',
      'tavern',
      'club',
    ]);
  });

  it('leaves out events earlier videos showed, and their titles', () => {
    const events = [
      event({ id: 'shown' }),
      event({ id: 'same-act', title: 'Event SHOWN' }),
      event({ id: 'new' }),
    ];
    const shown = [
      {
        theme: 'week' as const,
        events: [{ id: 'shown', title: 'Event shown' }],
      },
    ];

    expect(
      withoutShownEvents(events, shown, 'bars', ['tonight']).map((e) => e.id),
    ).toEqual(['new']);
  });

  it("lets tonight's video remind of events other videos showed", () => {
    const events = [event({ id: 'from-week' }), event({ id: 'from-tonight' })];
    const shown = [
      {
        theme: 'week' as const,
        events: [{ id: 'from-week', title: 'Event from-week' }],
      },
      {
        theme: 'tonight' as const,
        events: [{ id: 'from-tonight', title: 'Event from-tonight' }],
      },
    ];

    expect(
      withoutShownEvents(events, shown, 'tonight', ['tonight']).map(
        (e) => e.id,
      ),
    ).toEqual(['from-week']);
    expect(
      withoutShownEvents(events, shown, 'tonight', []).map((e) => e.id),
    ).toEqual([]);
  });

  it('picks events with their own picture first, one per venue and title', () => {
    const events = [
      event({ id: 'a', ownPicture: false }),
      event({ id: 'b' }),
      event({ id: 'c', venueId: 'venue-b' }),
      event({ id: 'd', title: 'Event b' }),
      event({ id: 'e', group: 'clubs' }),
    ];

    const picks = pickVideoEvents(events, 3, { random: () => 0 });

    expect(picks.map((e) => e.id).sort()).toEqual(['a', 'b', 'e']);
    expect(new Set(picks.map((e) => e.venueId)).size).toBe(3);
  });

  it('takes fewer events when fewer are open', () => {
    expect(pickVideoEvents([event({ id: 'only' })], 5)).toHaveLength(1);
  });
});

describe('titles, templates and calls to action', () => {
  it('never repeats the previous title when there is another', () => {
    const options = ['A', 'B', 'C'];
    for (const r of [0, 0.4, 0.99]) {
      expect(pickVariation(options, 'A', () => r)).not.toBe('A');
    }
    expect(pickVariation(['Only'], 'Only', () => 0)).toBe('Only');
  });

  it('gives each theme its template among the allowed ones', () => {
    expect(pickTemplate('clubs', '2026-12-04', ['night', 'pop'])).toBe('night');
    expect(pickTemplate('food', '2026-12-02', ['night', 'pop'])).toBe('pop');
    expect(pickTemplate('food', '2026-12-02', ['night'])).toBe('night');
  });
});

describe('captions', () => {
  const events: CaptionEvent[] = [
    {
      title: 'Techno #1 @night',
      venueName: 'Hangar',
      instagramHandle: 'hangar.bg',
      group: 'clubs',
      day: 'Fri 4 Dec',
    },
    {
      title: 'Jazz',
      venueName: 'Kafana',
      instagramHandle: null,
      group: 'taverns',
      day: 'Sat 5 Dec',
    },
  ];

  it('opens with its one ask, says what it shows in the words people search for, tags venues and ends with four hashtags', () => {
    const caption = buildReelCaption(
      'clubs',
      '2026-12-04',
      '4 – 6 Dec',
      events,
      null,
    );

    const lines = caption.split('\n');
    // In sentence case: capitals read as shouting.
    expect(lines[0]).toMatch(/^[A-Z][a-z]+ /);
    expect(lines[1]).toBe(
      'Clubs & nightlife in Belgrade this week: 2 picks (4-6 Dec)',
    );
    expect(caption).toContain('Fri 4 Dec - Techno 1 night at @hangar.bg');
    expect(caption).toContain('Sat 5 Dec - Jazz at Kafana');
    expect(caption.match(/#\w+/g)).toHaveLength(4);
    expect(caption).not.toContain('🎵');
    // One ask: no question for the comments, and no link.
    expect(caption).not.toContain('👇');
    expect(caption).not.toContain('tulum-app.com');
  });

  it('names the venues without tags when venue tags are off', () => {
    const caption = buildReelCaption(
      'clubs',
      '2026-12-04',
      '4 – 6 Dec',
      events,
      null,
      'en',
      false,
    );
    expect(caption).toContain('Fri 4 Dec - Techno 1 night at Hangar');
    expect(caption).not.toContain('@');
  });

  it("opens with the weekly posts' ask for the same events, and tonight's own", () => {
    expect(
      buildReelCaption('clubs', '2026-11-30', 'x', events, null).split('\n')[0],
    ).toBe('Send this to the friend who never leaves before 5 🪩');
    expect(
      buildReelCaption('tonight', '2026-11-30', 'x', events, null).split(
        '\n',
      )[0],
    ).toBe("Send this to the friend who asks what we're doing tonight 👀");
  });

  it('says the same ask on the card before the outro, a different one the next day', () => {
    for (const date of ['2026-11-30', '2026-12-01']) {
      expect(reelAsk('clubs', date, 'sr')).toBe(
        buildReelCaption('clubs', date, 'x', events, null, 'sr').split('\n')[0],
      );
    }
    expect(reelAsk('clubs', '2026-11-30')).not.toBe(
      reelAsk('clubs', '2026-12-01'),
    );
  });

  it('tags the city once, in the spelling its readers search for', () => {
    const tags = (language: 'en' | 'sr') =>
      buildReelCaption('week', '2026-11-30', 'x', events, null, language)
        .split('\n')
        .at(-1);
    expect(tags('en')).toBe('#belgrade #tulumapp #beogradnocu #gdeizaci');
    expect(tags('sr')).toMatch(/^#beograd #tulumapp /);
    expect(
      buildTikTokCaption('week', 'x', events, null).split('\n').at(-1),
    ).toBe('#beograd #belgrade #tulumapp #beogradnocu #gdeizaci #fyp');
  });

  it('credits the track when its license asks for it', () => {
    const credit = 'Night Drive by Someone (CC BY 4.0)';

    expect(
      buildReelCaption('week', '2026-11-30', '30 Nov – 6 Dec', events, credit),
    ).toContain(`🎵 ${credit}`);
    expect(
      buildTikTokCaption('week', '30 Nov – 6 Dec', events, credit),
    ).toContain(`🎵 ${credit}`);
  });

  it("drops event lines past Instagram's 2,200 characters", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      ...events[1],
      title: `A long event title number ${i} with plenty of words in it`,
    }));

    const caption = buildReelCaption('week', '2026-11-30', 'x', many, null);

    expect(caption.length).toBeLessThanOrEqual(2200);
    expect(caption).toContain("On Tulum you can see who's going");
  });

  it('writes the captions in Serbian, with a pin before each venue', () => {
    const serbian = events.map((event, i) => ({
      ...event,
      day: ['Pet 4. dec', 'Sub 5. dec'][i],
    }));
    const caption = buildReelCaption(
      'clubs',
      '2026-12-04',
      '4–6. dec',
      serbian,
      null,
      'sr',
    );

    expect(caption.split('\n')[1]).toBe(
      'Klubovi i noćni život u Beogradu ove nedelje: 2 događaja (4-6. dec)',
    );
    expect(caption).toContain('Pet 4. dec - Techno 1 night 📍 @hangar.bg');
    expect(caption).not.toContain('👇');
    expect(
      buildTikTokCaption('clubs', '4–6. dec', serbian, null, 'sr'),
    ).toContain('🍺 Sub 5. dec · Jazz 📍 Kafana');
  });

  it("opens the week's and tonight's with the words people search for", () => {
    const second = (theme: 'week' | 'tonight', language: 'en' | 'sr') =>
      buildReelCaption(theme, '2026-11-30', 'x', events, null, language).split(
        '\n',
      )[1];
    expect(second('week', 'en')).toBe(
      '2 things to do in Belgrade this week (x)',
    );
    expect(second('tonight', 'en')).toBe('Where to go tonight in Belgrade (x)');
    expect(second('tonight', 'sr')).toBe('Gde izaći večeras u Beogradu (x)');
  });

  it("puts the caption's ask on the card before the outro in six words or fewer", () => {
    expect(reelAskCard('clubs', '2026-11-30')).toBe('Send this to your crew');
    expect(reelAskCard('clubs', '2026-12-01')).toBe('Save this for later');
    expect(reelAsk('clubs', '2026-12-01')).toMatch(/^Save/);
    expect(reelAskCard('tonight', '2026-12-01', 'sr')).toBe(
      'Pošalji ovo ekipi',
    );
    expect(reelAskCard('week', '2026-12-01', 'ru')).toBe('Сохраните на потом');
    for (const language of ['en', 'sr', 'ru'] as const) {
      for (const date of ['2026-11-30', '2026-12-01', '2026-12-02']) {
        for (const theme of ['week', 'bars', 'tonight'] as const) {
          const card = reelAskCard(theme, date, language);
          expect(card.split(/\s+/).length).toBeLessThanOrEqual(6);
        }
      }
    }
  });

  it("doesn't @-tag on TikTok, where the venues' names are unknown", () => {
    const caption = buildTikTokCaption('clubs', '4 – 6 Dec', events, null);

    expect(caption).not.toContain('@hangar');
    expect(caption).toContain('Techno 1 night @ Hangar');
  });
});

describe('retries and keys', () => {
  it('waits longer after each failure, up to four hours', () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelayMinutes)).toEqual([
      30, 60, 120, 240, 240, 240,
    ]);
  });

  it("keys a day's scheduled video and a manual one apart", () => {
    expect(videoKey('2026-12-01')).toBe('video:2026-12-01');
    expect(videoKey('2026-12-01', 'abc')).toBe('video:2026-12-01:manual-abc');
  });
});
