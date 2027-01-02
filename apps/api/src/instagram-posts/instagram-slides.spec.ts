import { describe, expect, it } from '@jest/globals';
import sharp from 'sharp';
import { COPY, InstagramLanguage } from './instagram-copy';
import { EventGroup, PostEvent, VenueType } from './instagram-post-rules';
import {
  coverHeading,
  MAX_RECAP_EVENTS,
  renderSlide,
  renderStory,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  slideAltText,
  STORY_HEIGHT,
  STORY_WIDTH,
} from './instagram-slides';

/* Instagram takes JPEGs in sRGB, up to 8 MB and 1440 px wide, from 4:5 to
 * 1.91:1. */
async function expectInstagramJpeg(jpeg: Buffer) {
  const metadata = await sharp(jpeg).metadata();
  expect(metadata).toMatchObject({
    format: 'jpeg',
    width: SLIDE_WIDTH,
    height: SLIDE_HEIGHT,
    space: 'srgb',
  });
  expect(jpeg.length).toBeLessThan(8 * 1024 * 1024);
}

describe('renderSlide', () => {
  it('draws the cover, an event and the closing slide', async () => {
    const picture = await sharp({
      create: { width: 500, height: 375, channels: 3, background: '#3355aa' },
    })
      .webp()
      .toBuffer();

    await expectInstagramJpeg(
      await renderSlide(
        {
          type: 'cover',
          kind: 'week',
          dateRange: '30 Nov – 6 Dec',
          eventCount: 8,
          groups: ['clubs', 'bars', 'taverns', 'culture', 'food'],
        },
        { number: 1, total: 3 },
      ),
    );
    await expectInstagramJpeg(
      await renderSlide(
        {
          type: 'event',
          event: {
            id: 'e1',
            title: '🎉 Đorđe Balašević tribute – Београд ноћ ✨',
            startsAt: '2026-12-04T21:00:00Z',
            pictureUrl: 'https://img.tulum-app.com/event-images/e1.webp',
            venueId: 'v1',
            venueName: 'Народно позориште у Београду',
            venueType: 'event_venue',
            group: 'culture',
            instagramHandle: null,
            guestCount: 3,
          },
          picture,
        },
        { number: 2, total: 3 },
      ),
    );
    await expectInstagramJpeg(
      await renderSlide({ type: 'closing' }, { number: 3, total: 3 }),
    );
  }, 60_000);

  it("draws the weekly overview's list, with Cyrillic and long names, and its closing slide", async () => {
    const event = (id: string, title: string, startsAt: string): PostEvent => ({
      id,
      title,
      startsAt,
      pictureUrl: '',
      venueId: 'v1',
      venueName: 'Народно позориште у Београду',
      venueType: 'event_venue',
      group: 'culture',
      instagramHandle: null,
      guestCount: 0,
    });
    for (const language of ['en', 'sr', 'ru'] as const) {
      await expectInstagramJpeg(
        await renderSlide(
          {
            type: 'venue-list',
            heading: 'This week in Belgrade 4 – 10 Jan',
            venues: [
              {
                venueId: 'v1',
                venueName: 'Народно позориште у Београду',
                venueType: 'event_venue',
                group: 'culture',
                events: [
                  event(
                    'e1',
                    '🎉 Đorđe Balašević tribute – Београд ноћ ✨',
                    '2027-01-04T19:00:00Z',
                  ),
                  event(
                    'e2',
                    'A very long title '.repeat(6),
                    '2027-01-05T23:00:00Z',
                  ),
                ],
                hidden: 4,
              },
            ],
          },
          { number: 2, total: 3 },
          'standard',
          language,
        ),
      );
      await expectInstagramJpeg(
        await renderSlide(
          { type: 'overview-closing', more: 21 },
          { number: 3, total: 3 },
          'standard',
          language,
        ),
      );
    }
  }, 60_000);

  it.each<[VenueType, EventGroup]>([
    ['bar', 'bars'],
    ['tavern', 'taverns'],
    ['club', 'clubs'],
    ['restaurant', 'food'],
    ['cafe', 'food'],
    ['event_venue', 'culture'],
  ])(
    "draws a %s's event with its capybara",
    async (venueType, group) => {
      const picture = await sharp({
        create: { width: 500, height: 375, channels: 3, background: '#aa5533' },
      })
        .webp()
        .toBuffer();
      await expectInstagramJpeg(
        await renderSlide(
          {
            type: 'event',
            event: {
              id: `e-${venueType}`,
              title: 'Friday night',
              startsAt: '2026-12-04T21:00:00Z',
              pictureUrl: `https://img.tulum-app.com/event-images/e-${venueType}.webp`,
              venueId: `v-${venueType}`,
              venueName: 'Venue',
              venueType,
              group,
              instagramHandle: null,
              guestCount: 0,
            },
            picture,
          },
          { number: 2, total: 4 },
        ),
      );
    },
    30_000,
  );

  it.each<EventGroup>(['bars', 'taverns', 'clubs', 'food', 'culture'])(
    "draws the %s post's cover",
    async (kind) => {
      await expectInstagramJpeg(
        await renderSlide(
          {
            type: 'cover',
            kind,
            dateRange: '2 – 6 Dec',
            eventCount: 5,
            groups: [kind],
          },
          { number: 1, total: 7 },
        ),
      );
    },
    30_000,
  );
});

