import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import {
  BRAND,
  GROUP_COLORS,
  ICONS,
  LILAC,
  logoSvg,
  NIGHT,
  NIGHT_BACKGROUND,
  VIOLET,
  WHITE,
} from './brand';
import {
  EventGroup,
  formatDay,
  formatTime,
  GROUP_LABELS,
  GROUP_SHORT_LABELS,
  GROUP_VENUE_TYPES,
  PostEvent,
  PostKind,
  slideText,
  VenueType,
} from './instagram-post-rules';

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
 * so text stays out of this band. On today's tall phones the reply field
 * sits under the story, not over it, so the call to action and the capybara
 * go to the bottom (a 16:9 phone, such as the iPhone SE, still covers it). */
export const STORY_SAFE_TOP = 250;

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
  | { type: 'event'; event: PostEvent; picture: Buffer }
  | { type: 'closing' };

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

const PADDING = 64;

/* The capybara on an event's slide, by its venue's type; a group's cover
 * shows its first type's. The week's cover and the closing slide have the
 * landing page's (apps/host/public/images/mascots). */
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

/* Tulum's logo in white, with its cut-outs in the slides' night colour. */
const LOGO_SVG = logoSvg(NIGHT);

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

interface SlideAssets {
  fonts: {
    name: string;
    data: Buffer;
    weight: (typeof FONT_WEIGHTS)[number];
    style: 'normal';
  }[];
  /** Each capybara as a PNG data URI. */
  mascots: Record<Mascot, string>;
  logo: string;
}

let assets: Promise<SlideAssets> | null = null;

/** Draws a slide as a JPEG. */
export async function renderSlide(
  slide: Slide,
  page: SlidePage,
): Promise<Buffer> {
  const loaded = await loadAssets();
  const tree =
    slide.type === 'cover'
      ? coverSlide(slide, page, loaded)
      : slide.type === 'event'
        ? eventSlide(
            slide.event,
            await eventPicture(slide.picture, SLIDE_SIZE),
            page,
            loaded,
          )
        : closingSlide(page, loaded);
  return draw(tree, SLIDE_SIZE, loaded);
}

/** Draws a story as a JPEG. */
export async function renderStory(story: Story): Promise<Buffer> {
  const loaded = await loadAssets();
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

function loadAssets(): Promise<SlideAssets> {
  assets ??= readAssets().catch((error: unknown) => {
    // Let the next post try again.
    assets = null;
    throw error;
  });
  return assets;
}

async function readAssets(): Promise<SlideAssets> {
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

  const mascots = {} as Record<Mascot, string>;
  for (const [mascot, file] of Object.entries(MASCOT_FILES)) {
    const png = await sharp(path.join(ASSETS_DIR, file)).png().toBuffer();
    mascots[mascot as Mascot] = dataUri('image/png', png);
  }
  return { fonts, mascots, logo: svgDataUri(LOGO_SVG) };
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
  { mascots, logo }: SlideAssets,
): SlideNode {
  if (slide.kind === 'week') {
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
        box({ fontSize: 132, fontWeight: 900, lineHeight: 1 }, 'This week'),
        box(
          {
            display: 'flex',
            alignItems: 'center',
            gap: 28,
            marginTop: 18,
            fontSize: 132,
            fontWeight: 900,
            lineHeight: 1,
          },
          'in',
          highlight('Belgrade', 132),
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
        swipePill(`${slide.eventCount} picks`, BRAND, WHITE),
      ),
      // Smaller pills than the other slides', so that five fit a row.
      box(
        { display: 'flex', gap: 12, flexWrap: 'wrap' },
        ...slide.groups.map((group) =>
          chip(group, GROUP_SHORT_LABELS[group], 30, '12px 22px'),
        ),
      ),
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
      'THIS WEEK IN BELGRADE',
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
      GROUP_LABELS[slide.kind],
    ),
    dateChip(slide.dateRange, 46),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'flex-start' },
      swipePill(`${slide.eventCount} picks`, colors.background, colors.text),
    ),
  );
}

