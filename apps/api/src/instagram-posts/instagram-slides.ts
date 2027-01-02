import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import {
  BRAND,
  GOLD,
  GROUP_COLORS,
  ICONS,
  LILAC,
  logoSvg,
  NIGHT,
  NIGHT_BACKGROUND,
  PINK,
  VIOLET,
  WHITE,
} from './brand';
import { COPY, InstagramLanguage, newYearCopy } from './instagram-copy';
import type { NewYearOccasion } from './instagram-new-year-rules';
import {
  EventGroup,
  formatDay,
  formatTime,
  GROUP_VENUE_TYPES,
  PostEvent,
  PostKind,
  slideText,
  VenueType,
} from './instagram-post-rules';
import type { OverviewVenue } from './instagram-overview-rules';
import type { FeatureVenue } from './instagram-venue-feature-rules';

/*
 * Draws a weekly post's slides as 1080×1350 JPEGs (4:5, the tallest shape
 * Instagram's feed shows), and a story as a 1080×1920 one (9:16). Satori
 * lays a picture out and turns its text into shapes, so no fonts need
 * installing where the API runs, and sharp draws it.
 */

export const SLIDE_WIDTH = 1080;
export const SLIDE_HEIGHT = 1350;

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

/* Instagram covers a story's top with the account and the progress bars,
 * so text stays out of this band. */
export const STORY_SAFE_TOP = 250;

/* The reply field covers a story's bottom on many phones (and on a 16:9
 * one, such as the iPhone SE, always), so the text ends this far above the
 * bottom edge, at y = 1600, as the instagram-agent skill asks. The capybara
 * may go lower: it is a picture, not text. */
export const STORY_SAFE_BOTTOM = 320;

/** Where on an event's slide its venue is tagged: the picture's middle. */
export const VENUE_TAG_POSITION = { x: 0.5, y: 0.44 };

export type Slide =
  | {
      type: 'cover';
      kind: PostKind;
      /** "30 Nov – 6 Dec" */
      dateRange: string;
      eventCount: number;
      /** The groups the post's events are in, for the week's cover. */
      groups: EventGroup[];
    }
  | {
      type: 'new-year-cover';
      /** New Year's or Serbian New Year's. */
      occasion: NewYearOccasion;
      /** The year that begins. */
      year: number;
      /** Whether the eve is over and the post shows New Year's Day. */
      newYearsDay: boolean;
      /** "New Year's Matinée", when the post's events all fit a theme. */
      theme: string | null;
      /** "31 Dec – 1 Jan" */
      dateRange: string;
      /** "12 days to go", "Tomorrow", "Tonight"; null on New Year's Day. */
      countdown: string | null;
      eventCount: number;
      groups: EventGroup[];
    }
  | { type: 'event'; event: PostEvent; picture: Buffer }
  | {
      /** The post's events on one slide, under an ask to save them. */
      type: 'recap';
      /** What the cover says: coverHeading(). */
      heading: string;
      events: PostEvent[];
    }
  | {
      /** The weekly overview's list: a few venues, each with its events. */
      type: 'venue-list';
      /** What the cover says: coverHeading(). */
      heading: string;
      venues: OverviewVenue[];
    }
  | { type: 'closing' }
  /** The weekly overview's closing slide: the events it had no room for. */
  | { type: 'overview-closing'; more: number }
  | { type: 'new-year-closing' };

export type CoverSlide = Extract<Slide, { type: 'cover' | 'new-year-cover' }>;

/** The most events a list slide fits, a line each. */
export const MAX_RECAP_EVENTS = 8;

/**
 * How the pictures look: the everyday way, or the New Year campaign's, with
 * the capybaras in Santa hats, gold and confetti.
 */
export type SlideLook = 'standard' | 'new-year';

export interface Story {
  event: PostEvent;
  picture: Buffer;
  /** "Tonight", "Tomorrow", "Saturday": storyDay in instagram-story-rules. */
  day: string;
}

export interface SlidePage {
  number: number;
  total: number;
}

/* The event's picture, 4:3 like the stored ones (500×375). */
const CARD_WIDTH = 840;
const CARD_HEIGHT = 630;

/* A story's, a little smaller, so that a three-line title and a two-line
 * call to action still end above STORY_SAFE_BOTTOM. */
const STORY_CARD_WIDTH = 780;
const STORY_CARD_HEIGHT = 585;

const PADDING = 64;

/* The width a slide's text has between its sides' padding. */
const CONTENT_WIDTH = SLIDE_WIDTH - 2 * PADDING;

/* The widest a story's call to action is, to stay clear of the capybara. */
const STORY_CALL_WIDTH = 600;

const WEBSITE = 'tulum-app.com';

/* Tulum's Instagram account, on every carousel slide: a screenshot of a
 * slide travels without the post, and the handle says where it is from. */
const HANDLE = '@tulum_app';

/* The capybara on an event's slide, by its venue's type; a group's cover
 * shows its first type's. The week's cover and the closing slide have the
 * landing page's (apps/host/public/images/mascots). The New Year look has
 * the same ones in Santa hats, under the same names in xmas/. */
const MASCOT_FILES: Record<VenueType | 'week' | 'app', string> = {
  bar: 'mascot-bar.webp',
  tavern: 'mascot-tavern.webp',
  club: 'mascot-club.webp',
  restaurant: 'mascot-restaurant.webp',
  cafe: 'mascot-cafe.webp',
  event_venue: 'mascot-event-venue.webp',
  week: 'mascot-week.webp',
  app: 'mascot-app.webp',
};

type Mascot = keyof typeof MASCOT_FILES;

const ASSETS_DIR = path.join(
  __dirname,
  '..',
  '..',
  'assets',
  'instagram-posts',
);

const MASCOT_FOLDERS: Record<SlideLook, string> = {
  standard: ASSETS_DIR,
  'new-year': path.join(ASSETS_DIR, 'xmas'),
};

/* The most a capybara is drawn at (a group's cover, 760 px wide). Larger
 * files are scaled down once, as they load. */
const MASCOT_MAX_SIZE = 800;

/* Nunito comes as one file per alphabet. Satori falls back from one font to
 * the next only when their names differ, so each file has its own name and
 * FONT_FAMILY lists them all: Serbian Latin and Cyrillic titles need it. */
const FONT_FILES = [
  ['latin', 'Nunito'],
  ['latin-ext', 'Nunito Latin Ext'],
  ['cyrillic', 'Nunito Cyrillic'],
  ['cyrillic-ext', 'Nunito Cyrillic Ext'],
] as const;

