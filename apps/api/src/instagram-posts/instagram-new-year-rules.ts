import {
  addCalendarDays,
  calendarDateInZone,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import {
  captionWithEvents,
  COMMON_HASHTAGS,
  EventWindow,
  formatDateRange,
  formatDay,
  formatTime,
  POST_TIME_ZONE,
  PostEvent,
} from './instagram-post-rules';
import {
  MIN_LEAD_MINUTES,
  SLOT_WINDOW_MINUTES,
  StoryEventRange,
  storyEventRange,
  StorySlot,
} from './instagram-story-rules';

/*
 * The New Year campaign's rules: carousels and stories of the events on New
 * Year's Eve and New Year's Day, more and more often as the night comes
 * closer. They go out like the weekly posts and the daily stories and share
 * their history, so an event is still promoted once. No I/O, so the specs
 * cover all of it. Times are Belgrade's.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface NewYearCampaign {
  /** The year that ends: 2026 for the night into 2027. */
  year: number;
  /** New Year's Eve, YYYY-MM-DD. */
  eve: string;
  /** New Year's Day, YYYY-MM-DD. */
  newYearsDay: string;
  /** The campaign shows events that start from the eve's 00:00… */
  from: Date;
  /** …until New Year's Day ends, 2 January 00:00. */
  until: Date;
}

/**
 * The New Year a moment leads up to: this year's, or in January the one
 * just past.
 */
export function newYearCampaign(now: Date): NewYearCampaign {
  const today = calendarDateInZone(now, POST_TIME_ZONE);
  const [year, month] = today.split('-').map(Number);
  const ending = month === 1 ? year - 1 : year;
  const eve = `${ending}-12-31`;
  return {
    year: ending,
    eve,
    newYearsDay: `${ending + 1}-01-01`,
    from: zonedTimeToUtc(eve, '00:00', POST_TIME_ZONE),
    until: zonedTimeToUtc(`${ending + 1}-01-02`, '00:00', POST_TIME_ZONE),
  };
}

/**
 * When the campaign's carousels go out, unless INSTAGRAM_NEW_YEAR_POSTS says
 * otherwise: every few days from two weeks before, every evening in the last
 * days, the eve's morning (before the matinées) and New Year's Day.
 */
export const DEFAULT_NEW_YEAR_POSTS =
  '12-18,12-21,12-24,12-27,12-29,12-30@20:00; 12-31@11:00; 01-01@13:00';

/**
 * When its stories go out, unless INSTAGRAM_NEW_YEAR_STORIES says
 * otherwise: every evening from 21 December, three times a day from the
 * 28th, four times on the eve and twice on New Year's Day. The daily
 * stories go out at other times (10:00, 15:00, 18:00).
 */
export const DEFAULT_NEW_YEAR_STORIES =
  '12-21..12-27@21:00; 12-28..12-30@12:00,17:00,21:00; 12-31@10:00,13:00,16:00,19:00; 01-01@13:00,18:00';

/** How many events a campaign story run shows, unless INSTAGRAM_NEW_YEAR_STORY_EVENTS says otherwise. */
export const DEFAULT_NEW_YEAR_STORY_EVENTS = '3';

/** A time the campaign publishes at. */
export interface NewYearTime {
  /** Days from New Year's Eve: -3 is 28 December, 1 is New Year's Day. */
  day: number;
  /** "HH:MM" */
  time: string;
}

export interface NewYearSchedule {
  /** In order. */
  times: NewYearTime[];
  /** Entries that are not "days@times", left out. */
  invalid: string[];
}

export interface NewYearSchedules {
  posts: NewYearSchedule;
  stories: NewYearSchedule;
}

/**
 * Reads a schedule such as "12-18,12-21..12-23@20:00; 12-31@11:00,16:00":
 * entries separated by semicolons, each a list of days (MM-DD, or a range
 * MM-DD..MM-DD, from 1 December to New Year's Day) and the times on them.
 * Unset means `fallback`; "off" or an empty value means none.
 */
