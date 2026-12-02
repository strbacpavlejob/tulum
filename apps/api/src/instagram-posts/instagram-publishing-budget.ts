/*
 * Instagram lets an account publish a set number of posts through its API in
 * any 24 hours: 50 on Meta's page, 100 as Tulum's account reads it. A
 * carousel counts once, and so does each story and reel. The schedules stay
 * well below it; this keeps them below it when something runs more often,
 * the least important content giving way first.
 */

/** What a run publishes, from most to least important. */
export type PublishingPriority = 'feed' | 'campaign-story' | 'daily-story';

/* What a run leaves of the limit for more important content: a story run
 * leaves room for the day's carousels and reel. */
export const PUBLISHING_RESERVE: Record<PublishingPriority, number> = {
  feed: 0,
  'campaign-story': 3,
  'daily-story': 6,
};

/** content_publishing_limit: posts in the last 24 hours, and the limit. */
export interface PublishingQuota {
  used: number;
  total: number;
}

/**
 * How many of `wanted` posts a run of `priority` may publish now; all of
 * them when the quota couldn't be read, as the schedules stay below it.
 */
export function publishingAllowance(
  quota: PublishingQuota | null,
  priority: PublishingPriority,
  wanted: number,
): number {
  if (!quota) return wanted;
  const left = quota.total - quota.used - PUBLISHING_RESERVE[priority];
  return Math.max(0, Math.min(wanted, left));
}