function eventSlide(
  event: PostEvent,
  picture: { card: string; backdrop: string },
  page: SlidePage,
  { mascots, logo }: SlideAssets,
): SlideNode {
  const title = slideText(event.title);
  const time = formatTime(event.startsAt);
  // Midnight is what the sources store when they give no time.
  const when =
    time === '00:00'
      ? formatDay(event.startsAt)
      : `${formatDay(event.startsAt)} · ${time}`;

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
      chip(event.group, GROUP_LABELS[event.group], 34),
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
    infoRow('calendar', when, { marginTop: 20 }),
    infoRow('pin', slideText(event.venueName), { marginTop: 10 }),
  );
}

function closingSlide(
  page: SlidePage,
  { mascots, logo }: SlideAssets,
): SlideNode {
  const line = { fontSize: 100, fontWeight: 900, lineHeight: 1.08 };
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
    box(
      { display: 'flex', flexDirection: 'column', marginTop: 64 },
      box(line, 'Discover events.'),
      box(line, 'Meet people.'),
      box(
        { ...line, display: 'flex', alignItems: 'center', gap: 24 },
        'Find',
        highlight('your vibe.', 100),
      ),
    ),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'center' },
      swipePill('tulum-app.com', BRAND, WHITE, 52),
    ),
  );
}

/*
 * A story: the event's picture over a blur of it, its group, title, day and
 * time and venue, its venue type's capybara, and the call to action. The
 * text starts below STORY_SAFE_TOP, and the call to action and the capybara
 * sit at the bottom.
 */
function storyFrame(
  { event, day }: Story,
  picture: { card: string; backdrop: string },
  { mascots, logo }: SlideAssets,
): SlideNode {
  const title = slideText(event.title);
  const time = formatTime(event.startsAt);
  // Midnight is what the sources store when they give no time.
  const when =
    time === '00:00'
      ? formatDay(event.startsAt)
      : `${formatDay(event.startsAt)} · ${time}`;

  return canvas(
    STORY_SIZE,
    `${STORY_SAFE_TOP}px ${PADDING}px ${PADDING}px`,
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
        highlight(day, 46),
      ),
    ),
    image(picture.card, {
      alignSelf: 'center',
      marginTop: 40,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      borderRadius: 34,
      border: `10px solid ${WHITE}`,
      transform: 'rotate(-2deg)',
      boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
    }),
    box(
      { display: 'flex', marginTop: 44 },
      chip(event.group, GROUP_LABELS[event.group], 34),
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
    infoRow('calendar', when, { marginTop: 22 }),
    infoRow('pin', slideText(event.venueName), { marginTop: 10 }),
    box({ flexGrow: 1 }),
    box(
      { display: 'flex', alignSelf: 'flex-start', marginTop: 28 },
      swipePill('Join on tulum-app.com', BRAND, WHITE),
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

/* A word on a glowing violet pill, as in "in Belgrade". */
function highlight(text: string, fontSize: number): SlideNode {
  return box(
    {
      display: 'flex',
      padding: `${Math.round(fontSize * 0.04)}px ${Math.round(fontSize * 0.24)}px ${Math.round(fontSize * 0.1)}px`,
      borderRadius: Math.round(fontSize * 0.36),
      backgroundColor: VIOLET,
      boxShadow: '0 0 48px rgba(139, 92, 246, 0.85)',
    },
    text,
  );
}

function dateChip(text: string, fontSize: number): SlideNode {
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
    },
    icon('calendar', WHITE, fontSize),
    text,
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

function swipePill(
  text: string,
  background: string,
  color: string,
  fontSize = 42,
): SlideNode {
  return box(
    {
      display: 'flex',
      alignItems: 'center',
      gap: 16,
      padding: '18px 36px',
      borderRadius: 999,
      backgroundColor: background,
      color,
      fontSize,
      fontWeight: 900,
      boxShadow: `0 0 44px ${background}99`,
    },
    text,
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
