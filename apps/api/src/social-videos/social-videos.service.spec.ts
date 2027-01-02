/**
 * The videos end to end: the daily reel's heartbeat, rendering and its
 * fallback, publishing to Instagram with Instagram's music, retries,
 * restarts and the temporary files' cleanup; previews and TikTok videos
 * made on the dashboard and posted by hand. The history is an in-memory
 * copy of the two tables with the same compare-and-set rules; the publisher
 * and the cleanup are the real services; Meta, R2, Redis and the renderer
 * are fakes, so nothing leaves the test.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import {
  InstagramContentLedgerService,
  LedgerOutcome,
  LedgerPublication,
} from '../instagram-posts/instagram-content-ledger.service';
import {
  AccountMedia,
  InstagramApiError,
  InstagramGraphService,
  PublishResult,
} from '../instagram-posts/instagram-graph.service';
import { PublicationHistoryService } from '../instagram-posts/publication-history.service';
import { R2Service, StoredObjectInfo } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { InstagramMusicService } from './instagram-music.service';
import { MusicTrendsService } from './music-trends.service';
import { SocialVideoAssetsService } from './social-video-assets.service';
import { SocialVideoCleanupService } from './social-video-cleanup.service';
import {
  GenerateInput,
  GenerateResult,
  RenderedVideo,
  SocialVideoGeneratorService,
} from './social-video-generator.service';
import {
  CleanupStatus,
  PublicationRecord,
  PublicationStatus,
  RenderStatus,
  SocialVideoHistoryMissingError,
  SocialVideoHistoryService,
  VideoRecord,
} from './social-video-history.service';
import { SocialVideoPublisherService } from './social-video-publisher.service';
import { RenderTimeoutError } from './video-renderer.service';
import { SocialVideosService } from './social-videos.service';

// Tuesday 1 December 2026; Belgrade is UTC+1.
const at = (time: string, date = '2026-12-01') =>
  new Date(`${date}T${time}:00+01:00`);
const TEMP = 'social-media/temp/';
const BASE = 'https://img.tulum-app.com';

/* The two tables in memory, with the same rules as the real service. */
class FakeHistory {
  videos: VideoRecord[] = [];
  missing = false;
  private seq = 0;

  check(): Promise<void> {
    return this.missing
      ? Promise.reject(new SocialVideoHistoryMissingError())
      : Promise.resolve();
  }

  async claimVideo(input: {
    videoKey: string;
    theme: VideoRecord['theme'];
    videoDate: string;
    template: VideoRecord['template'];
    now: Date;
  }): Promise<VideoRecord | null> {
    await this.check();
    if (this.videos.some((v) => v.videoKey === input.videoKey)) return null;
    const video: VideoRecord = {
      id: `video-${++this.seq}`,
      videoKey: input.videoKey,
      theme: input.theme,
      videoDate: input.videoDate,
      template: input.template,
      script: {},
      eventIds: [],
      events: [],
      mascots: [],
      music: null,
      renderStatus: 'rendering',
      renderAttempts: 1,
      renderError: null,
      renderStartedAt: input.now.toISOString(),
      renderedAt: null,
      renderMs: null,
      nextAttemptAt: null,
      videoObjectKey: null,
      coverObjectKey: null,
      videoBytes: null,
      durationSeconds: null,
      cleanupStatus: 'retained',
      cleanupAttempts: 0,
      cleanupError: null,
      assetsDeletedAt: null,
      createdAt: input.now.toISOString(),
      publications: [],
    };
    this.videos.push(video);
    return structuredClone(video);
  }

  async videoByKey(key: string) {
    await this.check();
    const video = this.videos.find((v) => v.videoKey === key);
    return video ? structuredClone(video) : null;
  }

  async video(id: string) {
    await this.check();
    const video = this.videos.find((v) => v.id === id);
    return video ? structuredClone(video) : null;
  }

  async videosSince(date: string) {
    await this.check();
    return structuredClone(
      this.videos
        .filter((v) => v.videoDate >= date)
        .sort((a, b) => b.videoDate.localeCompare(a.videoDate)),
    );
  }

  async videosWithFiles() {
    await this.check();
    return structuredClone(
      this.videos.filter((v) => v.videoObjectKey || v.coverObjectKey),
    );
  }

  async unfinishedRenders() {
    await this.check();
    return structuredClone(
      this.videos.filter(
        (v) => v.renderStatus === 'rendering' || v.renderStatus === 'failed',
      ),
    );
  }

  async openPublications() {
    await this.check();
    return structuredClone(
      this.publications().filter(
        (p) => p.status !== 'published' && p.status !== 'abandoned',
      ),
    );
  }

  async updateVideo(
    id: string,
    changes: Record<string, unknown>,
    expect: { render?: RenderStatus[]; cleanup?: CleanupStatus[] } = {},
  ) {
    await this.check();
    const video = this.videos.find((v) => v.id === id);
    if (!video) return false;
    if (expect.render && !expect.render.includes(video.renderStatus)) {
      return false;
    }
    if (expect.cleanup && !expect.cleanup.includes(video.cleanupStatus)) {
      return false;
    }
    apply(video, changes);
    return true;
  }

  async addPublications(
    videoId: string,
    rows: {
      platform: PublicationRecord['platform'];
      mode: PublicationRecord['mode'];
      status: PublicationStatus;
      caption: string;
      publishAfter: Date;
    }[],
  ) {
    await this.check();
    const video = this.videos.find((v) => v.id === videoId);
    for (const row of rows) {
      if (
        !video ||
        video.publications.some((p) => p.platform === row.platform)
      ) {
        continue;
      }
      video.publications.push({
        id: `${videoId}-${row.platform}`,
        videoId,
        platform: row.platform,
        mode: row.mode,
        status: row.status,
        caption: row.caption,
        publishAfter: row.publishAfter.toISOString(),
        containerId: null,
        mediaId: null,
        permalink: null,
        attempts: 0,
        nextAttemptAt: null,
        attemptStartedAt: null,
        error: null,
        approvedAt: null,
        publishedAt: null,
        abandonedAt: null,
        createdAt: row.publishAfter.toISOString(),
      });
    }
  }

  async updatePublication(
    id: string,
    from: PublicationStatus[],
    changes: Record<string, unknown>,
  ) {
    await this.check();
    const publication = this.publications().find((p) => p.id === id);
    if (!publication || !from.includes(publication.status)) return false;
    apply(publication, changes);
    return true;
  }

