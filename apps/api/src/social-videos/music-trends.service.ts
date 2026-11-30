import { Injectable, Logger } from '@nestjs/common';
import { ApifyClient } from 'apify-client';
import { RedisService } from '../redis/redis.service';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';
import type { TrendingSound } from './music-library';
import { SocialVideoConfig } from './social-video-config';

/*
 * An optional weekly look at TikTok's trending sounds through an Apify
 * actor, off by default: no official API lists them, and Apify is paid. The
 * sounds are only names for the manual TikTok post (music-library.ts
 * manualSoundHint); none is ever downloaded or put in a video, since
 * trending tracks carry no license for that. It runs only with
 * SOCIAL_VIDEO_TRENDING_MUSIC_ENABLED, SOCIAL_VIDEO_APIFY_ENABLED, an actor
 * in SOCIAL_VIDEO_TRENDS_APIFY_ACTOR and a monthly budget above 0, and
 * stops at that budget, which it counts in Redis per calendar month.
 */

const SOUNDS_KEY = 'social-videos:trending-sounds';
const SOUNDS_TTL_SECONDS = 9 * 24 * 60 * 60;
const REFRESHED_KEY = 'social-videos:trends-refreshed';
const SPEND_KEY = 'social-videos:apify-spend';

/* One run may cost at most this, and waits this long. */
const MAX_RUN_USD = 0.5;
const RUN_TIMEOUT_SECONDS = 300;
const MAX_SOUNDS = 30;

export type TrendsRefresh =
  | 'disabled'
  | 'not-due'
  | 'over-budget'
  | 'refreshed'
  | 'failed';

@Injectable()
export class MusicTrendsService {
  private readonly logger = new Logger(MusicTrendsService.name);

  constructor(private readonly redisService: RedisService) {}

  /** The last refresh's sounds; empty when none ran. */
  async trending(): Promise<TrendingSound[]> {
    return (await this.redisService.get<TrendingSound[]>(SOUNDS_KEY)) ?? [];
  }

  /** Runs the actor if the refresh is set up and due this week. */
  async refreshIfDue(
    config: SocialVideoConfig,
    now = new Date(),
  ): Promise<TrendsRefresh> {
    const token = process.env.APIFY_API_TOKEN?.trim();
    if (
      !config.trendingMusic ||
      !config.apify ||
      !config.trendsActor ||
      !token ||
      config.monthlyApiBudgetUsd <= 0
    ) {
      return 'disabled';
    }
    const today = calendarDateInZone(now, config.timeZone);
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: config.timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    if (
      weekday !== config.musicRefreshAt.weekday ||
      time < config.musicRefreshAt.time
    ) {
      return 'not-due';
    }
    const claimed = await this.redisService.setIfAbsent(
      `${REFRESHED_KEY}:${today}`,
      { at: now.toISOString() },
      2 * 24 * 60 * 60,
    );
    if (!claimed) return 'not-due';

    const month = today.slice(0, 7);
    const spent =
      (await this.redisService.get<number>(`${SPEND_KEY}:${month}`)) ?? 0;
    const allowance = Math.min(MAX_RUN_USD, config.monthlyApiBudgetUsd - spent);
    if (allowance <= 0.01) {
      this.log('warn', 'trends-over-budget', {
        spent,
        budget: config.monthlyApiBudgetUsd,
      });
      return 'over-budget';
    }

    try {
      const client = new ApifyClient({ token });
      const run = await client
        .actor(config.trendsActor)
        .call(config.trendsInput, {
          timeout: RUN_TIMEOUT_SECONDS,
          maxTotalChargeUsd: allowance,
          log: null,
        });
      const cost = run.usageTotalUsd ?? allowance;
      await this.redisService.set(
        `${SPEND_KEY}:${month}`,
        spent + cost,
        40 * 24 * 60 * 60,
      );
      const { items } = await client
        .dataset(run.defaultDatasetId)
        .listItems({ limit: MAX_SOUNDS });
      const sounds = items
        .map(toTrendingSound)
        .filter((sound): sound is TrendingSound => sound !== null);
      await this.redisService.set(SOUNDS_KEY, sounds, SOUNDS_TTL_SECONDS);
      this.log('log', 'trends-refreshed', {
        sounds: sounds.length,
        costUsd: cost,
      });
      return 'refreshed';
    } catch (error) {
      this.log('error', 'trends-failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return 'failed';
    }
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`social-videos.${event} ${JSON.stringify(fields)}`);
  }
}

/* Actors name their fields differently; these are the common names. */
export function toTrendingSound(
  item: Record<string, unknown>,
): TrendingSound | null {
  const text = (...names: string[]) => {
    for (const name of names) {
      const value = item[name];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };
  const title = text('title', 'name', 'songName', 'musicName', 'soundTitle');
  if (!title) return null;
  const commercial = [
    'isCommercial',
    'commercial',
    'isCommerceMusic',
    'commercialUse',
  ]
    .map((name) => item[name])
    .find((value): value is boolean => typeof value === 'boolean');
  return {
    title,
    artist: text('artist', 'author', 'authorName', 'musicAuthor', 'singer'),
    url: text('url', 'link', 'musicUrl', 'tiktokUrl', 'shareUrl'),
    commercial: commercial ?? null,
  };
}