const FONT_WEIGHTS = [800, 900] as const;

const FONT_FAMILY = FONT_FILES.map(([, name]) => `"${name}"`).join(', ');

type IconName = keyof typeof ICONS;

/* Tulum's logo in the website's colours: purple, its cut-outs the website's
 * dark background. */
const LOGO_SVG = logoSvg();

type Style = Record<string, string | number>;
type Child = SlideNode | string | null | false;

/* The element tree Satori takes, without React. */
interface SlideNode {
  type: 'div' | 'img';
  props: { style: Style; src?: string; children?: (SlideNode | string)[] };
}

interface Size {
  width: number;
  height: number;
}

const SLIDE_SIZE: Size = { width: SLIDE_WIDTH, height: SLIDE_HEIGHT };
const STORY_SIZE: Size = { width: STORY_WIDTH, height: STORY_HEIGHT };

type Fonts = {
  name: string;
  data: Buffer;
  weight: (typeof FONT_WEIGHTS)[number];
  style: 'normal';
}[];

type Mascots = Record<Mascot, string>;

interface SlideAssets {
  fonts: Fonts;
  /** Each capybara of the look as a PNG data URI. */
  mascots: Mascots;
  logo: string;
  look: SlideLook;
  /** The language the slide's words are in. */
  language: InstagramLanguage;
}

let fontsAndLogo: Promise<{ fonts: Fonts; logo: string }> | null = null;
const mascotSets = new Map<SlideLook, Promise<Mascots>>();

/** Draws a slide as a JPEG. */
export async function renderSlide(
  slide: Slide,
  page: SlidePage,
  look: SlideLook = 'standard',
  language: InstagramLanguage = 'en',
): Promise<Buffer> {
  const loaded = await loadAssets(look, language);
  let tree: SlideNode;
  switch (slide.type) {
    case 'cover':
      tree = coverSlide(slide, page, loaded);
      break;
    case 'new-year-cover':
      tree = newYearCoverSlide(slide, page, loaded);
      break;
    case 'event':
      tree = eventSlide(
        slide.event,
        await eventPicture(slide.picture, SLIDE_SIZE),
        page,
        loaded,
      );
      break;
    case 'recap':
      tree = recapSlide(slide, page, loaded);
      break;
    case 'venue-list':
      tree = venueListSlide(slide, page, loaded);
      break;
    case 'closing':
      tree = closingSlide(page, loaded);
      break;
    case 'overview-closing':
      tree = closingSlide(
        page,
        loaded,
        COPY[language].overviewMore(slide.more),
      );
      break;
    case 'new-year-closing':
      tree = newYearClosingSlide(page, loaded);
      break;
  }
  return draw(tree, SLIDE_SIZE, loaded);
}

/**
 * What a cover says, on one line and without emoji: "Bars in Belgrade this
 * week 26 – 29 Nov", "New Year's Eve: Club Edition 31 Dec".
 */
export function coverHeading(
  slide: CoverSlide,
  language: InstagramLanguage = 'en',
): string {
  const copy = COPY[language];
  if (slide.type === 'cover') {
    return slideText(
      slide.kind === 'week'
        ? copy.weekHeading(slide.dateRange)
        : copy.groupHeading(slide.kind, '', slide.dateRange),
    );
  }
  const newYear = newYearCopy(language, slide.occasion);
  const heading =
    slide.theme ??
    (slide.newYearsDay ? newYear.dayHeading : newYear.eveHeading);
  return slideText(`${heading} ${slide.dateRange}`);
}

/* Instagram takes up to 1,000 characters of alt text a picture. */
const MAX_ALT_TEXT_LENGTH = 1_000;

/**
 * A slide's alt text, which screen readers read out and Instagram's search
 * reads: what the slide says, in the caption's words ("Bars in Belgrade this
 * week 26 – 29 Nov: 8 picks"; "Jazz night, Fri 27 Nov 21:00, Bitef Art
 * Cafe"), without emoji.
 */
export function slideAltText(
  slide: Slide,
  language: InstagramLanguage = 'en',
): string {
  const copy = COPY[language];
  const described = (event: PostEvent) => {
    const time = formatTime(event.startsAt);
    const when = `${formatDay(event.startsAt, language)}${time === '00:00' ? '' : ` ${time}`}`;
    return `${slideText(event.title)}, ${when}, ${slideText(event.venueName)}`;
  };
  let text: string;
  switch (slide.type) {
    case 'cover':
      text = `${coverHeading(slide, language)}: ${copy.picks(slide.eventCount)}`;
      break;
    case 'new-year-cover': {
      const countdown = slide.countdown ? `, ${slide.countdown}` : '';
      text = `${coverHeading(slide, language)}${countdown}: ${copy.picks(slide.eventCount)}`;
      break;
    }
    case 'event':
      text = described(slide.event);
      break;
    case 'recap':
      text = `${copy.recap.join(' ')}. ${slide.heading}: ${slide.events.map(described).join('; ')}`;
      break;
    case 'venue-list':
      text = `${slide.heading}: ${slide.venues
        .map(
          (venue) =>
            `${slideText(venue.venueName)}: ${venue.events
              .map(
                (event) =>
                  `${slideText(event.title)}, ${formatDay(event.startsAt, language)} ${formatTime(event.startsAt)}`,
              )
              .join(', ')}`,
        )
        .join('; ')}`;
      break;
    case 'closing':
      text = `${copy.closing.join(' ')} ${WEBSITE}`;
      break;
    case 'overview-closing':
      text = `${copy.overviewMore(slide.more).join(' ')} ${WEBSITE}`;
      break;
    case 'new-year-closing':
      text = `${copy.newYear.closing.join(' ')} ${WEBSITE}`;
      break;
  }
  return slideText(text).slice(0, MAX_ALT_TEXT_LENGTH);
}

/** What a venue feature's picture shows. */
export interface VenueFeatureImage {
  venue: Pick<FeatureVenue, 'name' | 'address' | 'venueType' | 'group'>;
  /** The venue's profile picture. */
  picture: Buffer;
  /** "A place to know", over the name. */
  kicker: string;
  /** Under the address: where its events are. */
  callToAction: string;
}

/* A venue's profile picture, round, as big as the picture allows. */
const AVATAR_SIZE = 460;