describe('renderStory', () => {
  it.each<[VenueType, EventGroup, string]>([
    ['club', 'clubs', 'SEVENGILL, URSTAAT, FRAKHTAL'],
    ['event_venue', 'culture', '🎉 Đorđe Balašević tribute – Београд ноћ ✨'],
  ])(
    "draws a %s's event as a 9:16 story",
    async (venueType, group, title) => {
      const picture = await sharp({
        create: { width: 500, height: 375, channels: 3, background: '#55aa33' },
      })
        .webp()
        .toBuffer();

      const jpeg = await renderStory({
        event: {
          id: `e-${venueType}`,
          title,
          startsAt: '2026-11-28T19:00:00Z',
          pictureUrl: `https://img.tulum-app.com/event-images/e-${venueType}.webp`,
          venueId: `v-${venueType}`,
          venueName: 'Fabrika Alternativne Kulturne Scene',
          venueType,
          group,
          instagramHandle: null,
          guestCount: 0,
        },
        picture,
        day: 'Tomorrow',
      });

      // Instagram recommends 9:16 for stories: JPEG, sRGB, up to 8 MB.
      const metadata = await sharp(jpeg).metadata();
      expect(metadata).toMatchObject({
        format: 'jpeg',
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        space: 'srgb',
      });
      expect(jpeg.length).toBeLessThan(8 * 1024 * 1024);
    },
    30_000,
  );
});

describe('the New Year look', () => {
  const picture = () =>
    sharp({
      create: { width: 500, height: 375, channels: 3, background: '#7a2a5a' },
    })
      .webp()
      .toBuffer();

  it('draws the campaign’s covers, an event and its closing slide', async () => {
    for (const newYearsDay of [false, true]) {
      await expectInstagramJpeg(
        await renderSlide(
          {
            type: 'new-year-cover',
            occasion: 'new-year',
            year: 2027,
            newYearsDay,
            // The longest theme's name, on one line.
            theme: newYearsDay ? null : "Last-Minute New Year's Eve Plans",
            dateRange: newYearsDay ? '1 Jan' : '31 Dec – 1 Jan',
            countdown: newYearsDay ? null : '13 days to go',
            eventCount: 8,
            groups: ['clubs', 'bars', 'taverns', 'culture', 'food'],
          },
          { number: 1, total: 10 },
          'new-year',
        ),
      );
    }
    await expectInstagramJpeg(
      await renderSlide(
        {
          type: 'event',
          event: {
            id: 'nye',
            title: 'Novogodišnji doček',
            startsAt: '2026-12-31T21:00:00Z',
            pictureUrl: 'https://img.tulum-app.com/event-images/nye.webp',
            venueId: 'v-nye',
            venueName: 'Hot Mess',
            venueType: 'club',
            group: 'clubs',
            instagramHandle: null,
            guestCount: 0,
          },
          picture: await picture(),
        },
        { number: 2, total: 10 },
        'new-year',
      ),
    );
    await expectInstagramJpeg(
      await renderSlide(
        { type: 'new-year-closing' },
        { number: 10, total: 10 },
        'new-year',
      ),
    );
  }, 60_000);

  it('draws a campaign story', async () => {
    const jpeg = await renderStory(
      {
        event: {
          id: 'nye-story',
          title: 'Doček Nove godine uz Gorana Vanderasa',
          startsAt: '2026-12-31T21:00:00Z',
          pictureUrl: 'https://img.tulum-app.com/event-images/nye-story.webp',
          venueId: 'v-tavern',
          venueName: 'Kafana Pavle Korčagin',
          venueType: 'tavern',
          group: 'taverns',
          instagramHandle: null,
          guestCount: 0,
        },
        picture: await picture(),
        day: "New Year's Eve",
      },
      'new-year',
    );
    const metadata = await sharp(jpeg).metadata();
    expect(metadata).toMatchObject({
      format: 'jpeg',
      width: STORY_WIDTH,
      height: STORY_HEIGHT,
      space: 'srgb',
    });
  }, 30_000);
});

