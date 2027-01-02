import { describe, expect, it } from '@jest/globals';
import {
  instagramEnabled,
  venueTagsEnabled,
  buildCaption,
  DEFAULT_MAX_SLIDES,
  formatDateRange,
  formatDay,
  formatTime,
  GROUP_VENUE_TYPES,
  groupOfVenueType,
  isVenueType,
  maxSlides,
  parseSchedule,
  pickEvents,
  POST_KINDS,
  PostEvent,
  PostKind,
  postWindow,
  slideText,
  withoutPromoted,
} from './instagram-post-rules';

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'bars';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2026-11-27T19:00:00Z',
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

describe('parseSchedule', () => {
  it('uses the default schedule when the variable is unset', () => {
    const { byWeekday, invalid } = parseSchedule(undefined);
    expect([...byWeekday]).toEqual([
      [1, 'week'],
      [2, 'culture'],
      [3, 'food'],
      [4, 'bars'],
      [5, 'clubs'],
      [6, 'taverns'],
    ]);
    expect(invalid).toEqual([]);
  });

  it('posts nothing for "off" or an empty value', () => {
    expect(parseSchedule('off').byWeekday.size).toBe(0);
    expect(parseSchedule(' ').byWeekday.size).toBe(0);
  });

  it('reads days and kinds in any case, and reports the entries it leaves out', () => {
    const { byWeekday, invalid } = parseSchedule(
      'Sat:Week, sun:clubs, fri:parties, monday:bars, tue',
    );
    expect([...byWeekday]).toEqual([
      [6, 'week'],
      [0, 'clubs'],
    ]);
    expect(invalid).toEqual(['fri:parties', 'monday:bars', 'tue']);
  });
});

describe('maxSlides', () => {
  it('takes 6 to 20 slides and falls back to the default otherwise', () => {
    expect(maxSlides(undefined)).toBe(DEFAULT_MAX_SLIDES);
    expect(maxSlides('12')).toBe(12);
    expect(maxSlides('6')).toBe(6);
    // Too few for the cover, 3 events, the list and the closing slide.
    expect(maxSlides('5')).toBe(DEFAULT_MAX_SLIDES);
    expect(maxSlides('2')).toBe(DEFAULT_MAX_SLIDES);
    expect(maxSlides('21')).toBe(DEFAULT_MAX_SLIDES);
    expect(maxSlides('ten')).toBe(DEFAULT_MAX_SLIDES);
  });
});

describe('postWindow', () => {
  it('covers the rest of the week, until Monday 00:00 in Belgrade', () => {
    const now = new Date('2026-11-25T17:05:00Z');
    expect(postWindow(now)).toEqual({
      date: '2026-11-25',
      weekday: 3,
      lastDate: '2026-11-29',
      from: now,
      until: new Date('2026-11-29T23:00:00Z'),
    });
  });

  it('on a Monday, covers that whole week', () => {
    const window = postWindow(new Date('2026-11-30T17:05:00Z'));
    expect(window.weekday).toBe(1);
    expect(window.lastDate).toBe('2026-12-06');
    expect(window.until).toEqual(new Date('2026-12-06T23:00:00Z'));
  });

  it('on a Sunday, covers what is left of the day', () => {
    const window = postWindow(new Date('2026-11-29T17:05:00Z'));
    expect(window.lastDate).toBe('2026-11-29');
    expect(window.until).toEqual(new Date('2026-11-29T23:00:00Z'));
  });

  it("goes by Belgrade's date, not UTC's", () => {
    // 23:30 UTC on Sunday is Monday 00:30 in Belgrade.
    const window = postWindow(new Date('2026-11-29T23:30:00Z'));
    expect(window.date).toBe('2026-11-30');
    expect(window.weekday).toBe(1);
  });

  it('ends a week in summer time at midnight summer time', () => {
    // The clocks go forward on Sunday 28 March 2027.
    const window = postWindow(new Date('2027-03-24T17:05:00Z'));
    expect(window.until).toEqual(new Date('2027-03-28T22:00:00Z'));
  });
});

