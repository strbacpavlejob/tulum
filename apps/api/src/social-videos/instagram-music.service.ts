import { Injectable, Logger } from '@nestjs/common';
import {
  InstagramAudio,
  InstagramGraphService,
  instagramErrorMessage,
} from '../instagram-posts/instagram-graph.service';
import { RedisService } from '../redis/redis.service';
import {
  InstagramMusicPick,
  MusicCatalog,
  pickInstagramMusic,
} from './instagram-music';
import type { MusicProfile } from './music-library';

/*
 * Reads Instagram's music library for the reels (the rules are in
 * instagram-music.ts): the trending tracks and every style's searches, kept
 * in Redis for six hours, so a day's reel, its retries and the previews
 * share one round of about 30 calls. A search that fails is left out and
 * asked again next time; the reel only goes without Instagram's music when
 * nothing at all answers.
 */

const CATALOG_KEY = 'social-videos:instagram-music';
const CATALOG_TTL_SECONDS = 6 * 60 * 60;
/* The setup's check, when no catalog is cached; a failure is kept briefly. */
const STATUS_KEY = 'social-videos:instagram-music-status';
const STATUS_TTL_SECONDS = 60 * 60;
const FAILED_STATUS_TTL_SECONDS = 10 * 60;

const TRENDING_LIMIT = 50;
/* Searches sent at once. */
const CONCURRENCY = 4;

/** Whether Instagram's music answers, for the dashboard's setup. */
export interface InstagramMusicStatus {
  available: boolean;
  checkedAt: string;
  /** The most trending tracks now. */
  trending: { title: string; artist: string | null }[];
  error?: string;
}

@Injectable()
export class InstagramMusicService {
  private readonly logger = new Logger(InstagramMusicService.name);

  constructor(
    private readonly graph: InstagramGraphService,
    private readonly redisService: RedisService,
  ) {}

  /** A track for a reel (pickInstagramMusic), or why there is none. */
  async pick(input: {
    profile: MusicProfile;
    searches: Record<MusicProfile, readonly string[]>;
    extraSearches: readonly string[];
    recentAudioIds: readonly string[];
    recentTitles?: readonly string[];
    minSeconds: number;
    random?: () => number;
  }): Promise<{ pick: InstagramMusicPick } | { error: string }> {
    if (!this.graph.isConfigured()) {
      return { error: 'INSTAGRAM_ACCESS_TOKEN is not set' };
    }
    let catalog: MusicCatalog;
    try {
      catalog = await this.catalog([
        ...Object.values(input.searches).flat(),
        ...input.extraSearches,
      ]);
    } catch (error) {
      return { error: instagramErrorMessage(error) };
    }
    const pick = pickInstagramMusic(catalog, input);
    return pick
      ? { pick }
      : { error: "no track in Instagram's library is long enough" };
  }

  /** From the cached catalog, or else one call for the trending tracks. */
  async status(now = new Date()): Promise<InstagramMusicStatus> {
    if (!this.graph.isConfigured()) {
      return {
        available: false,
        checkedAt: now.toISOString(),
        trending: [],
        error: 'INSTAGRAM_ACCESS_TOKEN is not set',
      };
    }
    const cached = await this.redisService.get<MusicCatalog>(CATALOG_KEY);
    if (cached) {
      return {
        available: true,
        checkedAt: cached.fetchedAt,
        trending: names(cached.trending),
      };
    }
    const kept = await this.redisService.get<InstagramMusicStatus>(STATUS_KEY);
    if (kept) return kept;
    let status: InstagramMusicStatus;
    try {
      status = {
        available: true,
        checkedAt: now.toISOString(),
        trending: names(await this.graph.searchMusic(null, 10)),
      };
    } catch (error) {
      status = {
        available: false,
        checkedAt: now.toISOString(),
        trending: [],
        error: instagramErrorMessage(error),
      };
    }
    await this.redisService.set(
      STATUS_KEY,
      status,
      status.available ? STATUS_TTL_SECONDS : FAILED_STATUS_TTL_SECONDS,
    );
    return status;
  }

  /* The cached catalog, with the searches it lacks added. */
  private async catalog(queries: string[]): Promise<MusicCatalog> {
    const cached = await this.redisService.get<MusicCatalog>(CATALOG_KEY);
    const missing = [...new Set(queries)].filter(
      (query) => !cached?.searches[query],
    );
    if (cached && missing.length === 0) return cached;

    const failed: string[] = [];
    const catalog: MusicCatalog = cached ?? {
      fetchedAt: new Date().toISOString(),
      trending: [],
      searches: {},
    };
    if (!cached) {
      try {
        catalog.trending = await this.graph.searchMusic(null, TRENDING_LIMIT);
      } catch (error) {
        failed.push(`trending: ${instagramErrorMessage(error)}`);
      }
    }
    for (let i = 0; i < missing.length; i += CONCURRENCY) {
      const batch = missing.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((query) => this.graph.searchMusic(query)),
      );
      results.forEach((result, j) => {
        if (result.status === 'fulfilled') {
          catalog.searches[batch[j]] = result.value;
        } else {
          failed.push(`${batch[j]}: ${instagramErrorMessage(result.reason)}`);
        }
      });
    }
    if (failed.length > 0) {
      this.logger.warn(
        `social-videos.instagram-music-unread ${JSON.stringify({ failed })}`,
      );
    }
    if (
      catalog.trending.length === 0 &&
      Object.keys(catalog.searches).length === 0
    ) {
      throw new Error(failed[0] ?? "Instagram's music library answered empty");
    }
    // Kept until six hours after the first call, whatever was added since.
    const age = (Date.now() - Date.parse(catalog.fetchedAt)) / 1000;
    await this.redisService.set(
      CATALOG_KEY,
      catalog,
      Math.max(60, Math.round(CATALOG_TTL_SECONDS - age)),
    );
    return catalog;
  }
}

function names(audio: InstagramAudio[]) {
  return audio.slice(0, 3).map((a) => ({ title: a.title, artist: a.artist }));
}
