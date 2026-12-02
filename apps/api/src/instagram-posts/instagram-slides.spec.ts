import { describe, expect, it } from '@jest/globals';
import sharp from 'sharp';
import { COPY, InstagramLanguage } from './instagram-copy';
import { EventGroup, PostEvent, VenueType } from './instagram-post-rules';
import {
  renderSlide,
  renderStory,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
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
      await expectInstagramJpeg(
        await renderSlide(
          {
            type: 'new-year-cover',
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