/**
 * Draws a venue feature as a 1080×1350 JPEG: the venue's profile picture,
 * round, over a blur of it, with its type's capybara, its name and address,
 * and where to find its events. No dates: the post stays up for good.
 */
export async function renderVenueFeature(
  feature: VenueFeatureImage,
  language: InstagramLanguage = 'en',
): Promise<Buffer> {
  const loaded = await loadAssets('standard', language);
  const avatar = await sharp(feature.picture)
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', kernel: 'lanczos3' })
    .jpeg({ quality: 92 })
    .toBuffer();
  const { backdrop } = await eventPicture(feature.picture, SLIDE_SIZE);
  return draw(
    venueFeatureSlide(feature, dataUri('image/jpeg', avatar), backdrop, loaded),
    SLIDE_SIZE,
    loaded,
  );
}

/** A venue feature's alt text: what the picture says. */
export function venueFeatureAltText(feature: VenueFeatureImage): string {
  return slideText(
    `${feature.kicker}: ${feature.venue.name}, ${feature.venue.address}. ${feature.callToAction} ${WEBSITE}`,
  ).slice(0, MAX_ALT_TEXT_LENGTH);
}

function venueFeatureSlide(
  { venue, kicker, callToAction }: VenueFeatureImage,
  avatar: string,
  backdrop: string,
  { mascots, logo, language }: SlideAssets,
): SlideNode {
  const name = slideText(venue.name);
  return frame(
    NIGHT,
    [
      image(backdrop, {
        position: 'absolute',
        left: 0,
        top: 0,
        width: SLIDE_WIDTH,
        height: SLIDE_HEIGHT,
      }),
      box({
        position: 'absolute',
        left: 0,
        top: 0,
        width: SLIDE_WIDTH,
        height: SLIDE_HEIGHT,
        backgroundImage:
          'linear-gradient(180deg, rgba(20, 10, 48, 0.6) 0%, rgba(20, 10, 48, 0.75) 45%, rgba(20, 10, 48, 0.95) 75%, rgba(20, 10, 48, 0.98) 100%)',
      }),
      glow(240, 150, 600, 'rgba(139, 92, 246, 0.4)'),
      image(mascots[venue.venueType], {
        position: 'absolute',
        right: -60,
        bottom: -20,
        width: 420,
        height: 350,
      }),
    ],
    box(
      {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
      },
      brand(logo),
      chip(
        venue.group,
        COPY[language].groupsShort[venue.group],
        30,
        '10px 24px',
      ),
    ),
    box(
      {
        display: 'flex',
        alignSelf: 'center',
        marginTop: 44,
        fontSize: 36,
        fontWeight: 800,
        color: LILAC,
      },
      slideText(kicker),
    ),
    image(avatar, {
      alignSelf: 'center',
      marginTop: 26,
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      border: `12px solid ${WHITE}`,
      boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
    }),
    box(
      {
        display: 'block',
        marginTop: 40,
        maxWidth: 700,
        fontSize: name.length > 24 ? 64 : 84,
        fontWeight: 900,
        lineHeight: 1.05,
        lineClamp: 2,
      },
      name,
    ),
    infoRow('pin', slideText(venue.address), { marginTop: 22, maxWidth: 640 }),
    box(
      {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 14,
        marginTop: 26,
        maxWidth: 600,
        fontSize: 32,
        fontWeight: 800,
        color: LILAC,
      },
      slideText(callToAction),
      box(
        {
          display: 'flex',
          padding: '12px 28px',
          borderRadius: 999,
          backgroundColor: BRAND,
          color: WHITE,
          fontSize: 36,
          fontWeight: 900,
        },
        WEBSITE,
      ),
    ),
  );
}

/** Draws a story as a JPEG. */
export async function renderStory(
  story: Story,
  look: SlideLook = 'standard',
  language: InstagramLanguage = 'en',
): Promise<Buffer> {
  const loaded = await loadAssets(look, language);
  const picture = await eventPicture(story.picture, STORY_SIZE);
  return draw(storyFrame(story, picture, loaded), STORY_SIZE, loaded);
}

async function draw(
  tree: SlideNode,
  size: Size,
  { fonts }: SlideAssets,
): Promise<Buffer> {
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
    width: size.width,
    height: size.height,
    fonts,
  });
  // Full-resolution colour keeps the text's edges sharp.
  return sharp(Buffer.from(svg))
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

async function loadAssets(
  look: SlideLook,
  language: InstagramLanguage,
): Promise<SlideAssets> {
  fontsAndLogo ??= readFontsAndLogo().catch((error: unknown) => {
    // Let the next post try again.
    fontsAndLogo = null;
    throw error;
  });
  let mascots = mascotSets.get(look);
  if (!mascots) {
    mascots = readMascots(MASCOT_FOLDERS[look]).catch((error: unknown) => {
      mascotSets.delete(look);
      throw error;
    });
    mascotSets.set(look, mascots);
  }
  const [{ fonts, logo }, loaded] = await Promise.all([fontsAndLogo, mascots]);
  return { fonts, logo, mascots: loaded, look, language };
}

async function readFontsAndLogo(): Promise<{ fonts: Fonts; logo: string }> {
  const fontDir = path.join(
    path.dirname(require.resolve('@fontsource/nunito/package.json')),
    'files',
  );
  const fonts = await Promise.all(
    FONT_FILES.flatMap(([subset, name]) =>
      FONT_WEIGHTS.map(async (weight) => ({
        name,
        weight,
        style: 'normal' as const,
        data: await readFile(
          path.join(fontDir, `nunito-${subset}-${weight}-normal.woff`),
        ),
      })),
    ),
  );

  return { fonts, logo: svgDataUri(LOGO_SVG) };
}