describe('the slides in Serbian and Russian', () => {
  const event: PostEvent = {
    id: 'sr',
    title: 'Doček Nove godine uz Gorana Vanderasa',
    startsAt: '2026-12-31T21:00:00Z',
    pictureUrl: 'https://img.tulum-app.com/event-images/sr.webp',
    venueId: 'v-sr',
    venueName: 'Kafana Pavle Korčagin',
    venueType: 'tavern',
    group: 'taverns',
    instagramHandle: null,
    guestCount: 0,
  };

  it.each<InstagramLanguage>(['sr', 'ru'])(
    'draws every kind of slide and story in %s',
    async (language) => {
      const picture = await sharp({
        create: { width: 500, height: 375, channels: 3, background: '#3355aa' },
      })
        .webp()
        .toBuffer();
      const page = { number: 1, total: 10 };
      const groups: EventGroup[] = ['clubs', 'bars', 'taverns', 'culture'];
      for (const kind of ['week', 'clubs'] as const) {
        await expectInstagramJpeg(
          await renderSlide(
            {
              type: 'cover',
              kind,
              dateRange: '30. nov – 6. dec',
              eventCount: 8,
              groups: [...groups, 'food'],
            },
            page,
            'standard',
            language,
          ),
        );
      }
      await expectInstagramJpeg(
        await renderSlide({ type: 'closing' }, page, 'standard', language),
      );
      const listed = Array.from({ length: MAX_RECAP_EVENTS }, (_, i) => ({
        ...event,
        id: `listed-${i}`,
        group: groups[i % groups.length],
      }));
      for (const [look, events] of [
        ['standard', listed],
        ['new-year', listed.slice(0, 3)],
      ] as const) {
        await expectInstagramJpeg(
          await renderSlide(
            {
              type: 'recap',
              heading: 'Doček u klubu 31. dec',
              events: [...events],
            },
            page,
            look,
            language,
          ),
        );
      }
      await expectInstagramJpeg(
        await renderSlide(
          {
            type: 'new-year-cover',
            occasion: 'new-year',
            year: 2027,
            newYearsDay: false,
            theme: COPY[language].newYear.themes['last-minute'],
            dateRange: '31. dec – 1. jan',
            countdown: COPY[language].newYear.daysToGo(28),
            eventCount: 5,
            groups,
          },
          page,
          'new-year',
          language,
        ),
      );
      await expectInstagramJpeg(
        await renderSlide(
          { type: 'new-year-closing' },
          page,
          'new-year',
          language,
        ),
      );
      const story = await renderStory(
        { event, picture, day: COPY[language].newYear.eve },
        'new-year',
        language,
      );
      expect(await sharp(story).metadata()).toMatchObject({
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
      });
    },
    60_000,
  );
});

