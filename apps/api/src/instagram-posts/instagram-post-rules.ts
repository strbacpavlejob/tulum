import {
  addCalendarDays,
  calendarDateInZone,
  normalizeText,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import {
  byLanguage,
  capitalized,
  COPY,
  InstagramLanguage,
} from './instagram-copy';

/*
 * The weekly Instagram posts' rules: which post goes out on which day, which
 * events it shows and its caption. No I/O, so the specs cover all of it.
 */

/** Posts are planned in Belgrade time: their days, weeks and event times. */
export const POST_TIME_ZONE = 'Europe/Belgrade';

export type EventGroup = 'bars' | 'taverns' | 'clubs' | 'food' | 'culture';

/** A post shows one group's events, or with 'week' every group's. */
export type PostKind = 'week' | EventGroup;

export const POST_KINDS: readonly PostKind[] = [
  'week',
  'bars',
  'taverns',
  'clubs',
  'food',
  'culture',
];

/** venues.venue_type, the venue_type_enum values. */
export type VenueType =
  | 'bar'
  | 'tavern'
  | 'club'
  | 'restaurant'
  | 'cafe'
  | 'event_venue';

/** The venue types each group shows; a group's cover shows its first. */
export const GROUP_VENUE_TYPES: Record<EventGroup, readonly VenueType[]> = {
  bars: ['bar'],
  taverns: ['tavern'],
  clubs: ['club'],
  food: ['restaurant', 'cafe'],
  culture: ['event_venue'],
};

/** The order the week's post takes the groups in, one event at a time. */
export const GROUP_ORDER: readonly EventGroup[] = [
  'clubs',
  'bars',
  'taverns',
  'culture',
  'food',
];

export const GROUP_EMOJI: Record<EventGroup, string> = {
  bars: '🍸',
  taverns: '🍺',
  clubs: '🪩',
  food: '🍽️',
  culture: '🎟️',
};

/**
 * Which post goes out on which Belgrade weekday, unless
 * INSTAGRAM_POSTS_SCHEDULE says otherwise. The scrapers run on Monday and
 * Thursday mornings and Monday's brings in most of the week's events, so the
 * week's post goes out on Monday evening; the clubs wait for Friday, when
 * Thursday's scrape has added the weekend's nights, and the taverns for
 * Saturday, their busiest night.
 */
export const DEFAULT_SCHEDULE =
  'mon:week,tue:culture,wed:food,thu:bars,fri:clubs,sat:taverns';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export interface PostSchedule {
  /** The post for each weekday, 0 (Sunday) to 6. */
  byWeekday: Map<number, PostKind>;
  /** Entries that are not "day:kind", left out. */
  invalid: string[];
}

export function isPostKind(value: unknown): value is PostKind {
  return (
    typeof value === 'string' &&
    (POST_KINDS as readonly string[]).includes(value)
  );
}

/**
 * Reads a schedule such as "mon:week,fri:clubs". Unset means
 * DEFAULT_SCHEDULE; "off" or an empty value means no posts.
 */
export function parseSchedule(value: string | undefined): PostSchedule {
  const text = (value ?? DEFAULT_SCHEDULE).trim();
  const byWeekday = new Map<number, PostKind>();
  const invalid: string[] = [];
  if (text === '' || text.toLowerCase() === 'off') {
    return { byWeekday, invalid };
  }

  for (const entry of text.split(',')) {
    if (!entry.trim()) continue;
    const parts = entry.split(':').map((part) => part.trim().toLowerCase());
    const weekday = WEEKDAYS.indexOf(parts[0]);
    if (parts.length !== 2 || weekday === -1 || !isPostKind(parts[1])) {
      invalid.push(entry.trim());
      continue;
    }
    byWeekday.set(weekday, parts[1]);
  }
  return { byWeekday, invalid };
}

/*
 * Slides per post, the cover, the list and the closing slide included,
 * unless INSTAGRAM_POSTS_MAX_SLIDES says otherwise (6 to 20: the fewest
 * holds a post's minimum of 3 events). Meta's publishing guide allows 20,
 * but its error table still says a carousel takes at most 10, so 10 until a
 * post with more has gone through.
 */
export const DEFAULT_MAX_SLIDES = 10;

const MIN_SLIDES = 6;

const MAX_SLIDES_LIMIT = 20;

/** The slides a post may have; its events are three fewer. */
export function maxSlides(value: string | undefined): number {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isInteger(parsed) &&
    parsed >= MIN_SLIDES &&
    parsed <= MAX_SLIDES_LIMIT
    ? parsed
    : DEFAULT_MAX_SLIDES;
}

/* Fewer events than this, and the post doesn't go out. */
export const MIN_EVENTS_PER_POST = 3;

/** When the events a post or story shows may start. */
export interface EventWindow {
  from: Date;
  until: Date;
}

export interface PostWindow extends EventWindow {
  /** The post's day, a Belgrade calendar date (YYYY-MM-DD). */
  date: string;
  /** That day's weekday, 0 (Sunday) to 6. */
  weekday: number;
  /** The week's last day, Sunday (YYYY-MM-DD). */
  lastDate: string;
  /** A post shows events that start from now… */
  from: Date;
  /** …until the week ends, Monday 00:00 in Belgrade. */
  until: Date;
}

/** The rest of the week a post made at `now` covers, Belgrade time. */
export function postWindow(now: Date): PostWindow {
  const date = calendarDateInZone(now, POST_TIME_ZONE);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  // Days to the next Monday; on a Monday, the Monday after.
  const daysLeft = (8 - weekday) % 7 || 7;
  const nextMonday = addCalendarDays(date, daysLeft);
  return {
    date,
    weekday,
    lastDate: addCalendarDays(nextMonday, -1),
    from: now,
    until: zonedTimeToUtc(nextMonday, '00:00', POST_TIME_ZONE),
  };
}

export interface PostEvent {
  id: string;
  title: string;
  /** When the event starts, ISO 8601. */
  startsAt: string;
  /** The event's picture, or its venue's, in the bucket. */
  pictureUrl: string;
  venueId: string;
  venueName: string;
  venueType: VenueType;
  group: EventGroup;
  /** The venue's Instagram username, tagged on its slide; null when unknown. */
  instagramHandle: string | null;
  /** Its Instagram followers, 0 when unknown: venues with more come first. */
  venueFollowers?: number;
  /** Guests going (tickets). */
  guestCount: number;
  /** The event's tags, as the source gave them (the videos match music to them). */
  tags?: string[];
  /** False when the picture is the venue's, because the event has none. */
  ownPicture?: boolean;
}

/** The group a venue type belongs to. */
export function groupOfVenueType(venueType: VenueType): EventGroup {
  const group = GROUP_ORDER.find((g) =>
    GROUP_VENUE_TYPES[g].includes(venueType),
  );
  if (!group) throw new Error(`No post shows venue type ${venueType}`);
  return group;
}

/** Whether a venues.venue_type value is a type the posts show. */
export function isVenueType(value: unknown): value is VenueType {
  return (
    typeof value === 'string' &&
    GROUP_ORDER.some((group) =>
      (GROUP_VENUE_TYPES[group] as readonly string[]).includes(value),
    )
  );
}

/** An event's day in Belgrade, YYYY-MM-DD. */
export function eventDate(event: Pick<PostEvent, 'startsAt'>): string {
  return calendarDateInZone(new Date(event.startsAt), POST_TIME_ZONE);
}

/**
 * The events a post shows, at most maxEvents, in date order. Events at
 * venues with more Instagram followers come first, then events more guests
 * are going to; among equals, ones on a day the post has fewer events on
 * (`spreadBy` can spread them over something else than days). A venue
 * appears once, and so does a title: the same act is often listed at
 * several venues. The week's post takes the groups in turn, so the bars,
 * which have most of the week's events, don't fill it.
 */
export function pickEvents(
  events: readonly PostEvent[],
  kind: PostKind,
  maxEvents: number,
  spreadBy: (event: PostEvent) => string = eventDate,
): PostEvent[] {
  const candidates = events.filter(
    (event) => kind === 'week' || event.group === kind,
  );
  const queues =
    kind === 'week'
      ? GROUP_ORDER.map((group) => candidates.filter((e) => e.group === group))
      : [candidates];
  const dayOf = new Map(candidates.map((event) => [event.id, spreadBy(event)]));

  const picked: PostEvent[] = [];
  const venues = new Set<string>();
  const titles = new Set<string>();
  const perDay = new Map<string | undefined, number>();
  const isNew = (event: PostEvent) =>
    !venues.has(event.venueId) && !titles.has(titleKey(event.title));
  const rank = (a: PostEvent, b: PostEvent) =>
    byFollowers(a, b) ||
    b.guestCount - a.guestCount ||
    (perDay.get(dayOf.get(a.id)) ?? 0) - (perDay.get(dayOf.get(b.id)) ?? 0) ||
    byStart(a, b);

  let tookOne = true;
  while (picked.length < maxEvents && tookOne) {
    tookOne = false;
    for (const queue of queues) {
      if (picked.length >= maxEvents) break;
      const next = queue.filter(isNew).sort(rank)[0];
      if (!next) continue;
      queue.splice(queue.indexOf(next), 1);
      picked.push(next);
      venues.add(next.venueId);
      titles.add(titleKey(next.title));
      const day = dayOf.get(next.id);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
      tookOne = true;
    }
  }
  return picked.sort(byStart);
}

/**
 * What makes two titles the same act: their letters and digits, without
 * accents or case. normalizeText leaves nothing of a Cyrillic title, so such
 * titles are compared as written; otherwise every Cyrillic title would be
 * the same act.
 */
export function titleKey(title: string): string {
  return (
    normalizeText(title) || title.toLowerCase().replace(/\s+/g, ' ').trim()
  );
}

/** Events at venues with more Instagram followers first. */
export function byFollowers(
  a: Pick<PostEvent, 'venueFollowers'>,
  b: Pick<PostEvent, 'venueFollowers'>,
): number {
  return (b.venueFollowers ?? 0) - (a.venueFollowers ?? 0);
}

/** Events in date order. */
export function byStart(a: PostEvent, b: PostEvent): number {
  return (
    Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id)
  );
}