describe('venue types', () => {
  it('puts each venue type in its post', () => {
    expect(groupOfVenueType('bar')).toBe('bars');
    expect(groupOfVenueType('tavern')).toBe('taverns');
    expect(groupOfVenueType('club')).toBe('clubs');
    expect(groupOfVenueType('restaurant')).toBe('food');
    expect(groupOfVenueType('cafe')).toBe('food');
    expect(groupOfVenueType('event_venue')).toBe('culture');
  });

  it('knows which venues.venue_type values the posts show', () => {
    expect(isVenueType('tavern')).toBe(true);
    expect(isVenueType('event_venue')).toBe(true);
    expect(isVenueType('stadium')).toBe(false);
    expect(isVenueType(null)).toBe(false);
  });
});

describe('pickEvents', () => {
  it("shows one group's events, a venue and a title once each, in date order", () => {
    const events = [
      event({ id: 'a', startsAt: '2026-11-28T19:00:00Z', venueId: 'v1' }),
      event({ id: 'b', startsAt: '2026-11-26T19:00:00Z', venueId: 'v1' }),
      event({ id: 'c', startsAt: '2026-11-27T19:00:00Z', title: 'Jazz Night' }),
      event({
        id: 'd',
        startsAt: '2026-11-27T20:00:00Z',
        title: 'JAZZ night!',
      }),
      event({ id: 'e', startsAt: '2026-11-27T21:00:00Z', group: 'clubs' }),
    ];
    expect(pickEvents(events, 'bars', 8).map((e) => e.id)).toEqual(['b', 'c']);
  });

  it('takes the events more guests are going to first', () => {
    const events = [
      event({ id: 'quiet', startsAt: '2026-11-26T19:00:00Z' }),
      event({ id: 'busy', startsAt: '2026-11-29T19:00:00Z', guestCount: 12 }),
      event({ id: 'some', startsAt: '2026-11-28T19:00:00Z', guestCount: 3 }),
    ];
    expect(pickEvents(events, 'bars', 2).map((e) => e.id)).toEqual([
      'some',
      'busy',
    ]);
  });

  it("puts the venues with the most Instagram followers first, before guests, and each venue's event once", () => {
    const events = [
      event({ id: 'small', startsAt: '2026-11-26T19:00:00Z', guestCount: 40 }),
      event({
        id: 'big',
        startsAt: '2026-11-29T19:00:00Z',
        venueId: 'lafayette',
        venueFollowers: 112_322,
      }),
      event({
        id: 'big-again',
        startsAt: '2026-11-28T19:00:00Z',
        venueId: 'lafayette',
        venueFollowers: 112_322,
        guestCount: 5,
      }),
      event({
        id: 'middle',
        startsAt: '2026-11-27T19:00:00Z',
        venueFollowers: 4_800,
      }),
      event({ id: 'unknown', startsAt: '2026-11-28T20:00:00Z', guestCount: 9 }),
    ];
    // In date order.
    expect(pickEvents(events, 'bars', 3).map((e) => e.id)).toEqual([
      'small',
      'middle',
      'big-again',
    ]);
  });

  it('spreads the picks over the days while nobody has joined anything', () => {
    const events = [
      event({ id: 'thu-1', startsAt: '2026-11-26T18:00:00Z' }),
      event({ id: 'thu-2', startsAt: '2026-11-26T19:00:00Z' }),
      event({ id: 'thu-3', startsAt: '2026-11-26T20:00:00Z' }),
      event({ id: 'fri-1', startsAt: '2026-11-27T19:00:00Z' }),
      event({ id: 'sat-1', startsAt: '2026-11-28T19:00:00Z' }),
    ];
    expect(pickEvents(events, 'bars', 4).map((e) => e.id)).toEqual([
      'thu-1',
      'thu-2',
      'fri-1',
      'sat-1',
    ]);
  });

  it("takes the week's groups in turn, so the bars don't fill the post", () => {
    const events = [
      ...['1', '2', '3', '4', '5', '6'].map((n) =>
        event({ id: `bar-${n}`, group: 'bars' }),
      ),
      event({ id: 'club-1', group: 'clubs' }),
      event({ id: 'tavern-1', group: 'taverns' }),
      event({ id: 'culture-1', group: 'culture' }),
      event({ id: 'food-1', group: 'food' }),
      event({ id: 'food-2', group: 'food' }),
    ];
    const groups = pickEvents(events, 'week', 7).map((e) => e.group);
    expect(groups.filter((g) => g === 'bars')).toHaveLength(2);
    expect(groups.filter((g) => g === 'clubs')).toHaveLength(1);
    expect(groups.filter((g) => g === 'taverns')).toHaveLength(1);
    expect(groups.filter((g) => g === 'culture')).toHaveLength(1);
    expect(groups.filter((g) => g === 'food')).toHaveLength(2);
  });
});

