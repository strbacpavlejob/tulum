import {
  addCalendarDays,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import type { NewYearCampaign } from './instagram-new-year-rules';
import { POST_TIME_ZONE } from './instagram-post-rules';

/*
 * What becomes of each piece of content Tulum's API publishes on Instagram.
 * Its job sets it when the content is made, and the ledger keeps it
 * (migrations/20261230134017_social_media_posts.sql): the lifecycle never
 * changes, and an expiry only ever moves later. Weeks run Monday to
 * Sunday, in Belgrade time like everything else here.
 * docs/instagram-content-lifecycle.md.
 */

export type ContentLifecycle =
  /** Stays up for good: never taken down. */
  | 'evergreen'
  /** Belongs to a week; expires the Monday after it. */
  | 'weekly'
  /** Belongs to a campaign; expires once it is over, plus a grace period. */
  | 'seasonal'
  /** Belongs to one night; expires the next morning. */
  | 'daily'
  /** Instagram removes it after 24 hours (Stories): never taken down. */
  | 'ephemeral';

export type ContentType =
  /** A weekly post: the week's ('week') or a group's carousel. */
  | 'weekly_post'
  /** A seasonal campaign's carousel. */
  | 'campaign_post'
  | 'story'
  /** A seasonal campaign's story. */
  | 'campaign_story'
  | 'reel'
  /** One venue, its picture and address: stays up for good. */
  | 'venue_feature';

/** How the content is shaped on Instagram. */
export type MediaFormat = 'carousel' | 'image' | 'story' | 'reel';

/** What a publication is: set by its job, before it goes out. */
export interface ContentSpec {
  contentType: ContentType;
  /** The post's kind or the reel's theme (week, bars, tonight, new-year). */
  kind: string | null;
  /** A seasonal content's campaign, e.g. new-year-2026. */
  campaignId: string | null;
  mediaFormat: MediaFormat;
  lifecycle: ContentLifecycle;
  /** Null exactly for evergreen and ephemeral content. */
  expiresAt: Date | null;
  /** The Belgrade date the content is for (YYYY-MM-DD). */
  contentDate: string;
}

/**
 * Weekly content expires at this time on the Monday after its week, unless
 * INSTAGRAM_WEEKLY_EXPIRES_AT says otherwise: after the week's last night
 * is over.
 */
export const DEFAULT_WEEKLY_EXPIRY_TIME = '06:00';

/**
 * Seasonal content stays up this many hours after its campaign ends,
 * unless INSTAGRAM_SEASONAL_GRACE_HOURS says otherwise (0 to 72).
 */
export const DEFAULT_SEASONAL_GRACE_HOURS = 6;

const MAX_SEASONAL_GRACE_HOURS = 72;

/* A night's content expires at 06:00 the next day, or when its last event
 * ends if that is later, but by 12:00. */
const DAILY_EXPIRY_TIME = '06:00';
const DAILY_LATEST_EXPIRY_TIME = '12:00';

/** Whether a lifecycle's content is taken down once it expires. */
export function isRemovable(lifecycle: ContentLifecycle): boolean {
  return (
    lifecycle === 'weekly' || lifecycle === 'seasonal' || lifecycle === 'daily'
  );
}

/** Whether content has the expiry its lifecycle asks for. */
export function hasLifecycleExpiry(
  content: Pick<ContentSpec, 'lifecycle' | 'expiresAt' | 'campaignId'>,
): boolean {
  if (content.lifecycle === 'seasonal' && !content.campaignId) return false;
  return isRemovable(content.lifecycle)
    ? content.expiresAt !== null && !Number.isNaN(content.expiresAt.getTime())
    : content.expiresAt === null;
}

/** The Monday that starts the week of a Belgrade date (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addCalendarDays(date, -((weekday + 6) % 7));
}

/**
 * When the content of the week holding `date` expires: the Monday after
 * that week, at `time` in Belgrade. Clocks change on Sundays, so the time
 * always exists.
 */
export function weeklyExpiry(
  date: string,
  time = DEFAULT_WEEKLY_EXPIRY_TIME,
): Date {
  return zonedTimeToUtc(
    addCalendarDays(weekStart(date), 7),
    time,
    POST_TIME_ZONE,
  );
}

/**
 * When the content of the night of `date` expires: at 06:00 the next day,
 * or when its last event ends if that is later, but by 12:00. Without the
 * events' end, at 12:00, so that it never goes early.
 */
export function dailyExpiry(date: string, lastEventEnd: Date | null): Date {
  const nextDay = addCalendarDays(date, 1);
  const latest = zonedTimeToUtc(
    nextDay,
    DAILY_LATEST_EXPIRY_TIME,
    POST_TIME_ZONE,
  );
  if (!lastEventEnd || Number.isNaN(lastEventEnd.getTime())) return latest;
  const earliest = zonedTimeToUtc(nextDay, DAILY_EXPIRY_TIME, POST_TIME_ZONE);
  return new Date(
    Math.min(
      Math.max(lastEventEnd.getTime(), earliest.getTime()),
      latest.getTime(),
    ),
  );
}

/** When a campaign's content expires: once it ends, plus the grace period. */
export function seasonalExpiry(
  campaignEnd: Date,
  graceHours = DEFAULT_SEASONAL_GRACE_HOURS,
): Date {
  return new Date(campaignEnd.getTime() + graceHours * 60 * 60 * 1000);
}

/** Reads INSTAGRAM_WEEKLY_EXPIRES_AT: a Belgrade time, HH:MM. */
export function weeklyExpiryTime(value: string | undefined): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value?.trim() ?? '');
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    return DEFAULT_WEEKLY_EXPIRY_TIME;
  }
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/** Reads INSTAGRAM_SEASONAL_GRACE_HOURS: 0 to 72. */
export function seasonalGraceHours(value: string | undefined): number {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isInteger(parsed) &&
    parsed >= 0 &&
    parsed <= MAX_SEASONAL_GRACE_HOURS
    ? parsed
    : DEFAULT_SEASONAL_GRACE_HOURS;
}