/** An event in the history the Stories and the posts share. */
export interface PromotedEvent {
  eventId: string;
  title: string;
  /**
   * Where it was promoted (instagram-promotion-rules.ts); null for a row
   * from before the channels, which keeps the event out of every channel.
   */
  channel?: 'story' | 'feed' | 'overview' | 'reel' | null;
}

/**
 * The events neither a story nor a post has promoted: an event is promoted
 * once. Another event with a promoted one's title is left out too, as the
 * same act is often listed twice.
 */
export function withoutPromoted<T extends Pick<PostEvent, 'id' | 'title'>>(
  events: readonly T[],
  promoted: readonly PromotedEvent[],
): T[] {
  const ids = new Set(promoted.map((event) => event.eventId));
  const titles = new Set(
    promoted.map((event) => titleKey(event.title)).filter(Boolean),
  );
  return events.filter(
    (event) => !ids.has(event.id) && !titles.has(titleKey(event.title)),
  );
}

const DAY_FORMATS = byLanguage(
  (locale) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: POST_TIME_ZONE,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }),
);

const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: POST_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const CALENDAR_DATE_FORMATS = byLanguage(
  (locale) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    }),
);

/** "Fri 4 Dec", "Pet 4. dec", "Пт, 4 дек.": the event's day in Belgrade. */
export function formatDay(
  startsAt: string,
  language: InstagramLanguage = 'en',
): string {
  return capitalized(
    DAY_FORMATS[language].format(new Date(startsAt)),
    language,
  );
}