async function readMascots(folder: string): Promise<Mascots> {
  const mascots = {} as Mascots;
  for (const [mascot, file] of Object.entries(MASCOT_FILES)) {
    const png = await sharp(path.join(folder, file))
      .resize(MASCOT_MAX_SIZE, MASCOT_MAX_SIZE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
    mascots[mascot as Mascot] = dataUri('image/png', png);
  }
  return mascots;
}

/* The event's picture for its card, and blurred and darkened for the
 * background. */
async function eventPicture(picture: Buffer, size: Size) {
  const card = await sharp(picture)
    .resize(CARD_WIDTH, CARD_HEIGHT, { fit: 'cover' })
    .jpeg({ quality: 90 })
    .toBuffer();
  // Blurred small, then enlarged: the same look for a fraction of the work.
  const backdrop = await sharp(picture)
    .resize(size.width / 5, size.height / 5, { fit: 'cover' })
    .blur(10)
    .modulate({ brightness: 0.75, saturation: 1.3 })
    .resize(size.width, size.height)
    .jpeg({ quality: 80 })
    .toBuffer();
  return {
    card: dataUri('image/jpeg', card),
    backdrop: dataUri('image/jpeg', backdrop),
  };
}

function coverSlide(
  slide: Extract<Slide, { type: 'cover' }>,
  page: SlidePage,
  { mascots, logo, language }: SlideAssets,
): SlideNode {
  const copy = COPY[language];
  if (slide.kind === 'week') {
    // Both lines take the size the longer one fits at.
    const size = Math.min(
      fittedSize(copy.weekTitle, 132),
      fittedSize(`${copy.weekIn} ${copy.city}`, 132, HIGHLIGHT_EMS),
    );
    return frame(
      NIGHT_BACKGROUND,
      [
        glow(-160, 180, 620, 'rgba(139, 92, 246, 0.55)'),
        glow(620, 760, 640, 'rgba(236, 72, 153, 0.35)'),
        image(mascots.week, {
          position: 'absolute',
          left: -40,
          bottom: 150,
          width: 720,
          height: 600,
        }),
      ],
      header(page, logo),
      box(
        { display: 'flex', flexDirection: 'column', marginTop: 64 },
        box({ fontSize: size, fontWeight: 900, lineHeight: 1 }, copy.weekTitle),
        box(
          {
            display: 'flex',
            alignItems: 'center',
            gap: 28,
            marginTop: 18,
            fontSize: size,
            fontWeight: 900,
            lineHeight: 1,
          },
          copy.weekIn,
          highlight(copy.city, size),
        ),
      ),
      dateChip(slide.dateRange, 46),
      box({ flexGrow: 1 }),
      box(
        {
          display: 'flex',
          alignSelf: 'flex-end',
          marginBottom: 44,
        },
        swipePill(copy.picks(slide.eventCount), BRAND, WHITE),
      ),
      groupChips(slide.groups, language),
    );
  }

  const colors = GROUP_COLORS[slide.kind];
  return frame(
    NIGHT_BACKGROUND,
    [
      glow(560, -120, 640, 'rgba(139, 92, 246, 0.5)'),
      glow(-220, 820, 700, `${colors.background}55`),
      image(mascots[GROUP_VENUE_TYPES[slide.kind][0]], {
        position: 'absolute',
        right: -30,
        bottom: 40,
        width: 760,
        height: 633,
      }),
    ],
    header(page, logo),
    box(
      {
        marginTop: 72,
        fontSize: 36,
        fontWeight: 900,
        letterSpacing: 5,
        color: LILAC,
      },
      copy.weekKicker,
    ),
    box(
      {
        display: 'flex',
        marginTop: 20,
        maxWidth: 900,
        fontSize: 124,
        fontWeight: 900,
        lineHeight: 1.02,
      },
      copy.groups[slide.kind],
    ),
    dateChip(slide.dateRange, 46),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'flex-start' },
      swipePill(copy.picks(slide.eventCount), colors.background, colors.text),
    ),
  );
}

/*
 * The New Year campaign's cover: its theme, or where and when, over "Ring in
 * 2027" (on New Year's Day "Hello 2027") in gold, the days and the
 * countdown, the ticket capybara in its Santa hat, confetti, and the groups
 * as on the week's cover.
 */
function newYearCoverSlide(
  slide: Extract<Slide, { type: 'new-year-cover' }>,
  page: SlidePage,
  { mascots, logo, language }: SlideAssets,
): SlideNode {
  const copy = COPY[language];
  const newYear = newYearCopy(language, slide.occasion);
  const kicker = (
    slide.theme ?? (slide.newYearsDay ? newYear.dayKicker : newYear.eveKicker)
  ).toUpperCase();
  const greeting = slide.newYearsDay ? newYear.hello : newYear.ringIn;
  const greetingSize = fittedSize(
    `${greeting} ${slide.year}`,
    124,
    HIGHLIGHT_EMS,
  );
  return frame(
    NIGHT_BACKGROUND,
    [
      glow(-160, 180, 620, 'rgba(139, 92, 246, 0.55)'),
      glow(560, -80, 620, 'rgba(255, 209, 102, 0.28)'),
      glow(620, 760, 640, 'rgba(236, 72, 153, 0.35)'),
      ...confetti(COVER_CONFETTI),
      image(mascots.week, {
        position: 'absolute',
        left: -40,
        bottom: 150,
        width: 720,
        height: 600,
      }),
    ],
    header(page, logo),
    box(
      {
        marginTop: 56,
        // The longest themes take a smaller size to stay on one line.
        fontSize: kicker.length > 28 ? 31 : 36,
        fontWeight: 900,
        letterSpacing: kicker.length > 28 ? 3 : 5,
        color: GOLD,
      },
      kicker,
    ),
    box(
      {
        display: 'flex',
        alignItems: 'center',
        gap: 28,
        marginTop: 22,
        fontSize: greetingSize,
        fontWeight: 900,
        lineHeight: 1,
      },
      greeting,
      highlight(String(slide.year), greetingSize, GOLD_HIGHLIGHT),
    ),
    box(
      { display: 'flex', alignItems: 'center', gap: 16, marginTop: 40 },
      dateChip(slide.dateRange, 44, { marginTop: 0 }),
      slide.countdown !== null && countdownChip(slide.countdown, 44),
    ),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'flex-end', marginBottom: 44 },
      swipePill(copy.picks(slide.eventCount), BRAND, WHITE),
    ),
    groupChips(slide.groups, language),
  );
}

