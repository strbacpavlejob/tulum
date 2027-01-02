import {
  addCalendarDays,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import {
  EventWindow,
  POST_TIME_ZONE,
  PostKind,
  postWindow,
  PromotedEvent,
} from './instagram-post-rules';

/*
 * The promotion history's rules by channel and week: an event is promoted
 * once in each channel, and a venue at most a few times a week across the
 * Stories, the groups' posts and the reels. Monday's overview shows the
 * whole week and doesn't count. No I/O, so the specs cover all of it.
 * migrations/20261230203512_social_media_publications_channels.sql,
 * docs/instagram-content-lifecycle.md#promotion-history.
 */

/** Where a promotion went. */
export type PromotionChannel = 'story' | 'feed' | 'overview' | 'reel';

/** A carousel's channel: Monday's week post is the overview. */
export function postChannel(kind: PostKind): 'feed' | 'overview' {
  return kind === 'week' ? 'overview' : 'feed';
}

/** The Monday, Belgrade time, of the week `now` is in (YYYY-MM-DD). */
export function weekStart(now: Date): string {
  return addCalendarDays(postWindow(now).lastDate, -6);
}

/** The week `now` is in: Monday 00:00 to the next Monday 00:00, Belgrade time. */
export function weekWindow(now: Date): EventWindow {
  const window = postWindow(now);
  return {
    from: zonedTimeToUtc(weekStart(now), '00:00', POST_TIME_ZONE),
    until: window.until,
  };
}

/**
 * The promotions that keep an event out of a channel: its own. A row from
 * before the channels (channel null) keeps it out of every channel, as the
 * history did then.
 */
export function promotedIn<T extends PromotedEvent>(
  promoted: readonly T[],
  channel: PromotionChannel,
): T[] {
  return promoted.filter(
    (event) => event.channel == null || event.channel === channel,
  );
}

/**
 * The promotions a venue may have in a week, unless
 * INSTAGRAM_VENUE_WEEKLY_LIMIT says otherwise: Stories, the groups' posts
 * and the reels together.
 */
export const DEFAULT_VENUE_WEEKLY_LIMIT = 3;

const MAX_VENUE_WEEKLY_LIMIT = 20;

/** Reads INSTAGRAM_VENUE_WEEKLY_LIMIT: 1 to 20. */
export function venueWeeklyLimit(value: string | undefined): number {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isInteger(parsed) &&
    parsed >= 1 &&
    parsed <= MAX_VENUE_WEEKLY_LIMIT
    ? parsed
    : DEFAULT_VENUE_WEEKLY_LIMIT;
}

/** A row of the week's promotions, as the limit sees it. */
export interface WeekPromotion {
  venueId: string;
  /** Null for a row from before the channels. */
  channel: PromotionChannel | null;
  runKey: string;
}

/*
 * The New Year campaign's runs: it shows events again and keeps its own
 * rules, so its promotions don't count (story:new-year:…, feed:new-year:…).
 */
const CAMPAIGN_RUN = /^(story|feed):new-year:/;

/* Monday's week post, before the channels: feed:2026-12-28:week:… */
const OVERVIEW_RUN = /^feed:[^:]+:week:/;

/**
 * Whether a promotion counts toward its venue's limit: a story, a group's
 * post or a reel, but not the overview or the New Year campaign.
 */
export function countsTowardVenueLimit(row: WeekPromotion): boolean {
  if (CAMPAIGN_RUN.test(row.runKey)) return false;
  if (row.channel === null) return !OVERVIEW_RUN.test(row.runKey);
  return row.channel !== 'overview';
}

/** How many promotions each venue had in the week. */
export function venuePromotionCounts(
  rows: readonly WeekPromotion[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!countsTowardVenueLimit(row)) continue;
    counts.set(row.venueId, (counts.get(row.venueId) ?? 0) + 1);
  }
  return counts;
}

/**
 * The events at venues below the week's limit. A run adds at most one
 * promotion a venue (a post or a story run never shows two of its events),
 * so it stays within the limit.
 */
export function belowVenueLimit<T extends { venueId: string }>(
  events: readonly T[],
  counts: ReadonlyMap<string, number>,
  limit: number,
): T[] {
  return events.filter((event) => (counts.get(event.venueId) ?? 0) < limit);
}