describe('slideAltText', () => {
  const event: PostEvent = {
    id: 'e1',
    title: '🎉 Jazz night ✨',
    startsAt: '2026-12-04T21:00:00Z',
    pictureUrl: 'https://img.tulum-app.com/event-images/e1.webp',
    venueId: 'v1',
    venueName: 'Bitef Art Cafe',
    venueType: 'bar',
    group: 'bars',
    instagramHandle: 'bitefartcafe',
    guestCount: 0,
  };
  const picture = Buffer.alloc(0);

  it("says what each slide shows, in the caption's words, without emoji", () => {
    expect(
      slideAltText({
        type: 'cover',
        kind: 'bars',
        dateRange: '30 Nov – 6 Dec',
        eventCount: 8,
        groups: ['bars'],
      }),
    ).toBe('Bars in Belgrade this week 30 Nov – 6 Dec: 8 picks');
    expect(slideAltText({ type: 'event', event, picture })).toBe(
      'Jazz night, Fri 4 Dec 22:00, Bitef Art Cafe',
    );
    expect(slideAltText({ type: 'closing' })).toBe(
      'Discover events. Meet people. Find your vibe. tulum-app.com',
    );
  });

  it("lists the overview's venues and their events, and counts the rest", () => {
    expect(
      slideAltText({
        type: 'venue-list',
        heading: 'This week in Belgrade 30 Nov – 6 Dec',
        venues: [
          {
            venueId: 'v1',
            venueName: 'Bitef Art Cafe',
            venueType: 'bar',
            group: 'bars',
            events: [event],
            hidden: 0,
          },
        ],
      }),
    ).toBe(
      'This week in Belgrade 30 Nov – 6 Dec: Bitef Art Cafe: Jazz night, Fri 4 Dec 22:00',
    );
    expect(slideAltText({ type: 'overview-closing', more: 1 })).toBe(
      'Discover 1 more event this week on Tulum tulum-app.com',
    );
    expect(slideAltText({ type: 'overview-closing', more: 21 }, 'sr')).toBe(
      'Otkrij još 21 događaj ove nedelje na Tulumu tulum-app.com',
    );
    expect(slideAltText({ type: 'overview-closing', more: 5 }, 'ru')).toBe(
      'Ещё 5 событий на этой неделе в Tulum tulum-app.com',
    );
  });

  it('lists the events on the list slide after its ask and the cover’s words', () => {
    expect(
      slideAltText({
        type: 'recap',
        heading: 'Bars in Belgrade this week 30 Nov – 6 Dec',
        events: [
          event,
          { ...event, id: 'e2', title: 'Quiz', venueName: 'Kafeterija' },
        ],
      }),
    ).toBe(
      'Save the list. Bars in Belgrade this week 30 Nov – 6 Dec: Jazz night, Fri 4 Dec 22:00, Bitef Art Cafe; Quiz, Fri 4 Dec 22:00, Kafeterija',
    );
  });

  it('leaves out the time when the source gave none', () => {
    expect(
      slideAltText({
        type: 'event',
        event: { ...event, startsAt: '2026-12-03T23:00:00Z' },
        picture,
      }),
    ).toBe('Jazz night, Fri 4 Dec, Bitef Art Cafe');
  });

  it("describes the New Year campaign's cover and writes Serbian", () => {
    expect(
      slideAltText(
        {
          type: 'new-year-cover',
          occasion: 'new-year',
          year: 2027,
          newYearsDay: false,
          theme: null,
          dateRange: '31. dec – 1. jan',
          countdown: 'Još 12 dana',
          eventCount: 6,
          groups: ['clubs'],
        },
        'sr',
      ),
    ).toBe(
      'Doček Nove godine u Beogradu 31. dec – 1. jan, Još 12 dana: 6 događaja',
    );
    expect(
      slideAltText(
        {
          type: 'cover',
          kind: 'week',
          dateRange: '30. nov – 6. dec',
          eventCount: 8,
          groups: ['bars', 'clubs'],
        },
        'sr',
      ),
    ).toBe('Ove nedelje u Beogradu 30. nov – 6. dec: 8 događaja');
  });

  it("puts a cover's words on one line, without emoji", () => {
    expect(
      coverHeading({
        type: 'cover',
        kind: 'week',
        dateRange: '30 Nov – 6 Dec',
        eventCount: 8,
        groups: ['bars'],
      }),
    ).toBe('This week in Belgrade 30 Nov – 6 Dec');
    expect(
      coverHeading(
        {
          type: 'new-year-cover',
          occasion: 'new-year',
          year: 2027,
          newYearsDay: true,
          theme: null,
          dateRange: '1. jan',
          countdown: null,
          eventCount: 4,
          groups: ['clubs'],
        },
        'sr',
      ),
    ).toBe('Prvi januar u Beogradu 1. jan');
  });

  it("keeps within Instagram's 1,000 characters", () => {
    const long = { ...event, title: 'x'.repeat(2_000) };
    expect(
      slideAltText({ type: 'event', event: long, picture }).length,
    ).toBeLessThanOrEqual(1_000);
  });
});