describe('venueTagsEnabled', () => {
  it('tags venues only when INSTAGRAM_VENUE_TAGS says on', () => {
    for (const value of ['on', ' ON ', 'true', '1', 'yes']) {
      expect(venueTagsEnabled(value)).toBe(true);
    }
    for (const value of [undefined, '', 'off', 'false', '0', 'maybe']) {
      expect(venueTagsEnabled(value)).toBe(false);
    }
  });
});

describe('instagramEnabled', () => {
  it('runs the Instagram jobs unless INSTAGRAM_ENABLED says off', () => {
    for (const value of [undefined, '', 'true', 'on', 'yes', 'maybe']) {
      expect(instagramEnabled(value)).toBe(true);
    }
    for (const value of ['false', ' OFF ', '0', 'no']) {
      expect(instagramEnabled(value)).toBe(false);
    }
  });
});

describe('buildCaption', () => {
  // Thursday 26 November, 18:05 in Belgrade.
  const window = postWindow(new Date('2026-11-26T17:05:00Z'));

  it('asks for a send, lists the events with their venues, asks which one, says how Tulum works and adds hashtags', () => {
    const caption = buildCaption(
      'bars',
      [
        event({
          id: 'a',
          title: 'Jazz Night',
          startsAt: '2026-11-27T19:00:00Z',
          venueName: 'KPTM',
          instagramHandle: 'kptm.bar',
        }),
        event({
          id: 'b',
          title: 'Quiz',
          startsAt: '2026-11-28T19:00:00Z',
          venueName: 'Bar Central',
        }),
      ],
      window,
    );
    expect(caption).toBe(
      [
        'SEND THIS TO WHOEVER PICKS THE BAR 🍸',
        'Bars in Belgrade this week 🍸 26 – 29 Nov',
        '',
        '🍸 Fri 27 Nov · Jazz Night at KPTM',
        '🍸 Sat 28 Nov · Quiz at Bar Central',
        '',
        "Made it to the last slide? Tell us which one you're going to 👇",
        '',
        'Join an event on Tulum, check in when you get there and meet the people who are there too 👉 tulum-app.com',
        '',
        '#belgrade #tulumapp #belgradebars #gdeizaci #beogradnocu',
      ].join('\n'),
    );
  });

  it('gives the taverns their own heading, emoji and hashtags', () => {
    const caption = buildCaption(
      'taverns',
      [
        event({
          id: 'a',
          title: 'Tamburaši',
          group: 'taverns',
          venueName: 'Kafana ?',
          instagramHandle: 'kafana.question.mark',
        }),
      ],
      window,
    );
    expect(caption).toContain('Taverns in Belgrade this week 🍺 26 – 29 Nov');
    expect(caption).toContain('🍺 Fri 27 Nov · Tamburaši at Kafana ?');
    expect(caption).toContain('#tulumapp #kafana');
  });

  it('opens with another ask each day', () => {
    const openings = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']
      .map((date) => postWindow(new Date(`${date}T17:05:00Z`)))
      .map((day) => buildCaption('week', [event({ id: 'a' })], day))
      .map((caption) => caption.split('\n')[0]);
    expect(openings).toEqual([
      'SEND THIS TO WHOEVER PLANS YOUR WEEKEND 🗓️',
      'SAVE THIS FOR THE WEEK 📌',
      "SEND THIS TO THE FRIEND WHO SAYS THERE'S NOTHING ON 👀",
      'SEND THIS TO WHOEVER PLANS YOUR WEEKEND 🗓️',
    ]);
  });

  it("asks each kind's readers to send it to someone they can picture", () => {
    const opening = (kind: PostKind, date: string) =>
      buildCaption(
        kind,
        [event({ id: 'a' })],
        postWindow(new Date(`${date}T17:05:00Z`)),
      ).split('\n')[0];
    expect(opening('clubs', '2026-11-30')).toBe(
      'SEND THIS TO THE FRIEND WHO NEVER LEAVES BEFORE 5 🪩',
    );
    expect(opening('food', '2026-12-02')).toBe(
      'SEND THIS TO YOUR NEXT DATE ❤️',
    );
  });

  it('shows the ask and the heading before "more", in every kind and language', () => {
    for (const language of ['en', 'sr', 'ru'] as const) {
      for (const kind of POST_KINDS) {
        for (const date of ['2026-11-30', '2026-12-01', '2026-12-02']) {
          const caption = buildCaption(
            kind,
            [event({ id: 'a' })],
            postWindow(new Date(`${date}T17:05:00Z`)),
            language,
          );
          const [ask, heading] = caption.split('\n');
          // The feed shows about 125 characters before "more".
          expect(`${ask}\n${heading}`.length).toBeLessThanOrEqual(125);
        }
      }
    }
  });

  it('never asks for tags, which Instagram ranks down as bait', () => {
    for (const language of ['en', 'sr', 'ru'] as const) {
      const caption = buildCaption(
        'week',
        [event({ id: 'a' })],
        window,
        language,
      );
      expect(caption).not.toMatch(/\btag\b|označi s kim|отметьте, с кем/i);
    }
  });

  it("keeps the kind's own tag and moves the others along each Monday", () => {
    const tags = ['2026-11-30', '2026-12-06', '2026-12-07', '2026-12-14'].map(
      (date) =>
        buildCaption(
          'bars',
          [event({ id: 'a' })],
          postWindow(new Date(`${date}T17:05:00Z`)),
          'sr',
        )
          .split('\n')
          .at(-1),
    );
    expect(tags).toEqual([
      '#beograd #tulumapp #belgradebars #beogradnocu #belgradenightlife',
      '#beograd #tulumapp #belgradebars #beogradnocu #belgradenightlife',
      '#beograd #tulumapp #belgradebars #belgradenightlife #gdeizaci',
      '#beograd #tulumapp #belgradebars #gdeizaci #beogradnocu',
    ]);
  });

  it('has at most 5 hashtags, the most Instagram allows, in every post', () => {
    for (const kind of POST_KINDS) {
      const caption = buildCaption(kind, [event({ id: 'a' })], window);
      expect(caption.match(/#\S+/g)).toHaveLength(5);
    }
  });

  it("tags nobody: drops a title's own @ and #, and names the venue, which its slide tags", () => {
    const caption = buildCaption(
      'week',
      [
        event({
          id: 'a',
          title: 'Night with @dj_x #party',
          venueName: '@venue',
          instagramHandle: 'venue',
        }),
      ],
      window,
    );
    expect(caption).toContain('Night with dj_x party at venue');
    expect(caption).not.toContain('@');
  });

  it('writes Serbian and Russian, with a pin before each venue', () => {
    const events = [
      event({
        id: 'a',
        title: 'Jazz Night',
        startsAt: '2026-11-27T19:00:00Z',
        venueName: 'KPTM',
        instagramHandle: 'kptm.bar',
      }),
    ];
    expect(buildCaption('bars', events, window, 'sr')).toBe(
      [
        'POŠALJI ONOM KO BIRA BAR 🍸',
        'Barovi u Beogradu ove nedelje 🍸 26–29. nov',
        '',
        '🍸 Pet 27. nov · Jazz Night 📍 KPTM',
        '',
        'Kraj liste! Napiši u komentaru gde ideš 👇',
        '',
        'Pridruži se događaju na Tulumu, potvrdi dolazak kad stigneš i upoznaj ljude koji su tu 👉 tulum-app.com',
        '',
        '#beograd #tulumapp #belgradebars #gdeizaci #beogradnocu',
      ].join('\n'),
    );
    const russian = buildCaption('week', events, window, 'ru');
    expect(russian.split('\n').slice(0, 4)).toEqual([
      'ОТПРАВЬТЕ ТОМУ, КТО ГОВОРИТ, ЧТО ПОЙТИ НЕКУДА 👀',
      'На этой неделе в Белграде ✨ 26–29 нояб.',
      '',
      '🍸 Пт, 27 нояб. · Jazz Night 📍 KPTM',
    ]);
  });

  it("keeps within Instagram's 2,200 characters and 5 hashtags, with no tags", () => {
    const events = Array.from({ length: 30 }, (_, i) =>
      event({
        id: `e${i}`,
        title: 'A very long title '.repeat(10),
        instagramHandle: `venue_${i}`,
      }),
    );
    const caption = buildCaption('week', events, window);
    expect(caption.length).toBeLessThanOrEqual(2_200);
    expect((caption.match(/@/g) ?? []).length).toBe(0);
    expect((caption.match(/#/g) ?? []).length).toBeLessThanOrEqual(5);
    expect(caption).toContain('tulum-app.com');
  });
});

describe('dates and text on the slides', () => {
  it('names the days a post covers', () => {
    expect(formatDateRange(postWindow(new Date('2026-11-26T17:05:00Z')))).toBe(
      '26 – 29 Nov',
    );
    expect(formatDateRange(postWindow(new Date('2026-11-30T17:05:00Z')))).toBe(
      '30 Nov – 6 Dec',
    );
    expect(formatDateRange(postWindow(new Date('2026-11-29T17:05:00Z')))).toBe(
      '29 Nov',
    );
  });

  it('names the days in Serbian and Russian', () => {
    const days = ['2026-11-26', '2026-11-30', '2026-11-29'].map((date) =>
      postWindow(new Date(`${date}T17:05:00Z`)),
    );
    expect(days.map((day) => formatDateRange(day, 'sr'))).toEqual([
      '26–29. nov',
      '30. nov – 6. dec',
      '29. nov',
    ]);
    expect(days.map((day) => formatDateRange(day, 'ru'))).toEqual([
      '26–29 нояб.',
      '30 нояб. – 6 дек.',
      '29 нояб.',
    ]);
    expect(formatDay('2026-12-04T21:00:00Z', 'sr')).toBe('Pet 4. dec');
    expect(formatDay('2026-12-04T21:00:00Z', 'ru')).toBe('Пт, 4 дек.');
  });

  it("shows an event's day and time in Belgrade", () => {
    expect(formatDay('2026-12-04T21:00:00Z')).toBe('Fri 4 Dec');
    expect(formatTime('2026-12-04T21:00:00Z')).toBe('22:00');
    expect(formatTime('2027-07-02T20:00:00Z')).toBe('22:00');
  });

  it('leaves out emoji and flags, which the font lacks, and keeps every alphabet', () => {
    expect(slideText('🎉 Đorđe & Београд ✨ 🇿🇦\n  night ❤️‍🔥')).toBe(
      'Đorđe & Београд night',
    );
  });

  it('turns fancy letters, which the font lacks, into plain ones', () => {
    expect(slideText('𝐓𝐫𝐚𝐧𝐳𝐢𝐭 Bar · 𝘒𝘭𝘶𝘣 ⓇⒺⓍ Ｎｏ１')).toBe(
      'Tranzit Bar · Klub REX No1',
    );
  });
});

describe('withoutPromoted', () => {
  it('leaves out promoted events, and others with a promoted title', () => {
    const events = [
      event({ id: 'a' }),
      event({ id: 'b', title: 'Jazz Night 🎷' }),
      event({ id: 'c' }),
      event({ id: 'd', title: '🎉' }),
    ];

    expect(
      withoutPromoted(events, [
        { eventId: 'a', title: 'Event a' },
        { eventId: 'elsewhere', title: 'JAZZ night' },
        // A title of emoji alone leaves out nothing else.
        { eventId: 'emoji', title: '🎶' },
      ]).map((e) => e.id),
    ).toEqual(['c', 'd']);
  });

  it('tells Cyrillic titles apart, and leaves out one promoted elsewhere', () => {
    const events = [
      event({ id: 'a', title: 'Горан Вандерас' }),
      event({ id: 'b', title: 'Здравко Чолић' }),
      event({ id: 'c', title: 'горан  вандерас' }),
    ];

    expect(
      withoutPromoted(events, [
        { eventId: 'elsewhere', title: 'Горан Вандерас' },
      ]).map((e) => e.id),
    ).toEqual(['b']);
    // Two acts in Cyrillic fit one post.
    expect(pickEvents(events.slice(0, 2), 'bars', 8)).toHaveLength(2);
  });
});