function eventSlide(
  event: PostEvent,
  picture: { card: string; backdrop: string },
  page: SlidePage,
  { mascots, logo, language }: SlideAssets,
): SlideNode {
  const title = slideText(event.title);

  return frame(
    NIGHT,
    [
      image(picture.backdrop, {
        position: 'absolute',
        left: 0,
        top: 0,
        width: SLIDE_WIDTH,
        height: SLIDE_HEIGHT,
      }),
      box({
        position: 'absolute',
        left: 0,
        top: 0,
        width: SLIDE_WIDTH,
        height: SLIDE_HEIGHT,
        backgroundImage:
          'linear-gradient(180deg, rgba(20, 10, 48, 0.55) 0%, rgba(20, 10, 48, 0.7) 45%, rgba(20, 10, 48, 0.94) 72%, rgba(20, 10, 48, 0.98) 100%)',
      }),
      image(mascots[event.venueType], {
        position: 'absolute',
        right: -60,
        bottom: -20,
        width: 456,
        height: 380,
      }),
    ],
    header(page, logo),
    box(
      { display: 'flex', marginTop: 36 },
      chip(event.group, COPY[language].groups[event.group], 34),
    ),
    image(picture.card, {
      alignSelf: 'center',
      marginTop: 34,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      borderRadius: 34,
      border: `10px solid ${WHITE}`,
      transform: 'rotate(-2deg)',
      boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
    }),
    box(
      {
        display: 'block',
        marginTop: 44,
        maxWidth: 680,
        fontSize: title.length > 42 ? 56 : 66,
        fontWeight: 900,
        lineHeight: 1.08,
        lineClamp: 3,
      },
      title,
    ),
    infoRow('calendar', dayAndTime(event, language), { marginTop: 20 }),
    infoRow('pin', slideText(event.venueName), { marginTop: 10 }),
  );
}

/*
 * The list slide, before the closing one: "Save [the list]", what the cover
 * said, and a line per event with its day, time and venue. It is the slide
 * people screenshot and send on, so it makes sense on its own. The ticket
 * capybara sits in the corner below the list.
 */
function recapSlide(
  slide: Extract<Slide, { type: 'recap' }>,
  page: SlidePage,
  { mascots, logo, look, language }: SlideAssets,
): SlideNode {
  const newYear = look === 'new-year';
  const [plain, highlighted] = COPY[language].recap;
  const accent = newYear ? GOLD : LILAC;
  // The bookmark and the gap before it take about 1.1 em.
  const size = fittedSize(`${plain} ${highlighted}`, 104, HIGHLIGHT_EMS + 1.1);
  return frame(
    NIGHT_BACKGROUND,
    [
      glow(-220, 160, 700, 'rgba(139, 92, 246, 0.45)'),
      glow(
        600,
        820,
        640,
        newYear ? 'rgba(255, 209, 102, 0.22)' : 'rgba(236, 72, 153, 0.3)',
      ),
      ...(newYear ? confetti(RECAP_CONFETTI) : []),
      image(mascots.week, {
        position: 'absolute',
        right: -24,
        bottom: -16,
        width: 300,
        height: 250,
      }),
    ],
    header(page, logo),
    box(
      {
        display: 'flex',
        alignItems: 'center',
        gap: 24,
        marginTop: 56,
        fontSize: size,
        fontWeight: 900,
        lineHeight: 1,
      },
      plain,
      highlight(highlighted, size, newYear ? GOLD_HIGHLIGHT : VIOLET_HIGHLIGHT),
      icon('bookmark', accent, Math.round(size * 0.8)),
    ),
    box(
      {
        display: 'block',
        marginTop: 22,
        maxWidth: CONTENT_WIDTH,
        fontSize: Math.max(28, fittedSize(slide.heading, 38)),
        fontWeight: 800,
        color: accent,
        lineClamp: 1,
      },
      slide.heading,
    ),
    box(
      {
        display: 'flex',
        flexDirection: 'column',
        gap: slide.events.length > ROOMY_RECAP_EVENTS ? 20 : 30,
        marginTop: 40,
      },
      ...slide.events
        .slice(0, MAX_RECAP_EVENTS)
        .map((event) =>
          recapLine(
            event,
            slide.events.length > ROOMY_RECAP_EVENTS ? 1 : 1.15,
            language,
          ),
        ),
    ),
  );
}

/* Up to this many events, a list slide's lines are bigger. */
const ROOMY_RECAP_EVENTS = 5;

/* A list slide's line, `scale` times the size eight fit at: the group's
 * icon on its colour, the title, and the day, time and venue under it. */
function recapLine(
  event: PostEvent,
  scale: number,
  language: InstagramLanguage,
): SlideNode {
  const colors = GROUP_COLORS[event.group];
  const px = (size: number) => Math.round(size * scale);
  const words = (style: Style, text: string) =>
    box(
      {
        display: 'block',
        // Beside the icon and the gap after it.
        maxWidth: CONTENT_WIDTH - px(72) - 26,
        fontWeight: 900,
        lineClamp: 1,
        ...style,
      },
      text,
    );
  return box(
    { display: 'flex', alignItems: 'center', gap: 26 },
    box(
      {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        width: px(72),
        height: px(72),
        borderRadius: px(36),
        backgroundColor: colors.background,
        boxShadow: `0 0 28px ${colors.background}88`,
      },
      icon(event.group, colors.text, px(38)),
    ),
    box(
      { display: 'flex', flexDirection: 'column', gap: 4 },
      words({ fontSize: px(40), lineHeight: 1.12 }, slideText(event.title)),
      words(
        { fontSize: px(30), fontWeight: 800, lineHeight: 1.2, color: LILAC },
        `${dayAndTime(event, language)} · ${slideText(event.venueName)}`,
      ),
    ),
  );
}

/*
 * The weekly overview's list slide: under the cover's heading, each venue
 * with its group's icon and name, and a line per event with its day, time
 * and title. A venue's events past MAX_EVENTS_PER_VENUE get a "+2 more"
 * line. The sizes match the room instagram-overview-rules.ts gives a venue
 * (VENUE_ROOM) and an event (EVENT_ROOM).
 */
