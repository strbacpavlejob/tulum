import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { RedisService } from '../redis/redis.service';
import { socialVideoConfig } from './social-video-config';
import { MusicTrendsService, toTrendingSound } from './music-trends.service';

/* Monday 7 December 2026, 07:30 in Belgrade. */
const MONDAY = new Date('2026-12-07T06:30:00Z');

function service(store = new Map<string, unknown>()) {
  const redis = {
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    },
    setIfAbsent: (key: string, value: unknown) => {
      if (store.has(key)) return Promise.resolve(false);
      store.set(key, value);
      return Promise.resolve(true);
    },
  } as unknown as RedisService;
  return new MusicTrendsService(redis);
}

describe('MusicTrendsService', () => {
  const savedToken = process.env.APIFY_API_TOKEN;

  beforeEach(() => {
    process.env.APIFY_API_TOKEN = 'apify-token';
  });

  afterEach(() => {
    if (savedToken === undefined) delete process.env.APIFY_API_TOKEN;
    else process.env.APIFY_API_TOKEN = savedToken;
  });

  it('is off by default and spends nothing', async () => {
    const { config } = socialVideoConfig({});

    await expect(service().refreshIfDue(config, MONDAY)).resolves.toBe(
      'disabled',
    );
  });

  it('stays off without a budget, even when turned on', async () => {
    const { config } = socialVideoConfig({
      SOCIAL_VIDEO_TRENDING_MUSIC_ENABLED: 'true',
      SOCIAL_VIDEO_APIFY_ENABLED: 'true',
      SOCIAL_VIDEO_TRENDS_APIFY_ACTOR: 'someone/tiktok-trending-sounds',
    });

    await expect(service().refreshIfDue(config, MONDAY)).resolves.toBe(
      'disabled',
    );
  });

  it('runs on its weekday and time only, and once', async () => {
    const { config } = socialVideoConfig({
      SOCIAL_VIDEO_TRENDING_MUSIC_ENABLED: 'true',
      SOCIAL_VIDEO_APIFY_ENABLED: 'true',
      SOCIAL_VIDEO_TRENDS_APIFY_ACTOR: 'someone/tiktok-trending-sounds',
      SOCIAL_VIDEO_MONTHLY_API_BUDGET_USD: '1',
    });
    const store = new Map<string, unknown>([
      // This month's budget is used up, so the run stops before Apify.
      ['social-videos:apify-spend:2026-12', 1],
    ]);
    const trends = service(store);

    await expect(
      trends.refreshIfDue(config, new Date('2026-12-07T05:00:00Z')),
    ).resolves.toBe('not-due');
    await expect(
      trends.refreshIfDue(config, new Date('2026-12-08T06:30:00Z')),
    ).resolves.toBe('not-due');
    await expect(trends.refreshIfDue(config, MONDAY)).resolves.toBe(
      'over-budget',
    );
    await expect(trends.refreshIfDue(config, MONDAY)).resolves.toBe('not-due');
  });

  it('reads the sounds the last refresh kept', async () => {
    const store = new Map<string, unknown>([
      [
        'social-videos:trending-sounds',
        [{ title: 'Hit', artist: null, url: null, commercial: true }],
      ],
    ]);

    await expect(service(store).trending()).resolves.toHaveLength(1);
    await expect(service().trending()).resolves.toEqual([]);
  });
});

describe('toTrendingSound', () => {
  it("reads the actors' common field names", () => {
    expect(
      toTrendingSound({
        songName: 'Hit',
        authorName: 'DJ',
        link: 'https://www.tiktok.com/music/hit',
        isCommerceMusic: true,
      }),
    ).toEqual({
      title: 'Hit',
      artist: 'DJ',
      url: 'https://www.tiktok.com/music/hit',
      commercial: true,
    });
  });

  it('leaves out items without a title', () => {
    expect(toTrendingSound({ rank: 1 })).toBeNull();
  });
});