/** A weekly carousel of `kind`, for the week holding `date`. */
export function weeklyPostContent(kind: string, date: string): ContentSpec {
  return {
    contentType: 'weekly_post',
    kind,
    campaignId: null,
    mediaFormat: 'carousel',
    lifecycle: 'weekly',
    expiresAt: weeklyExpiry(
      date,
      weeklyExpiryTime(process.env.INSTAGRAM_WEEKLY_EXPIRES_AT),
    ),
    contentDate: date,
  };
}

/** A New Year campaign's carousel or story, made on `date`. */
export function newYearContent(
  format: 'carousel' | 'story',
  campaign: NewYearCampaign,
  date: string,
): ContentSpec {
  const campaignId = `new-year-${campaign.year}`;
  return format === 'carousel'
    ? {
        contentType: 'campaign_post',
        kind: 'new-year',
        campaignId,
        mediaFormat: 'carousel',
        lifecycle: 'seasonal',
        expiresAt: seasonalExpiry(
          campaign.until,
          seasonalGraceHours(process.env.INSTAGRAM_SEASONAL_GRACE_HOURS),
        ),
        contentDate: date,
      }
    : {
        contentType: 'campaign_story',
        kind: 'new-year',
        campaignId,
        mediaFormat: 'story',
        lifecycle: 'ephemeral',
        expiresAt: null,
        contentDate: date,
      };
}

/** A venue feature, made on `date`: it stays up for good. */
export function venueFeatureContent(date: string): ContentSpec {
  return {
    contentType: 'venue_feature',
    kind: null,
    campaignId: null,
    mediaFormat: 'image',
    lifecycle: 'evergreen',
    expiresAt: null,
    contentDate: date,
  };
}

/** A daily story, made on `date`: Instagram removes it after 24 hours. */
export function storyContent(date: string): ContentSpec {
  return {
    contentType: 'story',
    kind: null,
    campaignId: null,
    mediaFormat: 'story',
    lifecycle: 'ephemeral',
    expiresAt: null,
    contentDate: date,
  };
}

/**
 * A reel of `theme` for `date`: the night's reel ('tonight') expires the
 * next morning, the week's and a group's the Monday after their week.
 */
export function reelContent(
  theme: string,
  date: string,
  lastEventEnd: Date | null = null,
): ContentSpec {
  const daily = theme === 'tonight';
  return {
    contentType: 'reel',
    kind: theme,
    campaignId: null,
    mediaFormat: 'reel',
    lifecycle: daily ? 'daily' : 'weekly',
    expiresAt: daily
      ? dailyExpiry(date, lastEventEnd)
      : weeklyExpiry(
          date,
          weeklyExpiryTime(process.env.INSTAGRAM_WEEKLY_EXPIRES_AT),
        ),
    contentDate: date,
  };
}