/** "22:00", the event's start in Belgrade. */
export function formatTime(startsAt: string): string {
  return TIME_FORMAT.format(new Date(startsAt));
}

/**
 * The days a post covers: "26 – 29 Nov", "30 Nov – 6 Dec" or "29 Nov"; in
 * Serbian "26–29. nov", "30. nov – 6. dec". Intl's own ranges add the year.
 */
export function formatDateRange(
  window: Pick<PostWindow, 'date' | 'lastDate'>,
  language: InstagramLanguage = 'en',
): string {
  const format = CALENDAR_DATE_FORMATS[language];
  const first = new Date(`${window.date}T12:00Z`);
  const last = format.format(new Date(`${window.lastDate}T12:00Z`));
  if (window.date === window.lastDate) return last;
  return window.date.slice(0, 7) === window.lastDate.slice(0, 7)
    ? COPY[language].sameMonthRange(first.getUTCDate(), last)
    : `${format.format(first)} – ${last}`;
}

/* Instagram's "fancy" letters: bold, italic or script ones (𝐓𝐫𝐚𝐧𝐳𝐢𝐭), circled
 * (Ⓣ) and fullwidth (Ｔ). Each one's compatibility form is a plain letter or
 * digit. */
const FANCY_LETTERS =
  /[\u{1D400}-\u{1D7FF}\u{2460}-\u{24FF}\u{FF01}-\u{FF5E}]/gu;

