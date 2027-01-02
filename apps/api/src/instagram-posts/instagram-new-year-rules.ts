import {
  addCalendarDays,
  calendarDateInZone,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import { InstagramLanguage, newYearCopy } from './instagram-copy';
import {
  byFollowers,
  byStart,
  captionWithEvents,
  hashtagLine,
  eventDate,
  EventWindow,
  formatDateRange,
  formatDay,
  formatTime,
  pickEvents,
  POST_TIME_ZONE,
  PostEvent,
  titleKey,
} from './instagram-post-rules';
import { NO_DELAY, PublishDelay } from './instagram-publish-delay';
import {
  MIN_LEAD_MINUTES,
  pickStoryEvents,
  SLOT_WINDOW_MINUTES,
  slotTime,
  StorySlot,
} from './instagram-story-rules';

/*
 * The New Year campaign's rules: carousels and stories of the events on New
 * Year's Eve and New Year's Day, from early December, then of Serbian New
 * Year's, 13 and 14 January (the Julian calendar's), from 2 January. Unlike the weekly posts and the daily stories, the
 * campaign may show an event again: first the events it hasn't shown, then
 * those a format hasn't shown, then, once a format's cooldown is over, the
 * ones shown longest ago. No I/O, so the specs cover all of it. Times are
 * Belgrade's.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The campaign's two formats, as the publishing history names them. */
export type NewYearFormat = 'feed' | 'story';

/** The nights the campaign celebrates: 31 December's, then 13 January's. */
export type NewYearOccasion = 'new-year' | 'serbian-new-year';

export interface NewYearCampaign {
  occasion: NewYearOccasion;
  /** The year that ends: 2026 for the night into 2027, for both nights. */
  year: number;
  /** 31 December, YYYY-MM-DD: the schedules count their days from it. */
  anchor: string;
  /** The night's eve, YYYY-MM-DD: 31 December or 13 January. */
  eve: string;
  /** The day after it, YYYY-MM-DD: 1 or 14 January. */
  newYearsDay: string;
  /** The campaign shows events that start from the eve's 00:00… */
  from: Date;
  /** …until the day after it ends, 2 or 15 January 00:00. */
  until: Date;
}

/**
 * The New Year a moment leads up to: this year's, or in January the one
 * just past; until New Year's Day ends its eve, from 2 January Serbian New
 * Year's.
 */
export function newYearCampaign(now: Date): NewYearCampaign {
  const today = calendarDateInZone(now, POST_TIME_ZONE);
  const [year, month] = today.split('-').map(Number);
  const ending = month === 1 ? year - 1 : year;
  const anchor = `${ending}-12-31`;
  const serbian = today > addCalendarDays(anchor, 1);
  const eve = serbian ? `${ending + 1}-01-13` : anchor;
  return {
    occasion: serbian ? 'serbian-new-year' : 'new-year',
    year: ending,
    anchor,
    eve,
    newYearsDay: addCalendarDays(eve, 1),
    from: zonedTimeToUtc(eve, '00:00', POST_TIME_ZONE),
    until: zonedTimeToUtc(addCalendarDays(eve, 2), '00:00', POST_TIME_ZONE),
  };
}

/** Days from the campaign's eve to a moment's day: -3 on 28 December, 1 on New Year's Day; -3 on 10 January for Serbian New Year. */
export function campaignDay(now: Date, campaign: NewYearCampaign): number {
  return daysBetween(campaign.eve, calendarDateInZone(now, POST_TIME_ZONE));
}

/**
 * When the campaign's carousels go out and how many events each shows,
 * unless INSTAGRAM_NEW_YEAR_POSTS says otherwise: five events every evening
 * from 3 to 14 December. Instagram warned the account for automated
 * behaviour on 14 December, so from the 15th they go out four evenings a
 * week (2026's Tuesdays, Wednesdays, Saturdays and Sundays), one at noon on
 * the eve and one on New Year's Day. Serbian New Year's go out the same way
 * from 5 January (2027's Tuesdays, Wednesdays, Saturdays and Sundays), at
 * noon on the 13th and on the 14th. The weekly post steps aside on those
 * days, so the feed gets one post a day.
 */
export const DEFAULT_NEW_YEAR_POSTS =
  '12-03..12-14@20:00x5; 12-15,12-16,12-19,12-20,12-22,12-23,12-26,12-27,12-29,12-30@20:00x5; 12-31@12:00x5; 01-01@13:00x5; ' +
  '01-05,01-06,01-09,01-10,01-12@20:00x5; 01-13@12:00x5; 01-14@13:00x5';

/**
 * When its stories go out and how many events a run shows, unless
 * INSTAGRAM_NEW_YEAR_STORIES says otherwise: one run an evening, of two
 * events (three from 11 to 14 December), then two runs on the eve and one
 * on New Year's Day; the same for Serbian New Year from 5 January. With the
 * daily stories at 17:00 the account posts 3 or 4 stories a day; before the
 * warning of 14 December it was 8 to 10.
 */
export const DEFAULT_NEW_YEAR_STORIES =
  '12-03..12-10@19:00x2; 12-11..12-14@19:00x3; 12-15..12-30@19:00x2; 12-31@13:00,18:00x2; 01-01@16:00x2; ' +
  '01-05..01-12@19:00x2; 01-13@13:00,18:00x2; 01-14@16:00x2';

/* A run's events when an entry doesn't say: a carousel's five, a story
 * run's three. More than ten in one run would flood the account. */
export const DEFAULT_POST_EVENTS = 5;
export const DEFAULT_STORY_EVENTS = 3;
const MAX_RUN_EVENTS = 10;

/** A time the campaign publishes at, and how many events it shows then. */
export interface NewYearTime {
  /** Days from 31 December: -3 is 28 December, 1 is New Year's Day, 13 is Serbian New Year's Eve. */
  day: number;
  /** "HH:MM" */
  time: string;
  events: number;
}

export interface NewYearSchedule {
  /** In order. */
  times: NewYearTime[];
  /** Entries that are not "days@times" with an optional "xN", left out. */
  invalid: string[];
}

export interface NewYearSchedules {
  posts: NewYearSchedule;
  stories: NewYearSchedule;
}

/** A campaign slot: a scheduled time, and how many events it shows. */
export interface NewYearSlot extends StorySlot {
  events: number;
}

/**
 * Reads a schedule such as "12-03..12-10@19:00x2; 12-31@11:00,16:00x5":
 * entries separated by semicolons, each a list of days (MM-DD, or a range
 * MM-DD..MM-DD, from 1 December to 14 January), the times on them and,
 * after an x, how many events a run then shows (`events` when left out).
 * Unset means `fallback`; "off" or an empty value means none.
 */
export function parseNewYearSchedule(
  value: string | undefined,
  fallback: string,
  events: number,
): NewYearSchedule {
  const text = (value ?? fallback).trim();
  const times = new Map<string, NewYearTime>();
  const invalid: string[] = [];
  if (text === '' || text.toLowerCase() === 'off') {
    return { times: [], invalid };
  }

  for (const entry of text.split(';')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('@');
    const runs =
      parts.length === 2 ? /^(.*?)(?:\s*x\s*(\d+))?$/i.exec(parts[1]) : null;
    const days = runs ? campaignDays(parts[0]) : null;
    const clock = runs ? clockTimes(runs[1]) : null;
    const count = runs?.[2] === undefined ? events : Number(runs[2]);
    if (!days || !clock || count < 1 || count > MAX_RUN_EVENTS) {
      invalid.push(trimmed);
      continue;
    }
    for (const day of days) {
      for (const time of clock) {
        times.set(`${day}@${time}`, { day, time, events: count });
      }
    }
  }
  return {
    times: [...times.values()].sort(
      (a, b) => a.day - b.day || a.time.localeCompare(b.time),
    ),
    invalid,
  };
}

/** The campaign's schedules, from the environment or the defaults. */
export function newYearSchedules(
  env: Record<string, string | undefined> = process.env,
): NewYearSchedules {
  return {
    posts: parseNewYearSchedule(
      env.INSTAGRAM_NEW_YEAR_POSTS,
      DEFAULT_NEW_YEAR_POSTS,
      DEFAULT_POST_EVENTS,
    ),
    stories: parseNewYearSchedule(
      env.INSTAGRAM_NEW_YEAR_STORIES,
      DEFAULT_NEW_YEAR_STORIES,
      DEFAULT_STORY_EVENTS,
    ),
  };
}

/* "12-18,12-21..12-23" as days from New Year's Eve; null if one is wrong. */
function campaignDays(text: string): number[] | null {
  const days: number[] = [];
  for (const item of text.split(',')) {
    const ends = item.split('..').map((part) => dayOfCampaign(part.trim()));
    if (ends.length > 2 || ends.some((day) => day === null)) return null;
    const [first, last = first] = ends as number[];
    if (last < first) return null;
    for (let day = first; day <= last; day += 1) days.push(day);
  }
  return days;
}

/* "12-28" is 3 days before New Year's Eve, "01-01" the day after it and
 * "01-14" the 14th. */
function dayOfCampaign(text: string): number | null {
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(text);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month === 12 && day >= 1 && day <= 31) return day - 31;
  if (month === 1 && day >= 1 && day <= LAST_JANUARY_DAY) return day;
  return null;
}