  publication(platform: string, videoIndex = 0): PublicationRecord | undefined {
    return this.videos[videoIndex]?.publications.find(
      (p) => p.platform === platform,
    );
  }

  private publications(): PublicationRecord[] {
    return this.videos.flatMap((v) => v.publications);
  }
}

/* Column names to the records' field names. */
function apply(target: object, changes: Record<string, unknown>): void {
  for (const [column, value] of Object.entries(changes)) {
    const field = column.replace(/_([a-z])/g, (_, c: string) =>
      c.toUpperCase(),
    );
    (target as Record<string, unknown>)[field] = value;
  }
}

function rendered(id = 'video-1'): RenderedVideo {
  return {
    template: 'night',
    script: {
      title: 'Concerts & culture this week',
      subtitle: '1 – 6 Dec',
      cta: 'Find events.',
    },
    events: [
      {
        id: 'e1',
        title: 'Gig',
        venueId: 'v1',
        venue: 'Dom',
        venueType: 'event_venue',
        startsAt: '2026-12-02T19:00:00Z',
      },
    ],
    mascots: [{ scene: 'intro', key: null, format: 'still' }],
    music: { source: 'none', reason: 'the music library is empty' },
    captions: {
      instagram: 'SAVE THIS FOR LATER 📌\nReel',
      tiktok: 'TikTok caption',
    },
    window: {
      date: '2026-12-01',
      lastDate: '2026-12-06',
      publishAt: at('12:00'),
      from: at('13:00'),
      until: at('00:00', '2026-12-07'),
    },
    videoObjectKey: `${TEMP}videos/${id}-run.mp4`,
    coverObjectKey: `${TEMP}covers/${id}-run.jpg`,
    videoUrl: `${BASE}/${TEMP}videos/${id}-run.mp4`,
    coverUrl: `${BASE}/${TEMP}covers/${id}-run.jpg`,
    videoBytes: 7_000_000,
    durationSeconds: 18.5,
    renderMs: 90_000,
    peakMemoryMb: 2000,
  };
}

/* A reel given a track from Instagram's library. */
function withInstagramMusic(id = 'video-1'): RenderedVideo {
  return {
    ...rendered(id),
    music: {
      source: 'instagram',
      trackId: 'instagram:audio-1',
      title: 'Vecherai Rado',
      artist: 'Azam Ali',
      license: "Instagram's music library",
      credit: null,
      bpm: null,
      instagram: {
        audioId: 'audio-1',
        coverUrl: null,
        previewUrl: null,
        durationSeconds: 229,
        query: 'narodna',
        trending: false,
        pickedAt: at('09:10').toISOString(),
      },
    },
  };
}

interface Fakes {
  history: FakeHistory;
  generate: jest.Mock<(input: GenerateInput) => Promise<GenerateResult>>;
  graph: {
    isConfigured: jest.Mock<() => boolean>;
    renewTokenIfDue: jest.Mock<() => Promise<string>>;
    createReelContainer: jest.Mock<(reel: object) => Promise<string>>;
    containerStatus: jest.Mock<
      (id: string) => Promise<{ statusCode: string; status: string | null }>
    >;
    publishReadyContainer: jest.Mock<(id: string) => Promise<PublishResult>>;
    recentMedia: jest.Mock<() => Promise<AccountMedia[]>>;
    mediaAudioType: jest.Mock<(id: string) => Promise<string | null>>;
  };
  ledger: {
    record: jest.Mock<
      (publication: LedgerPublication, outcome: LedgerOutcome) => Promise<void>
    >;
  };
  promotions: {
    recordReel: jest.Mock<
      (
        eventIds: readonly string[],
        runKey: string,
        media: { mediaId: string; permalink: string | null } | null,
        now?: Date,
      ) => Promise<void>
    >;
  };
  r2: {
    deleted: string[];
    objects: StoredObjectInfo[];
    failDeletes: boolean;
  };
  redis: Map<string, unknown>;
  service: SocialVideosService;
  cleanup: SocialVideoCleanupService;
}

function setup({
  statuses = ['FINISHED'],
}: { statuses?: string[] } = {}): Fakes {
  const history = new FakeHistory();
  const generate = jest.fn((input: GenerateInput) =>
    Promise.resolve<GenerateResult>({
      outcome: 'rendered',
      video: rendered(input.videoId ?? 'preview'),
    }),
  );
  let container = 0;
  const queue = [...statuses];
  const graph = {
    isConfigured: jest.fn(() => true),
    renewTokenIfDue: jest.fn(() => Promise.resolve('never-expires')),
    createReelContainer: jest.fn(() =>
      Promise.resolve(`container-${++container}`),
    ),
    containerStatus: jest.fn(() =>
      Promise.resolve({
        statusCode: (queue.length > 1 ? queue.shift() : queue[0]) ?? 'FINISHED',
        status: null,
      }),
    ),
    publishReadyContainer: jest.fn(() =>
      Promise.resolve<PublishResult>({
        status: 'published',
        mediaId: 'media-1',
        permalink: 'https://www.instagram.com/reel/abc/',
      }),
    ),
    // The account's newest posts: the reel the tests publish at 12:10.
    recentMedia: jest.fn(() =>
      Promise.resolve<AccountMedia[]>([
        {
          mediaId: 'media-found',
          permalink: 'https://www.instagram.com/reel/found/',
          mediaType: 'VIDEO',
          mediaProductType: 'REELS',
          timestamp: '2026-12-01T11:12:00+0000',
          caption: 'SAVE THIS FOR LATER 📌\nReel',
        },
      ]),
    ),
    mediaAudioType: jest.fn(() => Promise.resolve<string | null>('MUSIC')),
  };
  const r2 = {
    deleted: [] as string[],
    objects: [] as StoredObjectInfo[],
    failDeletes: false,
  };
  const r2Service = {
    isConfigured: () => true,
    publicBaseUrl: BASE,
    deleteObject: (key: string) => {
      if (r2.failDeletes) return Promise.reject(new Error('R2 unavailable'));
      r2.deleted.push(key);
      return Promise.resolve();
    },
    listObjects: (prefix: string) =>
      Promise.resolve(r2.objects.filter((o) => o.key.startsWith(prefix))),
  } as unknown as R2Service;
  const redis = new Map<string, unknown>();
  const redisService = {
    setIfAbsent: (key: string, value: unknown) => {
      if (redis.has(key)) return Promise.resolve(false);
      redis.set(key, value);
      return Promise.resolve(true);
    },
    del: (key: string) => {
      redis.delete(key);
      return Promise.resolve();
    },
    get: (key: string) => Promise.resolve(redis.get(key) ?? null),
    set: (key: string, value: unknown) => {
      redis.set(key, value);
      return Promise.resolve();
    },
  } as unknown as RedisService;

  const historyService = history as unknown as SocialVideoHistoryService;
  const graphService = graph as unknown as InstagramGraphService;
  const ledger = {
    record: jest.fn<
      (publication: LedgerPublication, outcome: LedgerOutcome) => Promise<void>
    >(() => Promise.resolve()),
  };
  const promotions = {
    recordReel: jest.fn<
      (
        eventIds: readonly string[],
        runKey: string,
        media: { mediaId: string; permalink: string | null } | null,
        now?: Date,
      ) => Promise<void>
    >(() => Promise.resolve()),
  };
  const publisher = new SocialVideoPublisherService(
    historyService,
    graphService,
    r2Service,
    ledger as unknown as InstagramContentLedgerService,
    promotions as unknown as PublicationHistoryService,
  );
  Object.assign(publisher, { sleep: () => Promise.resolve() });
  const cleanup = new SocialVideoCleanupService(historyService, r2Service);
  const trends = {
    trending: () => Promise.resolve([]),
    refreshIfDue: () => Promise.resolve('disabled'),
  } as unknown as MusicTrendsService;
  const instagramMusic = {
    status: () =>
      Promise.resolve({ available: true, checkedAt: '', trending: [] }),
  } as unknown as InstagramMusicService;
  const service = new SocialVideosService(
    {
      generate,
      candidates: jest.fn(),
    } as unknown as SocialVideoGeneratorService,
    publisher,
    cleanup,
    historyService,
    {} as SocialVideoAssetsService,
    trends,
    instagramMusic,
    redisService,
    r2Service,
    graphService,
  );
  return {
    history,
    generate,
    graph,
    ledger,
    promotions,
    r2,
    redis,
    service,
    cleanup,
  };
}

