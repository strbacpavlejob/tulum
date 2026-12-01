import {
  byStart,
  CAPTION_CLOSING,
  captionText,
  COMMON_HASHTAGS,
  EventGroup,
  formatDateRange,
  formatDay,
  GROUP_EMOJI,
  GROUP_ORDER,
  isVenueType,
  MAX_CAPTION_LENGTH,
  MAX_MENTIONS,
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
 * SOCIAL_VIDEO_SCHEDULE says otherwise; Sunday has none.
 */
export const DEFAULT_VIDEO_SCHEDULE =
  'mon:week,tue:culture,wed:food,thu:bars,fri:clubs,sat:tonight';

/** The groups of venues a theme's events come from. */
export const THEME_GROUPS: Record<VideoTheme, readonly EventGroup[]> = {
  week: GROUP_ORDER,
  culture: ['culture'],
  food: ['food'],
  bars: ['bars', 'taverns'],
  clubs: ['clubs'],
  tonight: GROUP_ORDER,
};

export const THEME_LABELS: Record<VideoTheme, string> = {
  week: 'This week in Belgrade',
  culture: 'Concerts & culture',
  food: 'Restaurants & cafés',
  bars: 'Bars & taverns',
  clubs: 'Clubs & nightlife',
  tonight: 'Where to go tonight',
};

const THEME_EMOJI: Record<VideoTheme, string> = {
  week: '✨',
  culture: '🎟️',
  food: '🍽️',
  bars: '🍸',
  clubs: '🪩',
  tonight: '🌙',
};

/* The intro's titles; a video never repeats the previous one's. */
const TITLES: Record<VideoTheme, readonly string[]> = {
  week: [
    'This week in Belgrade',
    "Events you shouldn't miss this week",
    'Your week in Belgrade, sorted',
  ],
  culture: [
    'Concerts & culture this week',
    'Live music in Belgrade this week',
    "Belgrade's stages this week",
  ],
  food: [
    'Looking for your next date spot?',
    'Where to eat out this week',
    'Restaurants & cafés worth a visit',
  ],
  bars: [
    'Bars & taverns this week',
    'Where to drink in Belgrade',
    'Your next round is here',
  ],
  clubs: [
    'Belgrade nightlife this weekend',
    'Where to dance this weekend',
    'Clubs worth staying up for',
  ],
  tonight: [
    'Where to go tonight',
    'Your plans for tonight',
    'Tonight in Belgrade',
  ],
};

/* The outro's calls to action. */
const CTAS: readonly string[] = [
  'Find events. Meet new people.',
  'Join an event. Meet who is there.',
  'See who is going. Then go too.',
  'Find events. Meet new people. Discover Tulum.',
];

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

const LONG_DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
});

/** Under the intro's title: "30 Nov – 6 Dec", or "Saturday 5 Dec" tonight. */
export function videoSubtitle(theme: VideoTheme, window: VideoWindow): string {
  if (theme === 'tonight') {
    return LONG_DAY.format(new Date(`${window.date}T12:00:00Z`)).replace(
      ',',
      '',
    );
  }
  return formatDateRange({
    date: window.date,
    weekday: new Date(`${window.date}T00:00:00Z`).getUTCDay(),
    lastDate: window.lastDate,
    from: window.from,
    until: window.until,
  });
}

/** What an event's scene calls its day: "Fri 4 Dec", or "Tonight" tonight. */
export function sceneDay(
  theme: VideoTheme,
  startsAt: string,
  publishAt: Date,
): string {
  return theme === 'tonight'
    ? storyDay(startsAt, publishAt)
    : formatDay(startsAt);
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

export function titleOptions(theme: VideoTheme): readonly string[] {
  return TITLES[theme];
}

export function ctaOptions(): readonly string[] {
  return CTAS;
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

/* The caption's first line, as the carousels' open: an ask in capitals to
 * send or save it. */
const REEL_HOOKS = [
  'SEND THIS TO YOUR CREW 👯',
  'SAVE THIS FOR LATER 📌',
  'SEND THIS TO YOUR GROUP CHAT 💬',
];

const REEL_QUESTION = 'Which one are you going to? 👇';

/* Two per theme after #beograd #belgrade #tulumapp: Instagram counts 5. */
const THEME_HASHTAGS: Record<VideoTheme, string[]> = {
  week: ['#beogradnocu', '#gdeizaci'],
  culture: ['#livemusic', '#koncert'],
  food: ['#belgradefood', '#beogradrestorani'],
  bars: ['#beogradnocu', '#kafana'],
  clubs: ['#beogradnocu', '#belgradenightlife'],
  tonight: ['#beogradnocu', '#gdeizaci'],
};

export interface CaptionEvent {
  title: string;
  venueName: string;
  instagramHandle: string | null;
  group: EventGroup;
  /** The scene's day, e.g. "Fri 4 Dec" or "Tonight". */
  day: string;
}

/**
 * The reel's caption, in the carousels' style: an ask to send or save it,
 * the title and days, a line per event with the venue tagged, a question,
 * how Tulum works, the music's credit when its license asks for one, and
 * five hashtags. Event lines past Instagram's limits are dropped.
 */
export function buildReelCaption(
  theme: VideoTheme,
  date: string,
  subtitle: string,
  events: readonly CaptionEvent[],
  musicCredit: string | null,
): string {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const opening = `${REEL_HOOKS[day % REEL_HOOKS.length]}\n${THEME_LABELS[theme]} ${THEME_EMOJI[theme]} ${subtitle}`;
  let mentions = 0;
  const lines = events.map((event) => {
    const tagged = event.instagramHandle !== null && mentions < MAX_MENTIONS;
    if (tagged) mentions += 1;
    const venue = tagged
      ? `@${event.instagramHandle}`
      : captionText(event.venueName);
    return `${GROUP_EMOJI[event.group]} ${event.day} · ${captionText(event.title)} at ${venue}`;
  });
  const tail = [
    REEL_QUESTION,
    CAPTION_CLOSING,
    musicCredit ? `🎵 ${musicCredit}` : null,
    [...COMMON_HASHTAGS, ...THEME_HASHTAGS[theme]].join(' '),
  ].filter((part): part is string => part !== null);
  const caption = (eventLines: string[]) =>
    [opening, eventLines.join('\n'), ...tail].join('\n\n');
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
): string {
  const lines = events.map(
    (event) =>
      `${GROUP_EMOJI[event.group]} ${event.day} · ${captionText(event.title)} @ ${captionText(event.venueName)}`,
  );
  return [
    `${THEME_LABELS[theme]} ${THEME_EMOJI[theme]} ${subtitle}`,
    lines.join('\n'),
    'Find events and meet the people going on Tulum 👉 tulum-app.com',
    musicCredit ? `🎵 ${musicCredit}` : null,
    [...COMMON_HASHTAGS, ...THEME_HASHTAGS[theme], '#fyp'].join(' '),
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