export function parseNewYearSchedule(
  value: string | undefined,
  fallback: string,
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
    const days = parts.length === 2 ? campaignDays(parts[0]) : null;
    const clock = parts.length === 2 ? clockTimes(parts[1]) : null;
    if (!days || !clock) {
      invalid.push(trimmed);
      continue;
    }
    for (const day of days) {
      for (const time of clock) times.set(`${day}@${time}`, { day, time });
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
    ),
    stories: parseNewYearSchedule(
      env.INSTAGRAM_NEW_YEAR_STORIES,
      DEFAULT_NEW_YEAR_STORIES,
    ),
  };
}

/** Reads INSTAGRAM_NEW_YEAR_STORY_EVENTS like INSTAGRAM_STORIES_EVENTS. */
export function newYearStoryEvents(value: string | undefined): StoryEventRange {
  return storyEventRange(value ?? DEFAULT_NEW_YEAR_STORY_EVENTS);
}

/* "12-18,12-21..12-23" as days from New Year's Eve; null if one is wrong. */
function campaignDays(text: string): number[] | null {
  const days: number[] = [];
  for (const item of text.split(',')) {
    const ends = item.split('..').map((part) => campaignDay(part.trim()));
    if (ends.length > 2 || ends.some((day) => day === null)) return null;
    const [first, last = first] = ends as number[];
    if (last < first) return null;
    for (let day = first; day <= last; day += 1) days.push(day);
  }
  return days;
}

/* "12-28" is 3 days before New Year's Eve, "01-01" the day after it. */
function campaignDay(text: string): number | null {
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(text);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month === 12 && day >= 1 && day <= 31) return day - 31;
  if (month === 1 && day === 1) return 1;
  return null;
}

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

