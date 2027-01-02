/*
 * Instagram lets an account publish a set number of posts through its API in
 * any 24 hours: 50 on Meta's page, 100 as Tulum's account reads it. A
 * carousel counts once, and so does each story and reel. Tulum keeps far
 * below that: Instagram warned the account for automated behaviour on
 * 14 December 2026, after it had published 11 to 13 a day. The schedules
 * stay below the account's own limit; this keeps them below it when
 * something runs more often, the least important content giving way first.
 */

/** What a run publishes, from most to least important. */
export type PublishingPriority =
  | 'feed'
  | 'campaign-story'
  | 'daily-story'
  | 'evergreen';

/* What a run leaves of the limit for more important content: a story run
 * leaves room for the day's carousel and reel. */
export const PUBLISHING_RESERVE: Record<PublishingPriority, number> = {
  feed: 0,
  'campaign-story': 1,
  'daily-story': 2,
  // A venue feature can wait a day: it leaves room for the day's carousel,
  // its stories and a reel.
  evergreen: 4,
};

/**
 * The most the account publishes through the API in any 24 hours, unless
 * INSTAGRAM_DAILY_LIMIT says otherwise. The schedules plan 5 or 6 a day,
 * and the 24 hours before a run hold the day before's evening.
 */
export const DEFAULT_DAILY_LIMIT = 10;

/** Reads INSTAGRAM_DAILY_LIMIT: 1 to 100. */
export function dailyLimit(value: string | undefined): number {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 100
    ? parsed
    : DEFAULT_DAILY_LIMIT;
}

/** content_publishing_limit: posts in the last 24 hours, and the limit. */
export interface PublishingQuota {
  used: number;
  total: number;
}

/**
 * How many of `wanted` posts a run of `priority` may publish now, within
 * the account's limit and Tulum's own (`limit`); all of them when the quota
 * couldn't be read, as the schedules stay below it.
 */
export function publishingAllowance(
  quota: PublishingQuota | null,
  priority: PublishingPriority,
  wanted: number,
  limit = DEFAULT_DAILY_LIMIT,
): number {
  if (!quota) return wanted;
  const total = Math.min(quota.total, limit);
  const left = total - quota.used - PUBLISHING_RESERVE[priority];
  return Math.max(0, Math.min(wanted, left));
}
