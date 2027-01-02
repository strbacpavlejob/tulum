import type { AccountMedia } from './instagram-graph.service';

/*
 * The insights job's rules: which of the account's posts are due a read,
 * which metrics to ask Instagram for, and what its answer holds. No I/O, so
 * the specs cover all of it.
 * migrations/20270102150000_social_media_post_insights.sql,
 * docs/instagram-posts.md#insights.
 */

/** When a post's insights were read: two days after it went up, and a week after. */
export type InsightsCapture = 'day2' | 'day7';

/** The posts whose insights are read: feed posts (carousels and images) and reels. */
export type InsightsProduct = 'FEED' | 'REELS';

/* Instagram's numbers lag up to 48 hours, so the first read waits 50. */
export const DAY2_AFTER_MS = 50 * 60 * 60 * 1000;

export const DAY7_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/* What Instagram's Media Insights give a feed post and a reel (v27.0). */
export const FEED_METRICS = [
  'views',
  'reach',
  'saved',
  'shares',
  'likes',
  'comments',
  'total_interactions',
  'follows',
  'profile_visits',
] as const;

export const REEL_METRICS = [
  'views',
  'reach',
  'saved',
  'shares',
  'likes',
  'comments',
  'total_interactions',
  'ig_reels_avg_watch_time',
  'reels_skip_rate',
] as const;

/* Asked for instead when Instagram refuses one of the above for a post,
 * which it does for the whole request: a metric newer than the post, or
 * one Meta still marks as in development. */
export const BASIC_METRICS = [
  'reach',
  'saved',
  'shares',
  'likes',
  'comments',
  'total_interactions',
] as const;

/** Whether the insights job runs, unless INSTAGRAM_INSIGHTS is off. */
export function insightsEnabled(value: string | undefined): boolean {
  return !['off', 'false', '0', 'no'].includes(
    (value ?? '').trim().toLowerCase(),
  );
}

/** A listed post's kind for its insights, or null for one that isn't read. */
export function insightsProduct(
  media: Pick<AccountMedia, 'mediaProductType'>,
): InsightsProduct | null {
  return media.mediaProductType === 'FEED' || media.mediaProductType === 'REELS'
    ? media.mediaProductType
    : null;
}

export function metricsFor(product: InsightsProduct): readonly string[] {
  return product === 'REELS' ? REEL_METRICS : FEED_METRICS;
}

/**
 * The read a post is due, given the captures it has: day7 once it is a
 * week old (the only read of a post first seen after that), else day2 once
 * 50 hours have passed; null when neither is due.
 */
export function dueCapture(
  publishedAt: string,
  have: ReadonlySet<InsightsCapture>,
  now: Date,
): InsightsCapture | null {
  const age = now.getTime() - Date.parse(publishedAt);
  if (!Number.isFinite(age)) return null;
  if (age >= DAY7_AFTER_MS) return have.has('day7') ? null : 'day7';
  if (age >= DAY2_AFTER_MS) return have.has('day2') ? null : 'day2';
  return null;
}

/** A metric in Instagram's answer: its number under values or total_value. */
interface InsightsItem {
  name?: unknown;
  values?: { value?: unknown }[];
  total_value?: { value?: unknown };
}

/**
 * Instagram's insights answer as metric name to number. A metric it left
 * out, or gave no number for, isn't there: Meta answers an empty set
 * rather than 0 for data it doesn't have.
 */
export function parseInsights(body: unknown): Record<string, number> {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return {};
  const metrics: Record<string, number> = {};
  for (const item of data as InsightsItem[]) {
    const value = item?.values?.[0]?.value ?? item?.total_value?.value;
    if (
      typeof item?.name === 'string' &&
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      metrics[item.name] = value;
    }
  }
  return metrics;
}

/** An Instagram error as the insights job tells them apart. */
export interface InsightsError {
  message: string;
  code?: number;
}

/**
 * The token can't read insights: it lacks instagram_manage_insights (or,
 * with Instagram Login, instagram_business_manage_insights). Code 10, or a
 * permission code in the 200s, with a message about permission.
 */
export function isPermissionError(error: InsightsError): boolean {
  const permissionCode =
    error.code === 10 ||
    (error.code !== undefined && error.code >= 200 && error.code < 300);
  return permissionCode && /permission/i.test(error.message);
}

/* Instagram shows no insights for a post with fewer than 5 viewers, also
 * with code 10. */
export function isTooFewViewers(error: InsightsError): boolean {
  return error.code === 10 && /not enough viewers/i.test(error.message);
}

/* Code 100: a metric the post doesn't support, which refuses the whole request. */
export function isUnsupportedMetric(error: InsightsError): boolean {
  return error.code === 100 && /metric/i.test(error.message);
}