/**
 * Text for the slides. Emoji and flags are left out and fancy letters become
 * plain ones: the slides' font has none of them, and they would show as
 * empty boxes.
 */
export function slideText(value: string): string {
  return value
    .replace(FANCY_LETTERS, (letter) => letter.normalize('NFKC'))
    .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|‍|️|⃣/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Instagram refuses a caption over 2,200 characters or 20 @ tags, and since
 * December 2025 it allows 5 hashtags a post. Its API still took the first
 * post's 8 (26 November 2026), but past 5 they may not count. Titles' own @
 * and # are dropped, so a caption's only tags are a reel's venues and the
 * lists below: a carousel tags its venues on their slides instead. */
export const MAX_CAPTION_LENGTH = 2_200;

export const MAX_MENTIONS = 20;

/**
 * Whether anything Tulum publishes tags or mentions a venue: a carousel
 * slide's tag, a story's mention, a reel caption's @. INSTAGRAM_VENUE_TAGS
 * "on" (or true, 1, yes) allows them; unset or anything else allows none.
 * Off by default since Instagram warned the account for automated behaviour
 * on 14 December 2026, after it had tagged some 20 venues a day. With it on,
 * a story still mentions only the venues INSTAGRAM_STORY_MENTIONS lists.
 */
/**
 * Reads INSTAGRAM_ENABLED, the switch for every scheduled Instagram job
 * (posts, stories, the New Year campaign, reels, cleanup): on unless it
 * says false, 0, no or off. The admin routes work either way.
 */
export function instagramEnabled(value: string | undefined): boolean {
  return !['false', '0', 'no', 'off'].includes(
    (value ?? '').trim().toLowerCase(),
  );
}

export function venueTagsEnabled(value: string | undefined): boolean {
  return ['on', 'true', '1', 'yes'].includes(
    (value ?? '').trim().toLowerCase(),
  );
}

const MAX_TITLE_LENGTH = 80;

/* The city's tag, the one broad tag a post has, as its readers would search
 * for it: Belgrade's venues and @belgradish use both spellings most. */
const CITY_HASHTAG: Record<InstagramLanguage, string> = {
  en: '#belgrade',
  sr: '#beograd',
  ru: '#belgrade',
};

const BRAND_HASHTAG = '#tulumapp';

/* The tags Belgrade's venues give such events. A post takes the first and
 * one of the others, after the city's and ours. */
const HASHTAGS: Record<PostKind, readonly string[]> = {
  week: ['#beogradnocu', '#gdeizaci', '#belgradenightlife', '#livemusic'],
  bars: ['#belgradebars', '#beogradnocu', '#belgradenightlife', '#gdeizaci'],
  taverns: ['#kafana', '#beogradnocu', '#livemusic', '#gdeizaci'],
  clubs: ['#belgradenightlife', '#beogradnocu', '#gdeizaci'],
  food: ['#belgradefood', '#beogradrestorani', '#gdeizaci'],
  culture: ['#koncert', '#livemusic', '#gdeizaci', '#beogradnocu'],
};

/* Topic tags a post has besides the first of its list. */
const ROTATING_HASHTAG_COUNT = 1;

/**
 * A post's four hashtags: the city's, Tulum's, and two topic tags from
 * `topics`, the first always. Instagram caps a post at five and reads them
 * as labels, not reach; five or more reads as a wall of tags. Instagram
 * reads one set repeated on every post as automated, so the second topic
 * tag moves along by one each week (`date` is YYYY-MM-DD).
 */
export function hashtagLine(
  topics: readonly string[],
  date: string,
  language: InstagramLanguage = 'en',
): string {
  const [main, ...others] = topics;
  // Weeks from Monday 29 December 1969, so that a week starts on a Monday.
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const week = Math.floor((day + 3) / 7);
  const rotating =
    others.length <= ROTATING_HASHTAG_COUNT
      ? others
      : Array.from(
          { length: ROTATING_HASHTAG_COUNT },
          (_, i) => others[(week + i) % others.length],
        );
  return [CITY_HASHTAG[language], BRAND_HASHTAG, main, ...rotating].join(' ');
}

/**
 * The post's caption, as the instagram-agent skill shapes a carousel's
 * (docs/instagram-posts.md): a first line that says what the post lists,
 * how many and when, in the words people search with; a line per event
 * with its venue; how Tulum works; one ask, to send the post to someone
 * or save it; and four hashtags. `total` is what the first line counts:
 * the week's events, for Monday's overview, which lists only some.
 */
export function buildCaption(
  kind: PostKind,
  events: readonly PostEvent[],
  window: PostWindow,
  language: InstagramLanguage = 'en',
  total = events.length,
): string {
  const copy = COPY[language];
  const range = formatDateRange(window, language);
  const hook =
    kind === 'week'
      ? copy.weekHook(total, range)
      : copy.groupHook(kind, total, range);
  // One ask: a second one (a question for the comments) halves both. It
  // doesn't ask for tags: Instagram ranks "tag a friend" down as bait.
  return captionWithEvents(
    hook,
    events,
    [
      copy.closingLine,
      captionHook(window.date, copy.captionHooks[kind]),
      hashtagLine(HASHTAGS[kind], window.date, language),
    ],
    language,
  );
}

/**
 * A caption: its opening, a line per event with its venue's name, then the
 * rest, each part a paragraph. An event's line names its day ("Fri 4 Dec"),
 * or what `when` gives, without an emoji in front: a list of emoji bullets
 * is what makes a caption read as a template. Event lines past Instagram's
 * limit are left to the slides.
 *
 * The venues aren't @-mentioned: each is tagged on its event's slide, and a
 * mention as well would notify it twice. Instagram warned the account for
 * automated behaviour on 14 December 2026, after it had tagged and
 * mentioned some 20 venues a day.
 */
export function captionWithEvents(
  opening: string,
  events: readonly PostEvent[],
  rest: readonly string[],
  language: InstagramLanguage = 'en',
  when: (event: PostEvent) => string = (event) =>
    formatDay(event.startsAt, language),
): string {
  const separator = COPY[language].venueSeparator;
  const lines = events.map(
    (event) =>
      `${when(event)} - ${captionText(event.title)}${separator}${captionText(event.venueName)}`,
  );

  const caption = (eventLines: string[]) =>
    plainTypography([opening, eventLines.join('\n'), ...rest].join('\n\n'));
  while (lines.length > 0 && caption(lines).length > MAX_CAPTION_LENGTH) {
    lines.pop();
  }
  return caption(lines);
}

/**
 * A caption's characters as a phone keyboard types them: straight quotes
 * and apostrophes, a hyphen between the days of a range ("4-10 Jan") and
 * for other en dashes. Typeset characters nobody types are what makes
 * generated text look generated (the instagram-agent skill's ig-human).
 * The slides keep their typography: they are pictures.
 */
export function plainTypography(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/(\d)\s*\u2013\s*(\d)/g, '$1-$2')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...');
}

/**
 * The ask a post made on `date` (YYYY-MM-DD) opens with: the caption's first
 * line, the one the feed shows before "more". It asks to send or save the
 * post, in capitals, the way @belgradish's most liked lists open: sends and
 * saves bring a post to people who don't follow the account. A send ask
 * names whom to send it to ("the friend who never leaves before 5"), since a
 * reader who can picture that person sends it more often than one asked to
 * send it to "a friend". The asks take turns by day.
 */
export function captionHook(date: string, hooks: readonly string[]): string {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  return hooks[day % hooks.length];
}

/* A title or venue name in the caption: on one line, without @ or #, and
 * at most MAX_TITLE_LENGTH characters. */
export function captionText(value: string): string {
  const text = value.replace(/[@#]/g, '').replace(/\s+/g, ' ').trim();
  return text.length > MAX_TITLE_LENGTH
    ? `${text.slice(0, MAX_TITLE_LENGTH - 3).trimEnd()}...`
    : text;
}
