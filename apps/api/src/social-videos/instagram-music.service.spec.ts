import { describe, expect, it, jest } from '@jest/globals';
import {
  InstagramApiError,
  InstagramAudio,
  InstagramGraphService,
} from '../instagram-posts/instagram-graph.service';
import { RedisService } from '../redis/redis.service';
import type { MusicProfile } from './music-library';
import { InstagramMusicService } from './instagram-music.service';

/* Two styles are enough to see the calls. */
const SEARCHES = {
  club: ['techno', 'house'],
  general: ['party'],
} as unknown as Record<MusicProfile, readonly string[]>;

const audio = (audioId: string, title = audioId): InstagramAudio => ({
  audioId,
  title,
  artist: 'Artist',
  durationMs: 180_000,
  coverUrl: null,
  previewUrl: null,
});

function setup({ failing = [] as (string | null)[], configured = true } = {}) {
  const searchMusic = jest.fn<
    (query: string | null, limit?: number) => Promise<InstagramAudio[]>
  >((query) =>
    failing.includes(query)
      ? Promise.reject(new InstagramApiError('Service unavailable', false, 2))
      : Promise.resolve(
          query === null
            ? [audio('fire', 'Fire'), audio('wanna', 'Wanna Dance')]
            : [audio(`${query}-1`), audio(`${query}-2`)],
        ),
  );
  const graph = {
    isConfigured: () => configured,
    searchMusic,
  } as unknown as InstagramGraphService;
  const store = new Map<string, unknown>();
  const ttls = new Map<string, number>();
  const redis = {
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: unknown, ttl: number) => {
      store.set(key, structuredClone(value));
      ttls.set(key, ttl);
      return Promise.resolve();
    },
  } as unknown as RedisService;
  const service = new InstagramMusicService(graph, redis);
  const pick = (extraSearches: string[] = []) =>
    service.pick({
      profile: 'club',
      searches: SEARCHES,
      extraSearches,
      recentAudioIds: [],
      minSeconds: 20,
      random: () => 0,
    });
  return { service, searchMusic, store, ttls, pick };
}

const queries = (mock: jest.Mock) => mock.mock.calls.map(([query]) => query);

describe('InstagramMusicService', () => {
  it('reads the trending tracks and every search once, then answers from Redis', async () => {
    const { pick, searchMusic, ttls } = setup();

    await expect(pick()).resolves.toMatchObject({
      pick: { audio: { audioId: 'techno-1' }, profile: 'club' },
    });
    await pick();

    expect(queries(searchMusic)).toEqual([null, 'techno', 'house', 'party']);
    expect(searchMusic.mock.calls[0][1]).toBe(50);
    expect(ttls.get('social-videos:instagram-music')).toBeGreaterThan(
      6 * 3600 - 5,
    );
  });

  it('adds a search the cached library lacks, and only that one', async () => {
    const { pick, searchMusic } = setup();
    await pick();

    await pick(['jazz']);

    expect(queries(searchMusic)).toEqual([
      null,
      'techno',
      'house',
      'party',
      'jazz',
    ]);
  });

  it('leaves a failed search out and asks again next time', async () => {
    const { pick, searchMusic, store } = setup({ failing: ['techno'] });

    await expect(pick()).resolves.toMatchObject({
      pick: { audio: { audioId: 'house-1' } },
    });
    expect(
      Object.keys(
        (
          store.get('social-videos:instagram-music') as {
            searches: object;
          }
        ).searches,
      ),
    ).toEqual(['house', 'party']);

    await pick();
    expect(queries(searchMusic).filter((q) => q === 'techno')).toHaveLength(2);
  });

  it('says why there is no track when nothing answers, or no token is set', async () => {
    const down = setup({ failing: [null, 'techno', 'house', 'party'] });
    await expect(down.pick()).resolves.toEqual({
      error: 'trending: Service unavailable [2]',
    });
    expect(down.store.size).toBe(0);

    const unset = setup({ configured: false });
    await expect(unset.pick()).resolves.toEqual({
      error: 'INSTAGRAM_ACCESS_TOKEN is not set',
    });
    expect(unset.searchMusic).not.toHaveBeenCalled();
  });

  describe('status', () => {
    it('shows the cached trending tracks', async () => {
      const { service, pick, searchMusic } = setup();
      await pick();
      searchMusic.mockClear();

      await expect(service.status()).resolves.toMatchObject({
        available: true,
        trending: [
          { title: 'Fire', artist: 'Artist' },
          { title: 'Wanna Dance', artist: 'Artist' },
        ],
      });
      expect(searchMusic).not.toHaveBeenCalled();
    });

    it('asks once for the trending tracks without a cache, and keeps the answer', async () => {
      const { service, searchMusic, ttls } = setup();

      await service.status();
      await service.status();

      expect(searchMusic).toHaveBeenCalledTimes(1);
      expect(searchMusic.mock.calls[0]).toEqual([null, 10]);
      expect(ttls.get('social-videos:instagram-music-status')).toBe(3600);
    });

    it('says why it is unavailable, and asks again sooner', async () => {
      const { service, ttls } = setup({ failing: [null] });

      await expect(service.status()).resolves.toMatchObject({
        available: false,
        error: 'Service unavailable [2]',
      });
      expect(ttls.get('social-videos:instagram-music-status')).toBe(600);
    });
  });
});