function venueListSlide(
  slide: Extract<Slide, { type: 'venue-list' }>,
  page: SlidePage,
  { logo, language }: SlideAssets,
): SlideNode {
  const copy = COPY[language];
  const line = (style: Style, text: string) =>
    box(
      {
        display: 'block',
        maxWidth: CONTENT_WIDTH - 86,
        lineClamp: 1,
        ...style,
      },
      text,
    );
  return frame(
    NIGHT_BACKGROUND,
    [
      glow(-220, 160, 700, 'rgba(139, 92, 246, 0.45)'),
      glow(600, 820, 640, 'rgba(236, 72, 153, 0.3)'),
    ],
    header(page, logo),
    box(
      {
        display: 'block',
        marginTop: 40,
        maxWidth: CONTENT_WIDTH,
        fontSize: Math.max(30, fittedSize(slide.heading, 42)),
        fontWeight: 900,
        color: LILAC,
        lineClamp: 1,
      },
      slide.heading,
    ),
    box(
      { display: 'flex', flexDirection: 'column', gap: 30, marginTop: 36 },
      ...slide.venues.map((venue) => {
        const colors = GROUP_COLORS[venue.group];
        return box(
          { display: 'flex', gap: 26 },
          box(
            {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              width: 60,
              height: 60,
              borderRadius: 30,
              backgroundColor: colors.background,
              boxShadow: `0 0 24px ${colors.background}88`,
            },
            icon(venue.group, colors.text, 32),
          ),
          box(
            { display: 'flex', flexDirection: 'column', gap: 6 },
            line(
              { fontSize: 42, fontWeight: 900, lineHeight: 1.3 },
              slideText(venue.venueName),
            ),
            ...venue.events.map((event) =>
              box(
                { display: 'flex', gap: 14, fontSize: 31, lineHeight: 1.3 },
                box(
                  {
                    display: 'block',
                    flexShrink: 0,
                    fontWeight: 800,
                    color: LILAC,
                  },
                  dayAndTime(event, language),
                ),
                line(
                  { fontWeight: 700, flexShrink: 1 },
                  slideText(event.title),
                ),
              ),
            ),
            ...(venue.hidden > 0
              ? [
                  line(
                    {
                      fontSize: 26,
                      fontWeight: 800,
                      color: LILAC,
                      lineHeight: 1.3,
                    },
                    copy.moreAtVenue(venue.hidden),
                  ),
                ]
              : []),
          ),
        );
      }),
    ),
  );
}

function closingSlide(
  page: SlidePage,
  { mascots, logo, language }: SlideAssets,
  lines: readonly [string, string, string, string] = COPY[language].closing,
): SlideNode {
  return frame(
    NIGHT_BACKGROUND,
    [
      glow(-200, 120, 680, 'rgba(139, 92, 246, 0.5)'),
      glow(560, 760, 680, 'rgba(236, 72, 153, 0.32)'),
      image(mascots.app, {
        position: 'absolute',
        left: 300,
        bottom: 150,
        width: 480,
        height: 720,
      }),
    ],
    header(page, logo),
    closingLines(lines, VIOLET_HIGHLIGHT),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'center' },
      swipePill(WEBSITE, BRAND, WHITE, 52),
    ),
  );
}

/* The New Year campaign's closing slide: the phone capybara in its Santa
 * hat, confetti, and what Tulum is for on the night. */
function newYearClosingSlide(
  page: SlidePage,
  { mascots, logo, language }: SlideAssets,
): SlideNode {
  return frame(
    NIGHT_BACKGROUND,
    [
      glow(-200, 120, 680, 'rgba(139, 92, 246, 0.5)'),
      glow(560, 760, 680, 'rgba(255, 209, 102, 0.26)'),
      ...confetti(CLOSING_CONFETTI),
      // A little smaller than the everyday one, so the hat clears the text.
      image(mascots.app, {
        position: 'absolute',
        left: 312,
        bottom: 150,
        width: 456,
        height: 684,
      }),
    ],
    header(page, logo),
    closingLines(COPY[language].newYear.closing, GOLD_HIGHLIGHT),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'center' },
      swipePill(WEBSITE, BRAND, WHITE, 52),
    ),
  );
}

/*
 * A story: the event's picture over a blur of it, its group, title, day and
 * time and venue, its venue type's capybara, and the call to action. The
 * text sits between STORY_SAFE_TOP and STORY_SAFE_BOTTOM, the call to
 * action at its foot; the capybara sits at the bottom. The New Year look
 * adds confetti and a gold day.
 */
function storyFrame(
  { event, day }: Story,
  picture: { card: string; backdrop: string },
  { mascots, logo, look, language }: SlideAssets,
): SlideNode {
  const copy = COPY[language];
  const newYear = look === 'new-year';
  const title = slideText(event.title);

  return canvas(
    STORY_SIZE,
    `${STORY_SAFE_TOP}px ${PADDING}px ${STORY_SAFE_BOTTOM}px`,
    NIGHT,
    [
      image(picture.backdrop, {
        position: 'absolute',
        left: 0,
        top: 0,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
      }),
      box({
        position: 'absolute',
        left: 0,
        top: 0,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        backgroundImage:
          'linear-gradient(180deg, rgba(20, 10, 48, 0.6) 0%, rgba(20, 10, 48, 0.62) 30%, rgba(20, 10, 48, 0.92) 58%, rgba(20, 10, 48, 0.98) 100%)',
      }),
      glow(-220, 60, 640, 'rgba(139, 92, 246, 0.45)'),
      ...(newYear ? confetti(STORY_CONFETTI) : []),
      image(mascots[event.venueType], {
        position: 'absolute',
        right: -60,
        bottom: -20,
        width: 456,
        height: 380,
      }),
    ],
    box(
      {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
      },
      brand(logo),
      box(
        { display: 'flex', fontSize: 46, fontWeight: 900 },
        highlight(day, 46, newYear ? GOLD_HIGHLIGHT : VIOLET_HIGHLIGHT),
      ),
    ),
    image(picture.card, {
      alignSelf: 'center',
      marginTop: 28,
      width: STORY_CARD_WIDTH,
      height: STORY_CARD_HEIGHT,
      borderRadius: 34,
      border: `10px solid ${WHITE}`,
      transform: 'rotate(-2deg)',
      boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
    }),
    box(
      { display: 'flex', marginTop: 44 },
      chip(event.group, copy.groups[event.group], 34),
    ),
    box(
      {
        display: 'block',
        marginTop: 22,
        maxWidth: 680,
        fontSize: title.length > 42 ? 60 : 72,
        fontWeight: 900,
        lineHeight: 1.06,
        lineClamp: 3,
      },
      title,
    ),
    infoRow('calendar', dayAndTime(event, language), { marginTop: 22 }),
    infoRow('pin', slideText(event.venueName), { marginTop: 10 }),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'flex-start', marginTop: 28 },
      swipePill(storyCall(copy.join), BRAND, WHITE),
    ),
  );
}

/*
 * The slide: its background, the absolutely placed layers (lights, the
 * capybara, a backdrop picture), then the content in a column. Like a
 * browser, Satori paints positioned boxes over static ones, so the content
 * is positioned too, which puts it over the layers before it.
 */
function frame(
  background: string,
  layers: Child[],
  ...content: Child[]
): SlideNode {
  return canvas(SLIDE_SIZE, PADDING, background, layers, ...content);
}