/* Waits for the preview or TikTok video rendering in the background. */
const backgroundDone = (service: SocialVideosService) =>
  (service as unknown as { backgroundRun: Promise<void> }).backgroundRun;

/* Lets the promise callbacks waiting now run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('SocialVideosService', () => {
  // The defaults: the daily reel goes out without anyone's approval. The
  // tests were written for a reel Monday to Saturday at exactly 12:00; the
  // default three a week are the rules' specs', and the delay has its own
  // test.
  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('SOCIAL_VIDEO_')) delete process.env[key];
    }
    process.env.SOCIAL_VIDEO_SCHEDULE =
      'mon:week,tue:culture,wed:food,thu:bars,fri:clubs,sat:tonight';
    process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES = '0';
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('SOCIAL_VIDEO_')) delete process.env[key];
    }
    delete process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES;
  });

  describe('the heartbeat', () => {
    it('does nothing while SOCIAL_VIDEO_ENABLED is off', async () => {
      process.env.SOCIAL_VIDEO_ENABLED = 'false';
      const { service, generate, redis } = setup();

      await expect(service.tick(at('09:10'))).resolves.toEqual({
        outcome: 'disabled',
      });
      expect(generate).not.toHaveBeenCalled();
      expect(redis.size).toBe(0);
    });

    it('waits for the migration, and says so once a day', async () => {
      const { service, history, generate, redis } = setup();
      history.missing = true;

      const first = await service.tick(at('09:10'));
      await service.tick(at('09:20'));

      expect(first.outcome).toBe('not-configured');
      expect(generate).not.toHaveBeenCalled();
      expect(
        [...redis.keys()].filter((k) => k.includes('not-configured')),
      ).toHaveLength(1);
    });

    it("renders the day's video once, at its time", async () => {
      const { service, generate, history } = setup();

      await service.tick(at('08:50'));
      expect(generate).not.toHaveBeenCalled();

      await service.tick(at('09:00'));
      await service.tick(at('09:10'));

      expect(generate).toHaveBeenCalledTimes(1);
      expect(generate.mock.calls[0][0]).toMatchObject({
        theme: 'culture',
        date: '2026-12-01',
        dryRun: false,
        platform: 'instagram',
        videoId: 'video-1',
      });
      expect(history.videos).toHaveLength(1);
      expect(history.videos[0]).toMatchObject({
        videoKey: 'video:2026-12-01',
        renderStatus: 'rendered',
        videoObjectKey: `${TEMP}videos/video-1-run.mp4`,
        eventIds: ['e1'],
      });
    });

    it('makes no video on Sunday', async () => {
      const { service, generate } = setup();

      await service.tick(at('10:00', '2026-12-06'));

      expect(generate).not.toHaveBeenCalled();
    });

    it("doesn't run while another tick holds the lock", async () => {
      const { service, generate, redis } = setup();
      redis.set('social-videos:lock', { at: 'earlier' });

      await expect(service.tick(at('09:10'))).resolves.toEqual({
        outcome: 'in-progress',
      });
      expect(generate).not.toHaveBeenCalled();
    });

    it('lets go of the lock after a tick', async () => {
      const { service, redis } = setup();

      await service.tick(at('09:10'));

      expect(redis.has('social-videos:lock')).toBe(false);
    });

    it("shows the week's events when the day's theme has too few", async () => {
      const { service, generate, history } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'too-few-events',
        eligible: 2,
        picked: 2,
      });

      await service.tick(at('09:10'));

      expect(generate.mock.calls.map(([input]) => input.theme)).toEqual([
        'culture',
        'week',
      ]);
      expect(history.videos[0]).toMatchObject({
        videoKey: 'video:2026-12-01',
        theme: 'week',
        renderStatus: 'rendered',
      });
      expect(history.publication('instagram')?.status).toBe('ready');
    });

    it('gives the day up when the week has too few events too', async () => {
      const { service, generate, history } = setup();
      generate.mockResolvedValue({
        outcome: 'too-few-events',
        eligible: 2,
        picked: 2,
      });

      await service.tick(at('09:10'));
      await service.tick(at('09:20'));

      expect(history.videos[0]).toMatchObject({ renderStatus: 'abandoned' });
      expect(history.videos[0].publications).toEqual([]);
      expect(generate).toHaveBeenCalledTimes(2);
    });
  });

  describe('dry run', () => {
    it('renders one preview a day and records nothing', async () => {
      process.env.SOCIAL_VIDEO_DRY_RUN = 'true';
      const { service, generate, history, graph } = setup();

      const first = await service.tick(at('09:10'));
      await service.tick(at('09:20'));

      expect(first).toMatchObject({ outcome: 'previewed' });
      expect(generate).toHaveBeenCalledTimes(1);
      expect(generate.mock.calls[0][0]).toMatchObject({
        dryRun: true,
        videoId: null,
      });
      expect(history.videos).toEqual([]);
      expect(graph.createReelContainer).not.toHaveBeenCalled();
    });
  });

  describe('publishing', () => {
    it("publishes the reel at its time without anyone's approval, then deletes its files", async () => {
      const { service, history, graph, r2 } = setup();
      await service.tick(at('09:10'));

      expect(history.videos[0].publications).toHaveLength(1);
      expect(history.publication('instagram')).toMatchObject({
        status: 'ready',
        mode: 'api',
        caption: 'SAVE THIS FOR LATER 📌\nReel',
        publishAfter: at('12:00').toISOString(),
      });

      await service.tick(at('12:10'));

      expect(graph.createReelContainer).toHaveBeenCalledWith({
        videoUrl: `${BASE}/${TEMP}videos/video-1-run.mp4`,
        coverUrl: `${BASE}/${TEMP}covers/video-1-run.jpg`,
        caption: 'SAVE THIS FOR LATER 📌\nReel',
        shareToFeed: true,
        audioId: null,
      });
      expect(history.publication('instagram')).toMatchObject({
        status: 'published',
        mediaId: 'media-1',
        permalink: 'https://www.instagram.com/reel/abc/',
      });
      // In the same tick: Instagram has the reel, so R2 needn't keep it.
      expect(r2.deleted.sort()).toEqual([
        `${TEMP}covers/video-1-run.jpg`,
        `${TEMP}videos/video-1-run.mp4`,
      ]);
      expect(history.videos[0]).toMatchObject({
        cleanupStatus: 'cleaned_up',
        videoObjectKey: null,
        coverObjectKey: null,
        assetsDeletedAt: at('12:10').toISOString(),
        // The history stays.
        renderStatus: 'rendered',
        eventIds: ['e1'],
      });
    });

    it("waits for an admin's approval when SOCIAL_VIDEO_REQUIRE_APPROVAL is on", async () => {
      process.env.SOCIAL_VIDEO_REQUIRE_APPROVAL = 'true';
      const { service, history, graph } = setup();
      await service.tick(at('09:10'));
      expect(history.publication('instagram')?.status).toBe(
        'awaiting_approval',
      );

      await service.tick(at('12:10'));
      expect(graph.createReelContainer).not.toHaveBeenCalled();

      await service.approve('video-1', at('12:15'));
      await service.tick(at('12:20'));

      expect(history.publication('instagram')?.status).toBe('published');
    });

    it("doesn't publish before its time", async () => {
      const { service, graph } = setup();

      await service.tick(at('09:10'));
      await service.tick(at('11:50'));

      expect(graph.createReelContainer).not.toHaveBeenCalled();
    });

    it("publishes the reel its day's delay after its time", async () => {
      // 1 December's reel waits 12 of up to 20 minutes.
      delete process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES;
      const { service, history, graph } = setup();
      await service.tick(at('09:10'));
      expect(history.publication('instagram')?.publishAfter).toBe(
        at('12:12').toISOString(),
      );

      await service.tick(at('12:10'));
      expect(graph.createReelContainer).not.toHaveBeenCalled();
      await service.tick(at('12:20'));
      expect(history.publication('instagram')?.status).toBe('published');
    });

    it('keeps polling a container Instagram is still processing, and keeps the file', async () => {
      const { service, history, graph, r2 } = setup({
        statuses: Array<string>(7).fill('IN_PROGRESS').concat('FINISHED'),
      });
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      expect(history.publication('instagram')).toMatchObject({
        status: 'processing',
        containerId: 'container-1',
      });
      expect(r2.deleted).toEqual([]);

      await service.tick(at('12:20'));
      expect(history.publication('instagram')?.status).toBe('published');
      expect(graph.createReelContainer).toHaveBeenCalledTimes(1);
      expect(graph.publishReadyContainer).toHaveBeenCalledTimes(1);
      expect(r2.deleted).toHaveLength(2);
    });

    it('tries a refused publication again later from the same file, without rendering again', async () => {
      const { service, history, graph, generate, r2 } = setup();
      graph.createReelContainer.mockRejectedValueOnce(
        new InstagramApiError('The video could not be fetched', true, 9004),
      );
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      expect(history.publication('instagram')).toMatchObject({
        status: 'failed',
        attempts: 1,
        error: 'The video could not be fetched [9004]',
        nextAttemptAt: at('12:40').toISOString(),
      });

      await service.tick(at('12:30'));
      expect(graph.createReelContainer).toHaveBeenCalledTimes(1);

      await service.tick(at('12:40'));
      expect(history.publication('instagram')).toMatchObject({
        status: 'published',
        attempts: 2,
      });
      expect(generate).toHaveBeenCalledTimes(1);
      expect(r2.deleted).toHaveLength(2);
    });

    it('gives a publication up after its last try', async () => {
      process.env.SOCIAL_VIDEO_MAX_RETRIES = '2';
      const { service, history, graph, r2 } = setup();
      graph.createReelContainer.mockRejectedValue(
        new InstagramApiError('Invalid video', true, 2207026),
      );
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      await service.tick(at('12:40'));

      expect(history.publication('instagram')).toMatchObject({
        status: 'abandoned',
        attempts: 2,
      });
      // Nothing needs the file any more.
      expect(r2.deleted).toHaveLength(2);
    });

    it('records a published reel in the ledger, until the Monday after its week', async () => {
      const { service, ledger } = setup();
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));

      expect(ledger.record).toHaveBeenCalledTimes(1);
      const [publication, outcome] = ledger.record.mock.calls[0];
      expect(publication).toMatchObject({
        content: {
          contentType: 'reel',
          mediaFormat: 'reel',
          lifecycle: 'weekly',
          expiresAt: new Date('2026-12-07T05:00:00Z'),
          contentDate: '2026-12-01',
        },
        runKey: expect.stringMatching(/:instagram:1$/),
        caption: 'SAVE THIS FOR LATER 📌\nReel',
        events: [expect.objectContaining({ id: 'e1', venue: 'Dom' })],
        startedAt: at('12:10'),
      });
      expect(outcome).toMatchObject({
        status: 'published',
        mediaId: 'media-1',
        source: 'publish_response',
        containerId: 'container-1',
      });
    });

    it("records a published reel's events in the promotion history, and keeps going if that fails", async () => {
      const { service, history, ledger, promotions } = setup();
      promotions.recordReel.mockRejectedValueOnce(
        new Error('Supabase is down'),
      );
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));

      expect(promotions.recordReel).toHaveBeenCalledWith(
        ['e1'],
        ledger.record.mock.calls[0][0].runKey,
        { mediaId: 'media-1', permalink: expect.any(String) },
        at('12:10'),
      );
      expect(history.publication('instagram')?.status).toBe('published');
    });

    it('records the events of a reel that may be up without its media', async () => {
      const { service, graph, promotions } = setup({
        statuses: ['FINISHED', 'PUBLISHED'],
      });
      graph.publishReadyContainer.mockResolvedValueOnce({
        status: 'unknown',
        error: 'timeout of 30000ms exceeded',
      });
      graph.recentMedia.mockResolvedValue([]);
      await service.tick(at('09:10'));
      await service.tick(at('12:10'));
      expect(promotions.recordReel).not.toHaveBeenCalled();

      await service.tick(at('12:20'));

      expect(promotions.recordReel).toHaveBeenCalledWith(
        ['e1'],
        expect.stringMatching(/:instagram:1$/),
        null,
        at('12:20'),
      );
    });

    it('reconciles an unclear media_publish from the container instead of posting again', async () => {
      const { service, history, graph, ledger } = setup({
        statuses: ['FINISHED', 'PUBLISHED'],
      });
      graph.publishReadyContainer.mockResolvedValueOnce({
        status: 'unknown',
        error: 'timeout of 30000ms exceeded',
      });
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      expect(history.publication('instagram')?.status).toBe('unknown');

      await service.tick(at('12:20'));
      expect(history.publication('instagram')).toMatchObject({
        status: 'published',
        mediaId: 'media-found',
        permalink: 'https://www.instagram.com/reel/found/',
      });
      expect(graph.publishReadyContainer).toHaveBeenCalledTimes(1);
      // Found by matching, so the ledger asks a person before any API removal.
      expect(ledger.record.mock.calls[0][1]).toMatchObject({
        status: 'published',
        mediaId: 'media-found',
        source: 'recovered',
        containerId: 'container-1',
      });
    });

    it('leaves the reel for a person when more than one could be it', async () => {
      const { service, history, graph, ledger } = setup({
        statuses: ['FINISHED', 'PUBLISHED'],
      });
      graph.publishReadyContainer.mockResolvedValueOnce({
        status: 'unknown',
        error: 'timeout of 30000ms exceeded',
      });
      const reel: AccountMedia = {
        mediaId: 'media-a',
        permalink: null,
        mediaType: 'VIDEO',
        mediaProductType: 'REELS',
        timestamp: '2026-12-01T11:12:00+0000',
        caption: 'SAVE THIS FOR LATER 📌\nReel',
      };
      graph.recentMedia.mockResolvedValue([
        reel,
        { ...reel, mediaId: 'media-b', timestamp: '2026-12-01T11:14:00+0000' },
      ]);
      await service.tick(at('09:10'));
      await service.tick(at('12:10'));

      await service.tick(at('12:20'));

      expect(history.publication('instagram')).toMatchObject({
        status: 'published',
        mediaId: null,
        error:
          'Published; 2 reels on the account could be it: confirm one in the ledger',
      });
      expect(ledger.record.mock.calls[0][1]).toMatchObject({
        status: 'unknown',
        containerId: 'container-1',
        recovery: {
          container: 'PUBLISHED',
          candidates: [
            expect.objectContaining({
              mediaId: 'media-a',
              captionMatches: true,
            }),
            expect.objectContaining({
              mediaId: 'media-b',
              captionMatches: true,
            }),
          ],
        },
      });
    });

    it('publishes the same container again when the unclear media_publish did nothing', async () => {
      const { service, history, graph } = setup({ statuses: ['FINISHED'] });
      graph.publishReadyContainer.mockResolvedValueOnce({
        status: 'unknown',
        error: 'An unknown error occurred',
      });
      await service.tick(at('09:10'));
      await service.tick(at('12:10'));

      await service.tick(at('12:20'));

      expect(graph.publishReadyContainer).toHaveBeenCalledTimes(2);
      expect(graph.publishReadyContainer.mock.calls[1][0]).toBe('container-1');
      expect(history.publication('instagram')?.status).toBe('published');
      expect(graph.createReelContainer).toHaveBeenCalledTimes(1);
    });

    it('makes a new container when Instagram could not process the first', async () => {
      const { service, history, graph } = setup({
        statuses: ['ERROR', 'FINISHED'],
      });
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      expect(history.publication('instagram')?.status).toBe('failed');

      await service.tick(at('12:40'));
      expect(graph.createReelContainer).toHaveBeenCalledTimes(2);
      expect(history.publication('instagram')?.status).toBe('published');
    });

    it("leaves a publication alone while Instagram isn't set up", async () => {
      const { service, history, graph } = setup();
      graph.isConfigured.mockReturnValue(false);
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));

      expect(history.publication('instagram')?.status).toBe('ready');
    });
  });

  describe("Instagram's music", () => {
    it('publishes the reel with its track and checks Instagram plays it', async () => {
      const { service, history, graph, generate } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'rendered',
        video: withInstagramMusic(),
      });
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));

      expect(graph.createReelContainer.mock.calls[0][0]).toMatchObject({
        audioId: 'audio-1',
      });
      expect(graph.mediaAudioType).toHaveBeenCalledWith('media-1');
      expect(history.publication('instagram')?.status).toBe('published');
      expect(history.videos[0].music?.instagram).toMatchObject({
        audioId: 'audio-1',
        publishedAudio: 'MUSIC',
      });
      expect(history.videos[0].music?.instagram?.dropped).toBeUndefined();
    });

    it('publishes the reel without the track when Instagram refuses it', async () => {
      const { service, history, graph, generate } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'rendered',
        video: withInstagramMusic(),
      });
      graph.createReelContainer.mockRejectedValueOnce(
        new InstagramApiError(
          'Invalid parameter (audio_configuration)',
          true,
          100,
        ),
      );
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));

      expect(graph.createReelContainer).toHaveBeenCalledTimes(2);
      expect(graph.createReelContainer.mock.calls[1][0]).not.toHaveProperty(
        'audioId',
      );
      expect(history.publication('instagram')).toMatchObject({
        status: 'published',
        attempts: 1,
      });
      expect(history.videos[0].music?.instagram?.dropped).toBe(
        'Invalid parameter (audio_configuration) [100]',
      );
    });

    it('drops the track for the next try when Instagram could not process it', async () => {
      const { service, history, graph, generate } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'rendered',
        video: withInstagramMusic(),
      });
      graph.containerStatus.mockResolvedValueOnce({
        statusCode: 'ERROR',
        status: 'The audio is not available',
      });
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      expect(history.publication('instagram')?.status).toBe('failed');
      await service.tick(at('12:40'));

      expect(graph.createReelContainer.mock.calls.map(([r]) => r)).toEqual([
        expect.objectContaining({ audioId: 'audio-1' }),
        expect.objectContaining({ audioId: null }),
      ]);
      expect(history.publication('instagram')?.status).toBe('published');
    });

    it('leaves the track off the last try, in case it was the trouble', async () => {
      process.env.SOCIAL_VIDEO_MAX_RETRIES = '2';
      const { service, history, graph, generate } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'rendered',
        video: withInstagramMusic(),
      });
      graph.createReelContainer.mockRejectedValueOnce(
        new InstagramApiError('The video could not be fetched', true, 9004),
      );
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));
      await service.tick(at('12:40'));

      expect(graph.createReelContainer.mock.calls.map(([r]) => r)).toEqual([
        expect.objectContaining({ audioId: 'audio-1' }),
        expect.objectContaining({ audioId: null }),
      ]);
      expect(history.publication('instagram')?.status).toBe('published');
    });
  });

  describe('render failures and restarts', () => {
    it('tries a failed render again after its wait', async () => {
      const { service, generate, history } = setup();
      generate.mockRejectedValueOnce(new Error('Chrome crashed'));

      await service.tick(at('09:10'));
      expect(history.videos[0]).toMatchObject({
        renderStatus: 'failed',
        renderError: 'Chrome crashed',
        nextAttemptAt: at('09:40').toISOString(),
      });

      await service.tick(at('09:30'));
      expect(generate).toHaveBeenCalledTimes(1);

      await service.tick(at('09:40'));
      expect(generate).toHaveBeenCalledTimes(2);
      expect(history.videos[0]).toMatchObject({
        renderStatus: 'rendered',
        renderAttempts: 2,
      });
    });

    it('counts a render that ran over its time as failed', async () => {
      const { service, generate, history } = setup();
      generate.mockRejectedValueOnce(
        new RenderTimeoutError('The render ran over 600 s and was killed'),
      );

      await service.tick(at('09:10'));

      expect(history.videos[0]).toMatchObject({
        renderStatus: 'failed',
        renderError: 'The render ran over 600 s and was killed',
      });
    });

    it('gives a render up after its last try', async () => {
      process.env.SOCIAL_VIDEO_MAX_RETRIES = '2';
      const { service, generate, history } = setup();
      generate.mockRejectedValue(new Error('No space left'));

      await service.tick(at('09:10'));
      await service.tick(at('09:40'));
      await service.tick(at('10:40'));

      expect(generate).toHaveBeenCalledTimes(2);
      expect(history.videos[0].renderStatus).toBe('abandoned');
    });

    it('picks up a render a restart interrupted', async () => {
      const { service, generate, history } = setup();
      await history.claimVideo({
        videoKey: 'video:2026-12-01',
        theme: 'culture',
        videoDate: '2026-12-01',
        template: 'pop',
        now: at('09:00'),
      });

      // Within the time Chrome's download, the bundle and the render may
      // take (55 minutes): it may still be running elsewhere.
      await service.tick(at('09:10'));
      await service.tick(at('09:50'));
      expect(history.videos[0].renderStatus).toBe('rendering');

      await service.tick(at('10:00'));
      expect(history.videos[0].renderStatus).toBe('failed');

      await service.tick(at('10:10'));
      expect(history.videos[0].renderStatus).toBe('rendered');
      expect(generate).toHaveBeenCalledTimes(1);
    });

    it('tries a publication a restart interrupted before its container', async () => {
      const { service, history, graph } = setup();
      await service.tick(at('09:10'));
      const publication = history.publication('instagram')!;
      Object.assign(publication, {
        status: 'publishing',
        attempts: 1,
        attemptStartedAt: at('12:00').toISOString(),
      });

      await service.tick(at('12:05'));
      expect(publication.status).toBe('publishing');

      await service.tick(at('12:20'));
      expect(publication.status).toBe('failed');

      await service.tick(at('12:30'));
      expect(publication.status).toBe('published');
      expect(graph.createReelContainer).toHaveBeenCalledTimes(1);
    });
  });

  describe('the hourly sweep', () => {
    it('abandons what waited past the retention and deletes the files', async () => {
      process.env.SOCIAL_VIDEO_REQUIRE_APPROVAL = 'true';
      const { service, history, r2 } = setup();
      await service.tick(at('09:10'));

      await service.sweep(at('09:00', '2026-12-04'));
      expect(r2.deleted).toEqual([]);

      await service.sweep(at('09:15', '2026-12-04'));
      expect(history.publication('instagram')).toMatchObject({
        status: 'abandoned',
        error: 'Not published within 72 hours',
      });
      expect(r2.deleted).toHaveLength(2);
      expect(history.videos[0].cleanupStatus).toBe('cleaned_up');
    });

    it('keeps the file of a publication Instagram is still working on', async () => {
      const { service, history, r2 } = setup({ statuses: ['IN_PROGRESS'] });
      await service.tick(at('09:10'));
      await service.tick(at('12:10'));

      await service.sweep(at('10:00', '2026-12-04'));

      expect(history.publication('instagram')?.status).toBe('processing');
      expect(r2.deleted).toEqual([]);
    });

    it('tries a failed deletion again', async () => {
      const { service, history, r2 } = setup();
      r2.failDeletes = true;
      await service.tick(at('09:10'));
      await service.tick(at('12:10'));

      expect(history.videos[0]).toMatchObject({
        cleanupStatus: 'failed',
        cleanupAttempts: 1,
        cleanupError: 'R2 unavailable',
      });

      r2.failDeletes = false;
      await service.sweep(at('13:35'));

      expect(history.videos[0].cleanupStatus).toBe('cleaned_up');
      expect(r2.deleted).toHaveLength(2);
    });

    it('deletes stray temporary files once they are old, and nothing else', async () => {
      const { service, r2 } = setup();
      const old = new Date('2026-11-20T00:00:00Z');
      r2.objects = [
        {
          key: `${TEMP}videos/crashed-run.mp4`,
          size: 1,
          etag: null,
          lastModified: old,
        },
        {
          key: `${TEMP}previews/2026-12-01-culture.mp4`,
          size: 1,
          etag: null,
          lastModified: at('09:10'),
        },
        {
          key: 'social-media/assets/mascots/club/disco.webm',
          size: 1,
          etag: null,
          lastModified: old,
        },
      ];

      await service.sweep(at('10:35'));

      expect(r2.deleted).toEqual([`${TEMP}videos/crashed-run.mp4`]);
    });

    it('never deletes a file outside the temporary folder', async () => {
      const { service, history, r2, generate } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'rendered',
        video: {
          ...rendered(),
          videoObjectKey: 'social-media/assets/music/theme.mp3',
        },
      });
      await service.tick(at('09:10'));

      await service.tick(at('12:10'));

      expect(r2.deleted).toEqual([]);
      expect(history.videos[0].cleanupError).toMatch(
        /outside social-media\/temp/,
      );
    });
  });

  describe('admin actions', () => {
    it('gives a reel up before it goes out, and deletes its files', async () => {
      const { service, history, r2 } = setup();
      await service.tick(at('09:10'));

      await service.abandon('video-1', 'instagram', at('10:00'));

      expect(history.publication('instagram')).toMatchObject({
        status: 'abandoned',
        error: 'Abandoned by an admin',
      });
      expect(r2.deleted).toHaveLength(2);
    });

    it('records a manual video and publishes it like a scheduled one', async () => {
      const { service, history, generate } = setup();

      await service.generateNow({
        theme: 'clubs',
        dryRun: false,
        now: at('15:00'),
      });

      expect(generate.mock.calls[0][0]).toMatchObject({
        theme: 'clubs',
        dryRun: false,
      });
      expect(history.videos[0].videoKey).toMatch(/^video:2026-12-01:manual-/);
      expect(history.videos[0].publications).toHaveLength(1);
      expect(history.publication('instagram')?.status).toBe('ready');
    });

    it('previews the reel without recording anything', async () => {
      const { service, history, generate } = setup();

      await service.generateNow({ dryRun: true, now: at('15:00') });
      await backgroundDone(service);

      expect(generate.mock.calls[0][0]).toMatchObject({
        theme: 'culture',
        dryRun: true,
        platform: 'instagram',
      });
      expect(history.videos).toEqual([]);
    });
  });

  // A render takes minutes, longer than a request may (Vercel cut the
  // dashboard's at 5), so a preview answers at once and renders behind.
  describe('previews in the background', () => {
    it('answers at once and keeps the result for the dashboard', async () => {
      const { service, generate, redis } = setup();
      let finish = () => {};
      generate.mockImplementationOnce(async (input: GenerateInput) => {
        input.onProgress?.('browser', 0.5);
        await new Promise<void>((resolve) => (finish = resolve));
        return { outcome: 'rendered', video: rendered('preview') };
      });

      const answer = await service.generateNow({
        theme: 'clubs',
        dryRun: true,
        now: at('15:00'),
      });

      expect(answer).toMatchObject({
        outcome: 'started',
        render: { kind: 'preview', status: 'rendering', theme: 'clubs' },
      });
      await settle();
      expect(await service.latestRender('preview', at('15:01'))).toMatchObject({
        status: 'rendering',
        stage: 'browser',
        progress: 0.5,
      });
      expect(redis.has('social-videos:lock')).toBe(true);

      finish();
      await backgroundDone(service);

      expect(await service.latestRender('preview', at('15:05'))).toMatchObject({
        status: 'rendered',
        stage: null,
        video: {
          videoUrl: expect.stringContaining('preview'),
          captions: { instagram: expect.any(String) },
        },
      });
      expect(redis.has('social-videos:lock')).toBe(false);
    });

    it('says another render is running instead of starting a second', async () => {
      const { service, generate, redis } = setup();
      redis.set('social-videos:lock', { at: 'earlier' });

      await expect(
        service.generateNow({ dryRun: true, now: at('15:00') }),
      ).resolves.toEqual({ outcome: 'in-progress' });
      expect(generate).not.toHaveBeenCalled();
    });

    it('keeps a failed preview with its error, and lets go of the lock', async () => {
      const { service, generate, redis } = setup();
      generate.mockRejectedValueOnce(new Error('Chrome would not start'));

      await service.generateNow({ dryRun: true, now: at('15:00') });
      await backgroundDone(service);

      expect(await service.latestRender('preview', at('15:05'))).toMatchObject({
        status: 'failed',
        error: 'Chrome would not start',
      });
      expect(redis.has('social-videos:lock')).toBe(false);
    });

    it('keeps too few events as the answer', async () => {
      const { service, generate } = setup();
      generate.mockResolvedValueOnce({
        outcome: 'too-few-events',
        eligible: 2,
        picked: 2,
      });

      await service.generateNow({ dryRun: true, now: at('15:00') });
      await backgroundDone(service);

      expect(await service.latestRender('preview', at('15:05'))).toMatchObject({
        status: 'too-few-events',
        eligible: 2,
        picked: 2,
      });
    });

    it('calls a preview still rendering after every timeout ran out cut off', async () => {
      const { service, redis } = setup();
      redis.set('social-videos:last-preview', {
        status: 'rendering',
        theme: 'week',
        date: '2026-12-01',
        startedAt: at('09:00').toISOString(),
        stage: 'render',
        progress: 0.4,
      });

      expect(await service.latestRender('preview', at('09:30'))).toMatchObject({
        status: 'rendering',
      });
      expect(await service.latestRender('preview', at('11:00'))).toMatchObject({
        status: 'failed',
        stage: null,
      });
    });

    it('shows the daily dry run as the latest preview too', async () => {
      process.env.SOCIAL_VIDEO_DRY_RUN = 'true';
      const { service } = setup();

      await service.tick(at('09:10'));

      expect(await service.latestRender('preview', at('09:20'))).toMatchObject({
        status: 'rendered',
      });
    });
  });
  // TikTok's API can't post for Tulum, so an admin makes a TikTok video on
  // the dashboard whenever they like and posts it by hand.
  describe('TikTok videos from the dashboard', () => {
    it('renders one in the background, whatever the settings, and records it to post by hand', async () => {
      process.env.SOCIAL_VIDEO_ENABLED = 'false';
      process.env.SOCIAL_VIDEO_INSTAGRAM_ENABLED = 'false';
      const { service, generate, history, redis } = setup();

      const answer = await service.startTikTok({
        theme: 'bars',
        now: at('15:00'),
      });
      expect(answer).toMatchObject({
        outcome: 'started',
        render: {
          kind: 'tiktok',
          status: 'rendering',
          theme: 'bars',
          videoId: 'video-1',
        },
      });
      await backgroundDone(service);

      expect(generate.mock.calls[0][0]).toMatchObject({
        theme: 'bars',
        platform: 'tiktok',
        dryRun: false,
        videoId: 'video-1',
      });
      expect(history.videos[0]).toMatchObject({
        videoKey: expect.stringMatching(/^tiktok:2026-12-01:/),
        theme: 'bars',
        renderStatus: 'rendered',
      });
      expect(history.videos[0].publications).toEqual([
        expect.objectContaining({
          platform: 'tiktok',
          mode: 'manual',
          status: 'manual',
          caption: 'TikTok caption',
        }),
      ]);
      expect(await service.latestRender('tiktok', at('15:05'))).toMatchObject({
        kind: 'tiktok',
        status: 'rendered',
        videoId: 'video-1',
        video: { captions: { tiktok: 'TikTok caption' } },
      });
      expect((await service.list(at('15:05')))[0]).toMatchObject({
        kind: 'tiktok',
      });
      expect(redis.has('social-videos:lock')).toBe(false);
    });

    it('deletes its files once it is confirmed posted', async () => {
      const { service, history, r2 } = setup();
      await service.startTikTok({ now: at('15:00') });
      await backgroundDone(service);

      await service.confirm(
        'video-1',
        'tiktok',
        'https://www.tiktok.com/@tulum_app/video/1',
        at('16:00'),
      );

      expect(history.publication('tiktok')).toMatchObject({
        status: 'published',
        permalink: 'https://www.tiktok.com/@tulum_app/video/1',
      });
      expect(r2.deleted).toHaveLength(2);
      expect(history.videos[0].cleanupStatus).toBe('cleaned_up');
    });

    it('gives one up when it waited past the retention, and deletes its files', async () => {
      const { service, history, r2 } = setup();
      await service.startTikTok({ now: at('15:00') });
      await backgroundDone(service);

      await service.sweep(at('15:30', '2026-12-04'));

      expect(history.publication('tiktok')).toMatchObject({
        status: 'abandoned',
        error: 'Not published within 72 hours',
      });
      expect(r2.deleted).toHaveLength(2);
    });

    it("keeps its own history: a reel's events may show again, and the reel's don't count its", async () => {
      const { service, generate, history } = setup();
      await service.tick(at('09:10'));

      await service.startTikTok({ now: at('15:00') });
      await backgroundDone(service);
      expect(generate.mock.calls[1][0].history).toEqual([]);

      // The next day's reel looks back over reels only.
      await service.tick(at('09:10', '2026-12-02'));
      expect(
        generate.mock.calls[2][0].history.map((video) => video.videoKey),
      ).toEqual(['video:2026-12-01']);
      expect(history.videos).toHaveLength(3);
    });

    it('is never published or rendered again by the cron', async () => {
      const { service, history, graph } = setup();
      await service.startTikTok({ now: at('08:00') });
      await backgroundDone(service);

      await service.tick(at('12:10'));
      await service.tick(at('12:20'));

      expect(history.videos[0].publications).toEqual([
        expect.objectContaining({ platform: 'tiktok', status: 'manual' }),
      ]);
      // Only the day's reel went to Instagram.
      expect(graph.createReelContainer).toHaveBeenCalledTimes(1);
    });

    it('gives up a TikTok render a restart interrupted, and never makes it a reel', async () => {
      const { service, generate, history } = setup();
      await history.claimVideo({
        videoKey: 'tiktok:2026-12-01:run',
        theme: 'bars',
        videoDate: '2026-12-01',
        template: 'night',
        now: at('08:00'),
      });

      await service.tick(at('09:10'));
      await service.tick(at('09:20'));

      expect(history.videos[0]).toMatchObject({
        renderStatus: 'abandoned',
        renderError: 'Interrupted',
        publications: [],
      });
      // Only the day's reel was rendered.
      expect(generate).toHaveBeenCalledTimes(1);
      expect(generate.mock.calls[0][0].videoId).toBe('video-2');
    });

    it('records too few events and a failed render as given up', async () => {
      const { service, generate, history } = setup();
      generate
        .mockResolvedValueOnce({
          outcome: 'too-few-events',
          eligible: 1,
          picked: 1,
        })
        .mockRejectedValueOnce(new Error('Chrome would not start'));

      await service.startTikTok({ theme: 'clubs', now: at('15:00') });
      await backgroundDone(service);
      expect(await service.latestRender('tiktok', at('15:01'))).toMatchObject({
        status: 'too-few-events',
        eligible: 1,
        picked: 1,
      });

      await service.startTikTok({ theme: 'week', now: at('15:10') });
      await backgroundDone(service);
      expect(await service.latestRender('tiktok', at('15:11'))).toMatchObject({
        status: 'failed',
        error: 'Chrome would not start',
      });

      expect(history.videos.map((v) => v.renderStatus)).toEqual([
        'abandoned',
        'abandoned',
      ]);
      expect(history.videos[1].renderError).toBe('Chrome would not start');
    });

    it("says why it can't start, and that another render is running", async () => {
      const { service, history, redis, generate } = setup();

      history.missing = true;
      await expect(
        service.startTikTok({ now: at('15:00') }),
      ).resolves.toMatchObject({
        outcome: 'failed',
        error: expect.stringContaining('social_media_videos is missing'),
      });

      history.missing = false;
      redis.set('social-videos:lock', { at: 'earlier' });
      await expect(service.startTikTok({ now: at('15:00') })).resolves.toEqual({
        outcome: 'in-progress',
      });
      expect(history.videos).toEqual([]);
      expect(generate).not.toHaveBeenCalled();
    });
  });
});
