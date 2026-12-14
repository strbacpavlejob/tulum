import { createHash } from 'node:crypto';

/*
 * Scheduled posts, stories and reels go out a few minutes after their time,
 * a different few each day, so that the account doesn't publish at the
 * same minute every day: Instagram warned it for automated behaviour on
 * 14 December 2026 (docs/instagram-posts.md). A slot's delay comes from its
 * key, so every run of the cron agrees on it, a restart included.
 */

/** Unless INSTAGRAM_PUBLISH_DELAY_MINUTES says otherwise (0 to 30). */
export const DEFAULT_MAX_PUBLISH_DELAY_MINUTES = 20;

const MAX_PUBLISH_DELAY_LIMIT = 30;

/** A slot's delay in minutes, from its key ("2026-12-15T17:00"). */
export type PublishDelay = (key: string) => number;

/** No delay: what the rules assume when they aren't given one. */
export const NO_DELAY: PublishDelay = () => 0;

/** Reads INSTAGRAM_PUBLISH_DELAY_MINUTES: the longest delay, 0 for none. */
export function maxPublishDelayMinutes(value: string | undefined): number {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isInteger(parsed) &&
    parsed >= 0 &&
    parsed <= MAX_PUBLISH_DELAY_LIMIT
    ? parsed
    : DEFAULT_MAX_PUBLISH_DELAY_MINUTES;
}

/**
 * The delays of a job's slots ("stories", "new-year", "weekly-post",
 * "reel"): 0 to the longest delay, spread evenly, and different for two
 * jobs at the same time.
 */
export function publishDelay(
  job: string,
  env: Record<string, string | undefined> = process.env,
): PublishDelay {
  const longest = maxPublishDelayMinutes(env.INSTAGRAM_PUBLISH_DELAY_MINUTES);
  return (key) =>
    createHash('sha256').update(`${job}:${key}`).digest().readUInt32BE(0) %
    (longest + 1);
}