/** The campaign's slots at the scheduled times, in order. */
export function newYearSlots(
  campaign: NewYearCampaign,
  times: readonly NewYearTime[],
): StorySlot[] {
  return times
    .map(({ day, time }) => {
      const date = addCalendarDays(campaign.eve, day);
      return {
        key: `${date}T${time}`,
        date,
        time,
        at: zonedTimeToUtc(date, time, POST_TIME_ZONE),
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
): StorySlot | null {
  const passed = newYearSlots(newYearCampaign(now), times).filter(
    (slot) => slot.at.getTime() <= now.getTime(),
  );
  const latest = passed.at(-1);
  return latest &&
    now.getTime() - latest.at.getTime() < SLOT_WINDOW_MINUTES * MINUTE_MS
    ? latest
    : null;
}

/** The campaign's first slot after now; null once its last has passed. */
export function nextNewYearSlot(
  now: Date,
  times: readonly NewYearTime[],
): StorySlot | null {
  return (
    newYearSlots(newYearCampaign(now), times).find(
      (slot) => slot.at.getTime() > now.getTime(),
    ) ?? null
  );
}

/**
 * The events the campaign keeps to itself, New Year's Eve's and Day's: the
 * weekly posts and the daily stories leave them out, so they are shown the
 * campaign's way. Null when both its schedules are off, or once New Year's
 * Day is over.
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

/** A campaign post's events: those that start from now until New Year's Day ends. */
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

/*
 * Before the eve, a run leaves this many of the campaign's events to the
 * eve's own post and stories, which the run-up could otherwise use up: an
 * event is promoted once.
 */
export const KEPT_FOR_THE_EVE = 12;

/** How many of `available` events a campaign run at now may show. */
export function usableEvents(
  available: number,
  now: Date,
  campaign: NewYearCampaign,
): number {
  return calendarDateInZone(now, POST_TIME_ZONE) < campaign.eve
    ? Math.max(0, available - KEPT_FOR_THE_EVE)
    : available;
}

/** Whether New Year's Eve is over and the campaign shows New Year's Day. */
export function isNewYearsDay(now: Date, campaign: NewYearCampaign): boolean {
  return calendarDateInZone(now, POST_TIME_ZONE) >= campaign.newYearsDay;
}

/** "12 days to go", "Tomorrow" or "Tonight"; null on New Year's Day. */
export function newYearCountdown(
  now: Date,
  campaign: NewYearCampaign,
): string | null {
  const today = calendarDateInZone(now, POST_TIME_ZONE);
  const days = Math.round(
    (Date.parse(`${campaign.eve}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)) /
      DAY_MS,
  );
  if (days < 0) return null;
  if (days === 0) return 'Tonight';
  if (days === 1) return 'Tomorrow';
  return `${days} days to go`;
}

/** The days a campaign post covers: "31 Dec – 1 Jan", or "1 Jan" once the eve is over. */
export function newYearDateRange(
  window: EventWindow,
  campaign: NewYearCampaign,
): string {
  return formatDateRange({
    date: isNewYearsDay(window.from, campaign)
      ? campaign.newYearsDay
      : campaign.eve,
    lastDate: campaign.newYearsDay,
  });
}

/* On the eve, the matinées go until the evening's parties start. A party
 * that starts in the small hours of New Year's Day belongs to the eve's
 * night; midnight is what the sources store when they give no time. */
const EVENING_HOUR = 17;
const NIGHT_ENDS_HOUR = 5;

export type NewYearPart = 'matinee' | 'night' | 'new-years-day';

/**
 * The part of the celebration an event belongs to: an afternoon matinée on
 * the eve, the eve's night, or New Year's Day. A campaign post spreads its
 * picks over them, as a weekly post does over days.
 */
export function newYearPart(event: Pick<PostEvent, 'startsAt'>): NewYearPart {
  const day = calendarDateInZone(new Date(event.startsAt), POST_TIME_ZONE);
  const time = formatTime(event.startsAt);
  const hour = Number(time.slice(0, 2));
  if (day.endsWith('-12-31')) {
    return hour >= EVENING_HOUR || time === '00:00' ? 'night' : 'matinee';
  }
  return hour < NIGHT_ENDS_HOUR && time !== '00:00' ? 'night' : 'new-years-day';
}

/** What a campaign story calls its event's day. */
export function newYearStoryDay(startsAt: string): string {
  return newYearPart({ startsAt }) === 'new-years-day'
    ? "New Year's Day"
    : "New Year's Eve";
}

/*
 * The caption's first line, an ask in capitals as on the weekly posts. They
 * take turns by the hour the post goes out.
 */
const EVE_HOOKS = [
  "SAVE THIS FOR NEW YEAR'S EVE 📌",
  'SEND THIS TO YOUR NYE CREW 🥂',
  'WHERE ARE YOU RINGING IN {year}? 🎆',
];

const NEW_YEARS_DAY_HOOK = "THE PARTY ISN'T OVER 🥂";

const NEW_YEAR_QUESTION =
  "Made it to the last slide? Tag who you're celebrating with 👇";

const NEW_YEAR_CLOSING =
  "Going out for New Year's? Join your party on Tulum, check in when you get there and meet the people celebrating with you 👉 tulum-app.com";

/* What Belgrade's venues tag their New Year's parties with. */
const NEW_YEAR_HASHTAGS = ['#novagodina', '#doceknovegodine'];

/**
 * A campaign post's caption: like a weekly post's (an ask, the heading, a
 * line per event with its venue tagged, an ask to tag a friend, how Tulum
 * works and five hashtags), with the countdown and each event's time.
 */
export function buildNewYearCaption(
  events: readonly PostEvent[],
  {
    campaign,
    window,
    at,
  }: { campaign: NewYearCampaign; window: EventWindow; at: Date },
): string {
  const range = newYearDateRange(window, campaign);
  const countdown = newYearCountdown(at, campaign);
  let opening: string;
  if (isNewYearsDay(window.from, campaign)) {
    opening = `${NEW_YEARS_DAY_HOOK}\nNew Year's Day in Belgrade 🥂 ${range}`;
  } else {
    const hook = EVE_HOOKS[
      Math.floor(at.getTime() / HOUR_MS) % EVE_HOOKS.length
    ].replace('{year}', String(campaign.year + 1));
    opening = `${hook}\nNew Year's Eve in Belgrade 🎆 ${range}${countdown ? ` · ${countdown.toLowerCase()}` : ''}`;
  }
  const hashtags = [...COMMON_HASHTAGS, ...NEW_YEAR_HASHTAGS].join(' ');
  return captionWithEvents(
    opening,
    events,
    [NEW_YEAR_QUESTION, NEW_YEAR_CLOSING, hashtags],
    dayAndTime,
  );
}

/* "Thu 31 Dec 23:00", or the day alone when the source gave no time. */
function dayAndTime(event: PostEvent): string {
  const time = formatTime(event.startsAt);
  const day = formatDay(event.startsAt);
  return time === '00:00' ? day : `${day} ${time}`;
}