function canvas(
  size: Size,
  padding: string | number,
  background: string,
  layers: Child[],
  ...content: Child[]
): SlideNode {
  return box(
    {
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      width: size.width,
      height: size.height,
      color: WHITE,
      fontFamily: FONT_FAMILY,
      ...(background.startsWith('linear-gradient')
        ? { backgroundImage: background }
        : { backgroundColor: background }),
    },
    ...layers,
    // Grows to the picture's height; a height of 100% would add the padding.
    box(
      {
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        flexGrow: 1,
        padding,
      },
      ...content,
    ),
  );
}

function header(page: SlidePage, logo: string): SlideNode {
  return box(
    {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
    },
    brand(logo),
    box(
      { display: 'flex', alignItems: 'center', gap: 20 },
      box({ fontSize: 32, fontWeight: 800, color: LILAC }, HANDLE),
      box(
        {
          display: 'flex',
          padding: '10px 24px',
          borderRadius: 999,
          backgroundColor: 'rgba(10, 4, 30, 0.55)',
          fontSize: 30,
          fontWeight: 800,
        },
        `${page.number}/${page.total}`,
      ),
    ),
  );
}

/* Tulum's logo and name. */
function brand(logo: string): SlideNode {
  return box(
    { display: 'flex', alignItems: 'center', gap: 16 },
    image(logo, { width: 67, height: 56 }),
    box({ fontSize: 50, fontWeight: 900, letterSpacing: -0.5 }, 'tulum'),
  );
}

/* A soft light behind the content. */
function glow(left: number, top: number, size: number, color: string) {
  return box({
    position: 'absolute',
    left,
    top,
    width: size,
    height: size,
    backgroundImage: `radial-gradient(circle, ${color} 0%, rgba(0, 0, 0, 0) 70%)`,
  });
}

interface HighlightColors {
  background: string;
  text: string;
  glow: string;
}

const VIOLET_HIGHLIGHT: HighlightColors = {
  background: VIOLET,
  text: WHITE,
  glow: 'rgba(139, 92, 246, 0.85)',
};

const GOLD_HIGHLIGHT: HighlightColors = {
  background: GOLD,
  text: NIGHT,
  glow: 'rgba(255, 209, 102, 0.7)',
};

/* About how wide Nunito Black's letters and spaces are, in ems. Satori
 * can't measure text, so the lines that are longer in Serbian or Russian
 * are fitted by these; Cyrillic letters are the widest. */
const LETTER_EMS = 0.56;
const CYRILLIC_LETTER_EMS = 0.62;
const SPACE_EMS = 0.25;

/* What a highlight adds to its line, in ems: its padding. */
const HIGHLIGHT_EMS = 0.48;

/* About how many ems wide `text` is. */
function textEms(text: string): number {
  let ems = 0;
  for (const letter of text) {
    if (letter === ' ') ems += SPACE_EMS;
    else if (/\p{Script=Cyrillic}/u.test(letter)) ems += CYRILLIC_LETTER_EMS;
    else ems += LETTER_EMS;
  }
  return ems;
}

/**
 * The size, at most `size`, at which `text` fits on one line of the
 * slide's width; `extraEms` is what else the line holds.
 */
function fittedSize(text: string, size: number, extraEms = 0): number {
  return Math.min(size, Math.floor(CONTENT_WIDTH / (textEms(text) + extraEms)));
}

/* The groups' chips on the week's covers: smaller than the other slides',
 * and smaller still for longer names, so that five fit a row. */
function groupChips(
  groups: readonly EventGroup[],
  language: InstagramLanguage,
): SlideNode {
  const labels = groups.map((group) => COPY[language].groupsShort[group]);
  // A chip's padding and the gap after its icon, and the gaps between chips.
  const fixed = labels.length * 58 + (labels.length - 1) * 12;
  const ems = labels.reduce((sum, label) => sum + textEms(label) + 1.05, 0);
  const size = Math.min(30, Math.floor((CONTENT_WIDTH - fixed) / ems));
  return box(
    { display: 'flex', gap: 12, flexWrap: 'wrap' },
    ...groups.map((group, i) => chip(group, labels[i], size, '12px 22px')),
  );
}

/* A story's call to action, "Join on tulum-app.com", on two lines when one
 * would reach the capybara. */
function storyCall(join: string): string | string[] {
  const line = `${join} ${WEBSITE}`;
  // The pill's padding, gap and arrow add 130 px.
  return textEms(line) * 42 + 130 <= STORY_CALL_WIDTH ? line : [join, WEBSITE];
}

/* The closing slide's words: two lines, then "Find [your vibe.]", all at
 * the size the longest fits at. */
function closingLines(
  [first, second, plain, highlighted]: readonly [
    string,
    string,
    string,
    string,
  ],
  colors: HighlightColors,
): SlideNode {
  const size = Math.min(
    fittedSize(first, 100),
    fittedSize(second, 100),
    fittedSize(`${plain} ${highlighted}`, 100, HIGHLIGHT_EMS),
  );
  const line = { fontSize: size, fontWeight: 900, lineHeight: 1.08 };
  return box(
    { display: 'flex', flexDirection: 'column', marginTop: 64 },
    box(line, first),
    box(line, second),
    box(
      { ...line, display: 'flex', alignItems: 'center', gap: 24 },
      plain,
      highlight(highlighted, size, colors),
    ),
  );
}

/* "Fri 4 Dec · 22:00": an event's day and time, or the day alone when the
 * source gave no time (midnight is what the sources store then). */
function dayAndTime(event: PostEvent, language: InstagramLanguage): string {
  const day = formatDay(event.startsAt, language);
  const time = formatTime(event.startsAt);
  return time === '00:00' ? day : `${day} · ${time}`;
}

/* A word on a glowing pill, as in "in Belgrade". */
function highlight(
  text: string,
  fontSize: number,
  colors = VIOLET_HIGHLIGHT,
): SlideNode {
  return box(
    {
      display: 'flex',
      padding: `${Math.round(fontSize * 0.04)}px ${Math.round(fontSize * 0.24)}px ${Math.round(fontSize * 0.1)}px`,
      borderRadius: Math.round(fontSize * 0.36),
      backgroundColor: colors.background,
      color: colors.text,
      boxShadow: `0 0 48px ${colors.glow}`,
    },
    text,
  );
}