/* Serbian New Year's Day, the campaign's last. */
const LAST_JANUARY_DAY = 14;

/* "12:00,17:00" as "HH:MM" times; null if one is wrong. */
function clockTimes(text: string): string[] | null {
  const times: string[] = [];
  for (const item of text.split(',')) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(item.trim());
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
    times.push(`${match[1].padStart(2, '0')}:${match[2]}`);
  }
  return times;
}

/**
 * The campaign's slots at the scheduled times, in order; with a delay, each
 * that many minutes after its time.
 */
export function newYearSlots(
  campaign: NewYearCampaign,
  times: readonly NewYearTime[],
  delay: PublishDelay = NO_DELAY,
): NewYearSlot[] {
  return times
    .map(({ day, time, events }) => {
      const date = addCalendarDays(campaign.anchor, day);
      const key = `${date}T${time}`;
      return {
        key,
        date,
        time,
        at: slotTime(date, time, delay(key)),
        events,
      };
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * The slot a run at now belongs to: the latest scheduled time that has
 * passed, if it passed less than SLOT_WINDOW_MINUTES ago, as for the daily
 * stories.
 */
export function dueNewYearSlot(
  now: Date,
  times: readonly NewYearTime[],
  delay: PublishDelay = NO_DELAY,
): NewYearSlot | null {
  const passed = newYearSlots(newYearCampaign(now), times, delay).filter(
    (slot) => slot.at.getTime() <= now.getTime(),
  );
  const latest = passed.at(-1);
  return latest &&
    now.getTime() - latest.at.getTime() < SLOT_WINDOW_MINUTES * MINUTE_MS
    ? latest
    : null;
}

/** The campaign's slots after now, the first `limit`. */
export function nextNewYearSlots(
  now: Date,
  times: readonly NewYearTime[],
  limit = 1,
  delay: PublishDelay = NO_DELAY,
): NewYearSlot[] {
  return newYearSlots(newYearCampaign(now), times, delay)
    .filter((slot) => slot.at.getTime() > now.getTime())
    .slice(0, limit);
}

/**
 * Whether the campaign posts a carousel on `date` (YYYY-MM-DD, Belgrade):
 * the weekly post steps aside that day, so that the feed gets one post.
 */
export function hasNewYearPostOn(
  date: string,
  now: Date,
  postTimes: readonly NewYearTime[],
): boolean {
  return newYearSlots(newYearCampaign(now), postTimes).some(
    (slot) => slot.date === date,
  );
}

/**
 * The events the campaign keeps to itself, its eve's and the day after's:
 * the weekly posts and the daily stories leave them out, so they are shown
 * the campaign's way. Null when both its schedules are off, or once Serbian
 * New Year's Day is over.
 */
export function newYearReservation(
  now: Date,
  schedules: NewYearSchedules,
): EventWindow | null {
  if (schedules.posts.times.length + schedules.stories.times.length === 0) {
    return null;
  }
  const campaign = newYearCampaign(now);
  return now.getTime() < campaign.until.getTime()
    ? { from: campaign.from, until: campaign.until }
    : null;
}

/** The events that don't start within `reserved`. */
export function withoutReserved<T extends Pick<PostEvent, 'startsAt'>>(
  events: readonly T[],
  reserved: EventWindow | null,
): T[] {
  if (!reserved) return [...events];
  return events.filter((event) => {
    const start = Date.parse(event.startsAt);
    return start < reserved.from.getTime() || start >= reserved.until.getTime();
  });
}

/** A campaign post's events: those that start from now until the campaign's day ends. */
export function newYearPostWindow(
  now: Date,
  campaign: NewYearCampaign,
): EventWindow {
  return {
    from: new Date(Math.max(now.getTime(), campaign.from.getTime())),
    until: campaign.until,
  };
}

/** A campaign story's events: like a daily story's, an hour or more ahead. */
export function newYearStoryWindow(
  now: Date,
  campaign: NewYearCampaign,
): EventWindow {
  return {
    from: new Date(
      Math.max(
        now.getTime() + MIN_LEAD_MINUTES * MINUTE_MS,
        campaign.from.getTime(),
      ),
    ),
    until: campaign.until,
  };
}

/** How soon an event can be shown again in each format. */
export interface NewYearCooldowns {
  /** Days before an event is in a carousel again… */
  feed: number;
  /** …or in a story again. */
  story: number;
  /** From this day (days from the campaign's eve), both are one day: every last-minute plan can be shown again the next day. */
  lastMinuteFrom: number;
}

/** Unless the environment says otherwise: a week, three days, and from 28 December (10 January) a day. */
export const DEFAULT_NEW_YEAR_COOLDOWNS: NewYearCooldowns = {
  feed: 7,
  story: 3,
  lastMinuteFrom: -3,
};

const MAX_COOLDOWN_DAYS = 30;

/**
 * Reads INSTAGRAM_NEW_YEAR_POST_COOLDOWN_DAYS,
 * INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS (1 to 30) and
 * INSTAGRAM_NEW_YEAR_LAST_MINUTE_FROM (MM-DD in December, read as days
 * before the eve: "12-28" is three days before either night).
 */
export function newYearCooldowns(
  env: Record<string, string | undefined> = process.env,
): NewYearCooldowns {
  const days = (value: string | undefined, fallback: number) => {
    const parsed = value?.trim() ? Number(value) : NaN;
    return Number.isInteger(parsed) &&
      parsed >= 1 &&
      parsed <= MAX_COOLDOWN_DAYS
      ? parsed
      : fallback;
  };
  return {
    feed: days(
      env.INSTAGRAM_NEW_YEAR_POST_COOLDOWN_DAYS,
      DEFAULT_NEW_YEAR_COOLDOWNS.feed,
    ),
    story: days(
      env.INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS,
      DEFAULT_NEW_YEAR_COOLDOWNS.story,
    ),
    lastMinuteFrom:
      dayOfCampaign(env.INSTAGRAM_NEW_YEAR_LAST_MINUTE_FROM?.trim() ?? '') ??
      DEFAULT_NEW_YEAR_COOLDOWNS.lastMinuteFrom,
  };
}

/** A time a New Year event was shown, by the campaign or by any other job. */
export interface NewYearPromotion {
  eventId: string;
  title: string;
  format: NewYearFormat;
  /** When, ISO 8601. */
  at: string;
}

/**
 * The events a run of one format may show, in the order it takes them.
 * The same act is often listed at two venues, so an event counts as shown
 * when another event with its title was.
 */
export interface NewYearTiers {
  /** Never shown. */
  unshown: PostEvent[];
  /** Shown only in the other format, and not today. */
  newToFormat: PostEvent[];
  /** Shown in this format before its cooldown, longest ago first, then the
   * venues with the most followers. */
  repeats: PostEvent[];
  /** Left out: shown today already, in either format. */
  shownToday: PostEvent[];
  /** Left out: shown in this format too recently. */
  coolingDown: PostEvent[];
}

/** Sorts events into the tiers a run of `format` at now takes them from. */
export function newYearTiers(
  events: readonly PostEvent[],
  promotions: readonly NewYearPromotion[],
  format: NewYearFormat,
  now: Date,
  campaign: NewYearCampaign,
  cooldowns: NewYearCooldowns,
): NewYearTiers {
  const byEvent = groupBy(promotions, (promotion) => promotion.eventId);
  const byTitle = groupBy(promotions, (promotion) => titleKey(promotion.title));
  const today = calendarDateInZone(now, POST_TIME_ZONE);
  const cooldown =
    campaignDay(now, campaign) >= cooldowns.lastMinuteFrom
      ? 1
      : cooldowns[format];

  const tiers: NewYearTiers = {
    unshown: [],
    newToFormat: [],
    repeats: [],
    shownToday: [],
    coolingDown: [],
  };
  const lastShown = new Map<string, number>();
  for (const event of events) {
    const shown = [
      ...(byEvent.get(event.id) ?? []),
      ...(byTitle.get(titleKey(event.title)) ?? []),
    ];
    const days = shown.map((promotion) => promotionDay(promotion));
    if (days.includes(today)) {
      tiers.shownToday.push(event);
      continue;
    }
    if (shown.length === 0) {
      tiers.unshown.push(event);
      continue;
    }
    const inFormat = shown.filter((promotion) => promotion.format === format);
    if (inFormat.length === 0) {
      tiers.newToFormat.push(event);
      continue;
    }
    const lastDay = inFormat.map(promotionDay).sort().at(-1) as string;
    if (daysBetween(lastDay, today) < cooldown) {
      tiers.coolingDown.push(event);
      continue;
    }
    lastShown.set(
      event.id,
      Math.max(...shown.map((promotion) => Date.parse(promotion.at))),
    );
    tiers.repeats.push(event);
  }
  tiers.repeats.sort(
    (a, b) =>
      (lastShown.get(a.id) ?? 0) - (lastShown.get(b.id) ?? 0) ||
      byFollowers(a, b) ||
      byStart(a, b),
  );
  return tiers;
}

/* On the eve, the matinées go until the evening's parties start. A party
 * that starts in the small hours of New Year's Day belongs to the eve's
 * night; midnight is what the sources store when they give no time. */
const EVENING_HOUR = 17;
const NIGHT_ENDS_HOUR = 5;

/* The eves' and the days' MM-DD: New Year's and Serbian New Year's. */
const EVES = ['-12-31', '-01-13'];
const NEW_YEARS_DAYS = ['-01-01', '-01-14'];

export type NewYearPart = 'matinee' | 'night' | 'new-years-day';

/**
 * The part of the celebration an event belongs to: an afternoon matinée on
 * the eve, the eve's night, or New Year's Day.
 */
export function newYearPart(event: Pick<PostEvent, 'startsAt'>): NewYearPart {
  const day = calendarDateInZone(new Date(event.startsAt), POST_TIME_ZONE);
  const time = formatTime(event.startsAt);
  const hour = Number(time.slice(0, 2));
  if (EVES.some((eve) => day.endsWith(eve))) {
    return hour >= EVENING_HOUR || time === '00:00' ? 'night' : 'matinee';
  }
  return hour < NIGHT_ENDS_HOUR && time !== '00:00' ? 'night' : 'new-years-day';
}

/* Words that mark a live act in a title or the source's tags. */
const LIVE_MUSIC =
  /\b(live|u[zž]ivo|koncert|concert|band|bend|orkestar|orchestra|jazz|blues|rock|akusti\w*|acoustic|tambur\w*|truba\w*)\b/i;

/** Whether an event is live music: a concert venue's, or a band's by its title or tags. */
export function isLiveMusic(event: PostEvent): boolean {
  return (
    event.group === 'culture' ||
    LIVE_MUSIC.test(event.title) ||
    (event.tags ?? []).some((tag) => LIVE_MUSIC.test(tag))
  );
}

/**
 * What a carousel spreads its picks over, as a weekly post does over days:
 * the eve's matinées, its night parties, live music and New Year's Day.
 */
export function newYearBalance(event: PostEvent): string {
  return isLiveMusic(event) ? 'live-music' : newYearPart(event);
}

export type NewYearTheme =
  | 'club'
  | 'dinner-drinks'
  | 'matinee'
  | 'live-music'
  | 'new-years-day'
  | 'last-minute';

/** Each theme's emoji and events; its title is in instagram-copy. */
export const NEW_YEAR_THEMES: Record<
  NewYearTheme,
  { emoji: string; fits: (event: PostEvent) => boolean }
> = {
  club: {
    emoji: '🪩',
    fits: (event) =>
      event.group === 'clubs' && newYearPart(event) !== 'new-years-day',
  },
  'dinner-drinks': {
    emoji: '🥂',
    fits: (event) =>
      ['food', 'bars', 'taverns'].includes(event.group) &&
      newYearPart(event) !== 'new-years-day',
  },
  matinee: {
    emoji: '☀️',
    fits: (event) => newYearPart(event) === 'matinee',
  },
  'live-music': {
    emoji: '🎤',
    fits: isLiveMusic,
  },
  'new-years-day': {
    emoji: '🎉',
    fits: (event) =>
      NEW_YEARS_DAYS.some((day) => eventDate(event).endsWith(day)),
  },
  'last-minute': {
    emoji: '⏰',
    fits: (event) => newYearPart(event) !== 'new-years-day',
  },
};

/* The themes take turns, one a day. */
const THEME_TURNS: readonly NewYearTheme[] = [
  'club',
  'dinner-drinks',
  'matinee',
  'live-music',
  'new-years-day',
];

/**
 * The themes a carousel tries, in order: one of five by turns, the
 * last-minute plans first on 30 December and from 14:00 on the eve, the
 * matinées first on the eve's morning, and New Year's Day's own on it.
 * `nthToday` is the carousel's place among the day's carousels.
 */
export function themeOrder(
  slot: Pick<StorySlot, 'date' | 'time'>,
  nthToday: number,
  campaign: NewYearCampaign,
): NewYearTheme[] {
  const day = daysBetween(campaign.eve, slot.date);
  if (day >= 1) return ['new-years-day'];
  const start = modulo(day * 2 + nthToday, THEME_TURNS.length);
  const turns = [...THEME_TURNS.slice(start), ...THEME_TURNS.slice(0, start)];
  if (day === -1 || (day === 0 && slot.time >= '14:00')) {
    return ['last-minute', ...turns];
  }
  if (day === 0) return ['matinee', 'last-minute', ...turns];
  return turns;
}

/** A carousel's events, and its theme when they all fit one. */
export interface NewYearPick {
  events: PostEvent[];
  theme: NewYearTheme | null;
}

/**
 * Picks up to `count` events for a carousel. Unshown events come first: when
 * enough of them fit one of `themes` (tried in order), the carousel is that
 * theme's; otherwise it mixes every group in turns and the matinées, the
 * night, live music and New Year's Day, then fills up with events new to
 * carousels, then with the repeats shown longest ago. A theme never costs an
 * unshown event its place. A venue and an act appear once.
 */
export function pickNewYearPost(
  tiers: NewYearTiers,
  count: number,
  themes: readonly NewYearTheme[],
): NewYearPick {
  for (const theme of themes) {
    const fitting = tiers.unshown.filter(NEW_YEAR_THEMES[theme].fits);
    if (fitting.length < count) continue;
    const events = pickEvents(fitting, 'week', count, newYearBalance);
    if (events.length === count) return { events, theme };
  }

  const picked: PostEvent[] = [];
  const venues = new Set<string>();
  const titles = new Set<string>();
  const open = (event: PostEvent) =>
    !venues.has(event.venueId) && !titles.has(titleKey(event.title));
  const tiersInOrder = [tiers.unshown, tiers.newToFormat, tiers.repeats];
  for (const [index, tier] of tiersInOrder.entries()) {
    const left = count - picked.length;
    if (left <= 0) break;
    const candidates = tier.filter(open);
    const next =
      index < 2
        ? pickEvents(candidates, 'week', left, newYearBalance)
        : distinct(candidates, left);
    for (const event of next) {
      picked.push(event);
      venues.add(event.venueId);
      titles.add(titleKey(event.title));
    }
  }
  return { events: picked.sort(byStart), theme: null };
}

/**
 * Picks `count` events for a run of stories, `picked` being the run's
 * earlier picks: unshown events at random as the daily stories pick, then
 * events new to stories, then the repeats shown longest ago. Only the new
 * picks are returned, in date order.
 */
export function pickNewYearStories(
  tiers: NewYearTiers,
  count: number,
  {
    picked = [],
    recentVenueIds,
    random = Math.random,
  }: {
    picked?: readonly PostEvent[];
    recentVenueIds?: ReadonlySet<string>;
    random?: () => number;
  } = {},
): PostEvent[] {
  const chosen: PostEvent[] = [];
  for (const [index, tier] of [
    tiers.unshown,
    tiers.newToFormat,
    tiers.repeats,
  ].entries()) {
    const before = [...picked, ...chosen];
    if (before.length >= count) break;
    if (index < 2) {
      chosen.push(
        ...pickStoryEvents(tier, count, {
          picked: before,
          recentVenueIds,
          random,
        }),
      );
      continue;
    }
    const venues = new Set(before.map((event) => event.venueId));
    const titles = new Set(before.map((event) => titleKey(event.title)));
    chosen.push(
      ...distinct(
        tier.filter(
          (event) =>
            !venues.has(event.venueId) && !titles.has(titleKey(event.title)),
        ),
        count - before.length,
      ),
    );
  }
  return chosen.sort(byStart);
}

/* The first `count` events in order, a venue and an act once each. */
function distinct(events: readonly PostEvent[], count: number): PostEvent[] {
  const venues = new Set<string>();
  const titles = new Set<string>();
  const picked: PostEvent[] = [];
  for (const event of events) {
    if (picked.length >= count) break;
    const title = titleKey(event.title);
    if (venues.has(event.venueId) || titles.has(title)) continue;
    picked.push(event);
    venues.add(event.venueId);
    titles.add(title);
  }
  return picked;
}

/** How far the campaign has got through New Year's events. */
export interface NewYearCoverage {
  /** New Year's events the campaign can show. */
  available: number;
  /** Of them, shown at least once (an act shown at another venue counts). */
  promoted: number;
  remaining: number;
  /** promoted out of available, as a whole percentage. */
  percent: number;
  /** Showings beyond each event's first. */
  repeats: number;
  /** By format: how many events it showed, and how many times. */
  byFormat: Record<NewYearFormat, { events: number; showings: number }>;
}

/** What the campaign has shown of `events`. */
export function newYearCoverage(
  events: readonly Pick<PostEvent, 'id' | 'title'>[],
  promotions: readonly NewYearPromotion[],
): NewYearCoverage {
  const ids = new Set(promotions.map((promotion) => promotion.eventId));
  const titles = new Set(
    promotions.map((promotion) => titleKey(promotion.title)),
  );
  const promoted = events.filter(
    (event) => ids.has(event.id) || titles.has(titleKey(event.title)),
  ).length;
  const byFormat = (format: NewYearFormat) => {
    const showings = promotions.filter(
      (promotion) => promotion.format === format,
    );
    return {
      events: new Set(showings.map((promotion) => promotion.eventId)).size,
      showings: showings.length,
    };
  };
  return {
    available: events.length,
    promoted,
    remaining: events.length - promoted,
    percent:
      events.length === 0 ? 0 : Math.round((promoted / events.length) * 100),
    repeats: promotions.length - ids.size,
    byFormat: { feed: byFormat('feed'), story: byFormat('story') },
  };
}

/** A day's Instagram publications, as the schedules plan them at most. */
export interface DailyUsage {
  date: string;
  campaignPosts: number;
  campaignStories: number;
  dailyStories: number;
  weeklyPost: number;
  reel: number;
  total: number;
}

/**
 * The most each campaign day publishes through Instagram's API: the
 * campaign's carousels and stories, the daily stories (their runs at their
 * most events), the weekly post on its weekdays without a campaign carousel
 * and one reel. A carousel counts once, a story once.
 */
export function estimateDailyUsage(
  campaign: NewYearCampaign,
  schedules: NewYearSchedules,
  regular: {
    dailyStoryRuns: number;
    dailyStoryEvents: number;
    weeklyPostWeekdays: ReadonlySet<number>;
    reelsPerDay: number;
  },
): DailyUsage[] {
  const posts = newYearSlots(campaign, schedules.posts.times);
  const stories = newYearSlots(campaign, schedules.stories.times);
  const dates = [...new Set([...posts, ...stories].map((slot) => slot.date))];
  return dates.sort().map((date) => {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const campaignPosts = posts.filter((slot) => slot.date === date).length;
    const usage = {
      date,
      campaignPosts,
      campaignStories: stories
        .filter((slot) => slot.date === date)
        .reduce((sum, slot) => sum + slot.events, 0),
      dailyStories: regular.dailyStoryRuns * regular.dailyStoryEvents,
      weeklyPost:
        regular.weeklyPostWeekdays.has(weekday) && campaignPosts === 0 ? 1 : 0,
      reel: regular.reelsPerDay,
    };
    return {
      ...usage,
      total:
        usage.campaignPosts +
        usage.campaignStories +
        usage.dailyStories +
        usage.weeklyPost +
        usage.reel,
    };
  });
}

/** Whether New Year's Eve is over and the campaign shows New Year's Day. */
export function isNewYearsDay(now: Date, campaign: NewYearCampaign): boolean {
  return calendarDateInZone(now, POST_TIME_ZONE) >= campaign.newYearsDay;
}

/** "12 days to go", "Tomorrow" or "Tonight"; null on New Year's Day. */
export function newYearCountdown(
  now: Date,
  campaign: NewYearCampaign,
  language: InstagramLanguage = 'en',
): string | null {
  const copy = newYearCopy(language, campaign.occasion);
  const days = -campaignDay(now, campaign);
  if (days < 0) return null;
  if (days === 0) return copy.tonight;
  if (days === 1) return copy.tomorrow;
  return copy.daysToGo(days);
}

/** The days a campaign post covers: "31 Dec – 1 Jan" ("13 – 14 Jan"), or "1 Jan" once the eve is over. */
export function newYearDateRange(
  window: EventWindow,
  campaign: NewYearCampaign,
  language: InstagramLanguage = 'en',
): string {
  return formatDateRange(
    {
      date: isNewYearsDay(window.from, campaign)
        ? campaign.newYearsDay
        : campaign.eve,
      lastDate: campaign.newYearsDay,
    },
    language,
  );
}

/** What a campaign story calls its event's day: New Year's Eve or Day, or Serbian New Year's. */
export function newYearStoryDay(
  startsAt: string,
  language: InstagramLanguage = 'en',
  occasion: NewYearOccasion = 'new-year',
): string {
  const copy = newYearCopy(language, occasion);
  return newYearPart({ startsAt }) === 'new-years-day' ? copy.day : copy.eve;
}

/* What Belgrade's venues tag their New Year's parties with, and their
 * nights out. */
const NEW_YEAR_HASHTAGS: Record<NewYearOccasion, string[]> = {
  'new-year': ['#novagodina', '#doceknovegodine', '#beogradnocu'],
  'serbian-new-year': [
    '#srpskanovagodina',
    '#pravoslavnanovagodina',
    '#beogradnocu',
  ],
};

/**
 * A campaign post's caption: its one ask (or on New Year's Day its hook),
 * the heading, a line per event with its venue and time, how Tulum works on
 * the night, and four hashtags, with its theme and the countdown. Unlike a
 * weekly post's it opens with the ask; the seasonal rework (phase 7 of
 * docs/instagram-content-lifecycle.md) gives it a hook first too.
 */
export function buildNewYearCaption(
  events: readonly PostEvent[],
  {
    campaign,
    window,
    at,
    theme = null,
    language = 'en',
  }: {
    campaign: NewYearCampaign;
    window: EventWindow;
    at: Date;
    theme?: NewYearTheme | null;
    language?: InstagramLanguage;
  },
): string {
  const copy = newYearCopy(language, campaign.occasion);
  const range = newYearDateRange(window, campaign, language);
  const countdown = newYearCountdown(at, campaign, language);
  const titled = theme
    ? `${copy.themes[theme]} ${NEW_YEAR_THEMES[theme].emoji}`
    : null;
  let opening: string;
  if (isNewYearsDay(window.from, campaign)) {
    opening = `${copy.dayHook}\n${titled ?? copy.dayHeading} ${range}`;
  } else {
    // The campaign's asks take turns by the hour the post goes out.
    const hook = copy.eveHooks[
      Math.floor(at.getTime() / HOUR_MS) % copy.eveHooks.length
    ].replace('{year}', String(campaign.year + 1));
    opening = `${hook}\n${titled ?? copy.eveHeading} ${range}${countdown ? `, ${countdown.toLowerCase()}` : ''}`;
  }
  const hashtags = hashtagLine(
    NEW_YEAR_HASHTAGS[campaign.occasion],
    calendarDateInZone(at, POST_TIME_ZONE),
    language,
  );
  return captionWithEvents(
    opening,
    events,
    [copy.closingLine, hashtags],
    language,
    (event) => dayAndTime(event, language),
  );
}

/* "Thu 31 Dec 23:00", or the day alone when the source gave no time. */
function dayAndTime(event: PostEvent, language: InstagramLanguage): string {
  const time = formatTime(event.startsAt);
  const day = formatDay(event.startsAt, language);
  return time === '00:00' ? day : `${day} ${time}`;
}

/* The Belgrade day a promotion happened on. */
function promotionDay(promotion: NewYearPromotion): string {
  return calendarDateInZone(new Date(promotion.at), POST_TIME_ZONE);
}

/* Calendar days from `from` to `to`, both YYYY-MM-DD. */
function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function groupBy<T>(
  items: readonly T[],
  key: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return groups;
}
