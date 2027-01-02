import {
  byLanguage,
  capitalized,
  COPY,
  InstagramLanguage,
} from '../instagram-posts/instagram-copy';
import {
  byStart,
  captionHook,
  captionText,
  hashtagLine,
  EventGroup,
  formatDateRange,
  formatDay,
  GROUP_EMOJI,
  GROUP_ORDER,
  isVenueType,
  MAX_CAPTION_LENGTH,
  MAX_MENTIONS,
  plainTypography,
  POST_TIME_ZONE,
  PostEvent,
  postWindow,
} from '../instagram-posts/instagram-post-rules';
import {
  hasStoryTitle,
  MIN_LEAD_MINUTES,
  pickStoryEvents,
  storyDay,
} from '../instagram-posts/instagram-story-rules';
import {
  addCalendarDays,
  normalizeText,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import { REEL_COPY } from './social-video-copy';
import type { VideoTemplate, VideoTheme } from './video-props';

/*
 * The daily videos' rules: which video goes out on which day, which events
 * it shows, its title, call to action and captions, and when a failed step
 * is tried again. No I/O, so the specs cover all of it. Times are
 * Belgrade's, like the Instagram posts'.
 */

export const VIDEO_THEMES: readonly VideoTheme[] = [
  'week',
  'culture',
  'food',
  'bars',
  'clubs',
  'tonight',
];

/**
 * Which video goes out on which Belgrade weekday, unless
 * SOCIAL_VIDEO_SCHEDULE says otherwise: three a week since Instagram warned
 * the account for automated behaviour on 14 December 2026 (it had been six,
 * Monday to Saturday, with culture, food and tonight's too).
 */
export const DEFAULT_VIDEO_SCHEDULE = 'mon:week,wed:bars,fri:clubs';

/** The groups of venues a theme's events come from. */
export const THEME_GROUPS: Record<VideoTheme, readonly EventGroup[]> = {
  week: GROUP_ORDER,
  culture: ['culture'],
  food: ['food'],
  bars: ['bars', 'taverns'],
  clubs: ['clubs'],
  tonight: GROUP_ORDER,
};

const THEME_EMOJI: Record<VideoTheme, string> = {
  week: '✨',
  culture: '🎟️',
  food: '🍽️',
  bars: '🍸',
  clubs: '🪩',
  tonight: '🌙',
};

export function isVideoTheme(value: unknown): value is VideoTheme {
  return (
    typeof value === 'string' &&
    (VIDEO_THEMES as readonly string[]).includes(value)
  );
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export interface VideoSchedule {
  /** The theme for each weekday, 0 (Sunday) to 6. */
  byWeekday: Map<number, VideoTheme>;
  /** Entries that are not "day:theme", left out. */
  invalid: string[];
}

/**
 * Reads a schedule such as "mon:week,sat:tonight". Unset means
 * DEFAULT_VIDEO_SCHEDULE; "off" or an empty value means no videos.
 */
export function parseVideoSchedule(value: string | undefined): VideoSchedule {
  const text = (value ?? DEFAULT_VIDEO_SCHEDULE).trim();
  const byWeekday = new Map<number, VideoTheme>();
  const invalid: string[] = [];
  if (text === '' || text.toLowerCase() === 'off') {
    return { byWeekday, invalid };
  }
  for (const entry of text.split(',')) {
    if (!entry.trim()) continue;
    const parts = entry.split(':').map((part) => part.trim().toLowerCase());
    const weekday = WEEKDAYS.indexOf(parts[0]);
    if (parts.length !== 2 || weekday === -1 || !isVideoTheme(parts[1])) {
      invalid.push(entry.trim());
      continue;
    }
    byWeekday.set(weekday, parts[1]);
  }
  return { byWeekday, invalid };
}

/** The theme of a Belgrade date (YYYY-MM-DD), or null for no video. */
export function themeOn(
  date: string,
  schedule: VideoSchedule,
): VideoTheme | null {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return schedule.byWeekday.get(weekday) ?? null;
}

/** Reads "9:00" or "09:00" as "09:00"; anything else is the fallback. */
export function parseTimeOfDay(
  value: string | undefined,
  fallback: string,
): string {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(value ?? '');
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return fallback;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export interface VideoWindow {
  /** The video's Belgrade date. */
  date: string;
  /** The last day it covers. */
  lastDate: string;
  /** When it goes out. */
  publishAt: Date;
  /** Its events start from an hour after it goes out… */
  from: Date;
  /** …until the week ends, or, for tonight's, until 06:00 the next morning. */
  until: Date;
}

/** The events a theme's video made for `date` covers. */
export function videoWindow(
  theme: VideoTheme,
  date: string,
  publishTime: string,
): VideoWindow {
  const publishAt = zonedTimeToUtc(date, publishTime, POST_TIME_ZONE);
  const from = new Date(publishAt.getTime() + MIN_LEAD_MINUTES * 60_000);
  if (theme === 'tonight') {
    return {
      date,
      lastDate: date,
      publishAt,
      from,
      until: zonedTimeToUtc(addCalendarDays(date, 1), '06:00', POST_TIME_ZONE),
    };
  }
  const week = postWindow(publishAt);
  return { date, lastDate: week.lastDate, publishAt, from, until: week.until };
}

const LONG_DAYS = byLanguage(
  (locale) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }),
);

/** Under the intro's title: "30 Nov – 6 Dec", or "Saturday 5 Dec" tonight. */
export function videoSubtitle(
  theme: VideoTheme,
  window: VideoWindow,
  language: InstagramLanguage = 'en',
): string {
  if (theme === 'tonight') {
    const day = LONG_DAYS[language].format(
      new Date(`${window.date}T12:00:00Z`),
    );
    return capitalized(day.replace(',', ''), language);
  }
  return formatDateRange(
    { date: window.date, lastDate: window.lastDate },
    language,
  );
}

/** What an event's scene calls its day: "Fri 4 Dec", or "Tonight" tonight. */
export function sceneDay(
  theme: VideoTheme,
  startsAt: string,
  publishAt: Date,
  language: InstagramLanguage = 'en',
): string {
  return theme === 'tonight'
    ? storyDay(startsAt, publishAt, language)
    : formatDay(startsAt, language);
}

/** The events a theme can show: its groups' events with a title to show. */
export function themeEvents<T extends PostEvent>(
  events: readonly T[],
  theme: VideoTheme,
): T[] {
  const groups = THEME_GROUPS[theme];
  return events.filter(
    (event) =>
      groups.includes(event.group) &&
      isVenueType(event.venueType) &&
      hasStoryTitle(event),
  );
}

/** An earlier video's theme and events, from the history. */
export interface ShownVideo {
  theme: VideoTheme;
  events: { id: string; title: string }[];
}

/**
 * Leaves out events an earlier video showed, and other events with their
 * title (the same act is often listed twice). A reminder theme, such as
 * Saturday's tonight, may show again what other themes showed, but not
 * what an earlier video of its own theme did.
 */
export function withoutShownEvents<T extends Pick<PostEvent, 'id' | 'title'>>(
  events: readonly T[],
  shown: readonly ShownVideo[],
  theme: VideoTheme,
  reminderThemes: readonly VideoTheme[],
): T[] {
  const relevant = reminderThemes.includes(theme)
    ? shown.filter((video) => video.theme === theme)
    : shown;
  const ids = new Set(
    relevant.flatMap((video) => video.events.map((e) => e.id)),
  );
  const titles = new Set(
    relevant
      .flatMap((video) => video.events.map((e) => normalizeText(e.title)))
      .filter(Boolean),
  );
  return events.filter(
    (event) => !ids.has(event.id) && !titles.has(normalizeText(event.title)),
  );
}

/**
 * The events of a video, at most `max`, in date order: picked at random as
 * the stories pick theirs (never two at a venue or with a title, groups in
 * turn, venues of the last day's videos last), events with a picture of
 * their own before ones that show their venue's.
 */
export function pickVideoEvents<T extends PostEvent>(
  events: readonly T[],
  max: number,
  {
    recentVenueIds = new Set<string>(),
    random = Math.random,
  }: { recentVenueIds?: ReadonlySet<string>; random?: () => number } = {},
): T[] {
  const own = events.filter((event) => event.ownPicture !== false);
  const others = events.filter((event) => event.ownPicture === false);
  const picks = pickStoryEvents(own, max, { recentVenueIds, random }) as T[];
  if (picks.length < max) {
    picks.push(
      ...(pickStoryEvents(others, max, {
        picked: picks,
        recentVenueIds,
        random,
      }) as T[]),
    );
  }
  return picks.sort(byStart);
}

/** One of options at random, never `previous` when there is another. */
export function pickVariation(
  options: readonly string[],
  previous: string | null | undefined,
  random: () => number = Math.random,
): string {
  const fresh = options.filter((option) => option !== previous);
  const pool = fresh.length > 0 ? fresh : options;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export function titleOptions(
  theme: VideoTheme,
  language: InstagramLanguage = 'en',
): readonly string[] {
  return REEL_COPY[language].titles[theme];
}

export function ctaOptions(
  language: InstagramLanguage = 'en',
): readonly string[] {
  return REEL_COPY[language].ctas;
}

/* The template each theme looks best in; the week's alternates. */
const THEME_TEMPLATE: Record<VideoTheme, VideoTemplate | 'alternate'> = {
  week: 'alternate',
  culture: 'pop',
  food: 'pop',
  bars: 'night',
  clubs: 'night',
  tonight: 'night',
};

/** The template for a video, among those SOCIAL_VIDEO_TEMPLATES allows. */
export function pickTemplate(
  theme: VideoTheme,
  date: string,
  allowed: readonly VideoTemplate[],
): VideoTemplate {
  const preferred = THEME_TEMPLATE[theme];
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const wanted =
    preferred === 'alternate'
      ? Math.floor(day / 7) % 2 === 0
        ? 'night'
        : 'pop'
      : preferred;
  return allowed.includes(wanted) ? wanted : (allowed[0] ?? 'night');
}

/* A theme's topic tags; a reel takes the first and two of the others after
 * the city's and ours, as the posts do (hashtagLine), and a TikTok the
 * first two. */
const THEME_HASHTAGS: Record<VideoTheme, readonly string[]> = {
  week: ['#beogradnocu', '#gdeizaci', '#belgradenightlife', '#livemusic'],
  culture: ['#koncert', '#livemusic', '#gdeizaci', '#beogradnocu'],
  food: ['#belgradefood', '#beogradrestorani', '#gdeizaci'],
  bars: ['#beogradnocu', '#kafana', '#belgradebars', '#gdeizaci'],
  clubs: ['#beogradnocu', '#belgradenightlife', '#gdeizaci'],
  tonight: ['#beogradnocu', '#gdeizaci', '#belgradenightlife', '#livemusic'],
};

/* TikTok's tags before a theme's two and #fyp: both spellings of the city,
 * and ours. */
const TIKTOK_HASHTAGS = ['#beograd', '#belgrade', '#tulumapp'];

/* The send asks a theme's caption opens with: the weekly posts' for the
 * same events, the bars' for bars and taverns, and its own for tonight. */
function reelHooks(
  theme: VideoTheme,
  language: InstagramLanguage,
): readonly string[] {
  return theme === 'tonight'
    ? REEL_COPY[language].tonightHooks
    : COPY[language].captionHooks[theme];
}

/**
 * The ask a reel made on `date` opens its caption with, to send it to
 * someone the viewer can picture or to save it. The video says it too, on
 * the card before the outro (without the emoji): the skills put the send
 * ask at the end of a reel, on screen, with a beat of its own.
 */
export function reelAsk(
  theme: VideoTheme,
  date: string,
  language: InstagramLanguage = 'en',
): string {
  return captionHook(date, reelHooks(theme, language));
}

/* The caption's asks that ask to save the reel, not to send it. */
const SAVE_ASK = /^(save|sačuvaj|сохраните)/i;

/**
 * What the card before the outro says: the caption's ask, in six words or
 * fewer, as on-screen text is read at arm's length before it is heard (the
 * instagram-agent skill's ig-reel): "Send this to your crew", or "Save this
 * for later" on the days the caption asks to save.
 */
export function reelAskCard(
  theme: VideoTheme,
  date: string,
  language: InstagramLanguage = 'en',
): string {
  const { askCard } = REEL_COPY[language];
  return SAVE_ASK.test(reelAsk(theme, date, language))
    ? askCard.save
    : askCard.send;
}

export interface CaptionEvent {
  title: string;
  venueName: string;
  instagramHandle: string | null;
  group: EventGroup;
  /** The scene's day, e.g. "Fri 4 Dec" or "Tonight". */
  day: string;
}

/**
 * The reel's caption. The video carries the hook, so the caption opens with
 * its one ask, to send it to someone or save it (the instagram-agent
 * skill's "job A"); then what it shows and when, in the words people
 * search with (the weekly posts' first line), a line per event with the
 * venue tagged (with `tagVenues`; otherwise named), how Tulum works, the
 * music's credit when its license asks for one, and four hashtags. Event
 * lines past Instagram's limits are dropped.
 */
export function buildReelCaption(
  theme: VideoTheme,
  date: string,
  subtitle: string,
  events: readonly CaptionEvent[],
  musicCredit: string | null,
  language: InstagramLanguage = 'en',
  tagVenues = true,
): string {
  const copy = REEL_COPY[language];
  const heading =
    theme === 'tonight'
      ? copy.tonightLine(subtitle)
      : theme === 'week'
        ? COPY[language].weekHook(events.length, subtitle)
        : COPY[language].groupHook(theme, events.length, subtitle);
  const opening = `${reelAsk(theme, date, language)}\n${heading}`;
  const separator = COPY[language].venueSeparator;
  let mentions = 0;
  const lines = events.map((event) => {
    const tagged =
      tagVenues && event.instagramHandle !== null && mentions < MAX_MENTIONS;
    if (tagged) mentions += 1;
    const venue = tagged
      ? `@${event.instagramHandle}`
      : captionText(event.venueName);
    return `${event.day} - ${captionText(event.title)}${separator}${venue}`;
  });
  const tail = [
    COPY[language].closingLine,
    musicCredit ? `🎵 ${musicCredit}` : null,
    hashtagLine(THEME_HASHTAGS[theme], date, language),
  ].filter((part): part is string => part !== null);
  const caption = (eventLines: string[]) =>
    plainTypography([opening, eventLines.join('\n'), ...tail].join('\n\n'));
  while (lines.length > 0 && caption(lines).length > MAX_CAPTION_LENGTH) {
    lines.pop();
  }
  return caption(lines);
}

/**
 * The TikTok caption for the manual post: no @ tags (the venues' TikTok
 * names aren't known), the music's credit, and the hashtags.
 */
export function buildTikTokCaption(
  theme: VideoTheme,
  subtitle: string,
  events: readonly CaptionEvent[],
  musicCredit: string | null,
  language: InstagramLanguage = 'en',
): string {
  const copy = REEL_COPY[language];
  const lines = events.map(
    (event) =>
      `${GROUP_EMOJI[event.group]} ${event.day} · ${captionText(event.title)}${copy.tiktokSeparator}${captionText(event.venueName)}`,
  );
  return [
    `${copy.themes[theme]} ${THEME_EMOJI[theme]} ${subtitle}`,
    lines.join('\n'),
    copy.tiktokLine,
    musicCredit ? `🎵 ${musicCredit}` : null,
    [...TIKTOK_HASHTAGS, ...THEME_HASHTAGS[theme].slice(0, 2), '#fyp'].join(
      ' ',
    ),
  ]
    .filter((part): part is string => part !== null)
    .join('\n\n')
    .slice(0, MAX_CAPTION_LENGTH);
}

const MAX_RETRY_MINUTES = 240;

/** How long after the `attempt`th failure a step is tried again: 30, 60, 120… minutes. */
export function retryDelayMinutes(attempt: number): number {
  return Math.min(MAX_RETRY_MINUTES, 30 * 2 ** Math.max(0, attempt - 1));
}

/** The history's key for a date's scheduled video, or a manual one's. */
export function videoKey(date: string, manualRunId?: string): string {
  return manualRunId ? `video:${date}:manual-${manualRunId}` : `video:${date}`;
}

/** The history's key for a TikTok video an admin made on the dashboard. */
export function tiktokVideoKey(date: string, runId: string): string {
  return `tiktok:${date}:${runId}`;
}

/** A reel (the daily video, published by the API) or a TikTok video
 * (made on the dashboard and posted by hand). */
export type VideoKind = 'reel' | 'tiktok';

export function videoKind(key: string): VideoKind {
  return key.startsWith('tiktok:') ? 'tiktok' : 'reel';
}

/** What a day's reel shows when its theme has too few events. */
export const FALLBACK_THEME: VideoTheme = 'week';