function dateChip(
  text: string,
  fontSize: number,
  style: Style = {},
): SlideNode {
  return box(
    {
      display: 'flex',
      alignSelf: 'flex-start',
      alignItems: 'center',
      gap: 16,
      marginTop: 40,
      padding: '14px 30px',
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      fontSize,
      fontWeight: 800,
      ...style,
    },
    icon('calendar', WHITE, fontSize),
    text,
  );
}

/* The New Year countdown: "12 days to go" on a gold pill. */
function countdownChip(text: string, fontSize: number): SlideNode {
  return box(
    {
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      padding: '14px 30px',
      borderRadius: 999,
      backgroundColor: GOLD,
      color: NIGHT,
      fontSize,
      fontWeight: 900,
      boxShadow: '0 0 40px rgba(255, 209, 102, 0.6)',
    },
    icon('sparkles', NIGHT, fontSize),
    text,
  );
}

/* A piece of confetti: left, top, width and height, colour and turn in
 * degrees. A square piece is round. */
type Confetti = [number, number, number, number, string, number];

/* Over the cover's right side, around the title and above the groups. */
const COVER_CONFETTI: readonly Confetti[] = [
  [930, 150, 12, 34, GOLD, 24],
  [1004, 214, 16, 16, PINK, 0],
  [884, 252, 10, 28, LILAC, -32],
  [968, 400, 12, 34, PINK, 58],
  [818, 470, 14, 14, GOLD, 0],
  [1010, 520, 10, 30, WHITE, -18],
  [742, 588, 12, 34, VIOLET, 40],
  [900, 640, 18, 18, GOLD, 0],
  [1012, 708, 12, 36, GOLD, -50],
  [790, 760, 10, 28, PINK, 12],
  [944, 840, 14, 14, LILAC, 0],
  [736, 900, 12, 34, GOLD, -26],
  [1000, 958, 10, 28, WHITE, 70],
  [860, 1010, 16, 16, PINK, 0],
];

/* Around the closing slide's capybara. */
const CLOSING_CONFETTI: readonly Confetti[] = [
  [96, 640, 12, 34, GOLD, 22],
  [212, 720, 16, 16, PINK, 0],
  [60, 820, 10, 30, LILAC, -36],
  [176, 900, 14, 14, GOLD, 0],
  [90, 1000, 12, 34, WHITE, 52],
  [236, 1060, 10, 28, GOLD, -14],
  [850, 600, 12, 34, PINK, -24],
  [962, 690, 16, 16, GOLD, 0],
  [880, 790, 10, 30, WHITE, 30],
  [1000, 880, 12, 34, GOLD, -60],
  [846, 960, 14, 14, LILAC, 0],
  [960, 1040, 10, 28, PINK, 18],
];

/* Beside the list slide's ask, and around its capybara. */
const RECAP_CONFETTI: readonly Confetti[] = [
  [880, 160, 12, 34, GOLD, 24],
  [990, 250, 16, 16, PINK, 0],
  [930, 340, 10, 28, LILAC, -32],
  [700, 1120, 12, 34, GOLD, -26],
  [640, 1230, 14, 14, PINK, 0],
  [760, 1270, 10, 30, WHITE, 40],
];

/* On either side of a story's picture. */
const STORY_CONFETTI: readonly Confetti[] = [
  [40, 420, 12, 34, GOLD, 24],
  [70, 560, 14, 14, PINK, 0],
  [30, 700, 10, 30, LILAC, -36],
  [76, 860, 16, 16, GOLD, 0],
  [1004, 400, 12, 34, PINK, -30],
  [1030, 540, 16, 16, GOLD, 0],
  [994, 680, 10, 30, WHITE, 44],
  [1036, 830, 12, 34, GOLD, -16],
];

function confetti(pieces: readonly Confetti[]): SlideNode[] {
  return pieces.map(([left, top, width, height, color, turn]) =>
    box({
      position: 'absolute',
      left,
      top,
      width,
      height,
      borderRadius: width === height ? width / 2 : 4,
      backgroundColor: color,
      transform: `rotate(${turn}deg)`,
    }),
  );
}

/* A group's pill: its colour, icon and name. */
function chip(
  group: EventGroup,
  label: string,
  fontSize: number,
  padding = '14px 30px',
): SlideNode {
  const colors = GROUP_COLORS[group];
  return box(
    {
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      padding,
      borderRadius: 999,
      backgroundColor: colors.background,
      color: colors.text,
      fontSize,
      fontWeight: 900,
      boxShadow: `0 0 36px ${colors.background}88`,
    },
    icon(group, colors.text, Math.round(fontSize * 1.05)),
    label,
  );
}

/* A pill with an arrow; given lines, a rounded box with them. */
function swipePill(
  text: string | readonly string[],
  background: string,
  color: string,
  fontSize = 42,
): SlideNode {
  const oneLine = typeof text === 'string';
  return box(
    {
      display: 'flex',
      alignItems: 'center',
      gap: oneLine ? 16 : 28,
      padding: oneLine ? '18px 36px' : '22px 40px',
      borderRadius: oneLine ? 999 : Math.round(fontSize * 0.9),
      backgroundColor: background,
      color,
      fontSize,
      fontWeight: 900,
      boxShadow: `0 0 44px ${background}99`,
    },
    typeof text === 'string'
      ? text
      : box(
          { display: 'flex', flexDirection: 'column', lineHeight: 1.15 },
          ...text.map((line) => box({ display: 'flex' }, line)),
        ),
    icon('arrow', color, fontSize),
  );
}

function infoRow(name: IconName, text: string, style: Style): SlideNode {
  return box(
    { display: 'flex', alignItems: 'center', gap: 16, ...style },
    icon(name, LILAC, 40),
    box(
      {
        display: 'block',
        maxWidth: 600,
        fontSize: 38,
        fontWeight: 800,
        lineClamp: 1,
      },
      text,
    ),
  );
}

function icon(name: IconName, color: string, size: number): SlideNode {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return image(svgDataUri(svg), { width: size, height: size });
}

function box(style: Style, ...children: Child[]): SlideNode {
  return {
    type: 'div',
    props: {
      style,
      children: children.filter(
        (child): child is SlideNode | string =>
          child !== null && child !== false,
      ),
    },
  };
}

function image(src: string, style: Style): SlideNode {
  return { type: 'img', props: { src, style } };
}

function dataUri(type: string, data: Buffer): string {
  return `data:${type};base64,${data.toString('base64')}`;
}

function svgDataUri(svg: string): string {
  return dataUri('image/svg+xml', Buffer.from(svg));
}
