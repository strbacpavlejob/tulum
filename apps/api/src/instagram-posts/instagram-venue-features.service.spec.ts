import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import sharp from 'sharp';
import * as downloads from '../common/download-picture';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
  LedgerEntry,
  LedgerPublication,
} from './instagram-content-ledger.service';
import {
  InstagramGraphService,
  PublishResult,
} from './instagram-graph.service';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { PublishingQuota } from './instagram-publishing-budget';
import * as slides from './instagram-slides';
import { FeatureVenue } from './instagram-venue-feature-rules';
import { InstagramVenueFeaturesService } from './instagram-venue-features.service';

// Tuesday 19 January 2027, 13:05 in Belgrade: a feature day, after both
// New Year campaigns (Serbian New Year's carousels run until 14 January).
const TUESDAY = new Date('2027-01-19T12:05:00Z');
// Monday 18 January: not a feature day.
const MONDAY = new Date('2027-01-18T12:05:00Z');
// Tuesday 29 December 2026: the New Year campaign posts a carousel.
const CAMPAIGN_TUESDAY = new Date('2026-12-29T12:05:00Z');
const RECORD_KEY = 'instagram-venue-features:published:2027-01-19';
const ENV_KEYS = [
  'INSTAGRAM_LANGUAGE',
  'INSTAGRAM_VENUE_FEATURES_SCHEDULE',
  'INSTAGRAM_VENUE_FEATURE_MENTIONS',
  'INSTAGRAM_DAILY_LIMIT',
];

function venue(
  overrides: Partial<FeatureVenue> & Pick<FeatureVenue, 'id'>,
): FeatureVenue {
  return {
    name: `Venue ${overrides.id}`,
    address: 'Žorža Klemensoa 29g',
    venueType: 'bar',
    group: 'bars',
    pictureUrl: `https://img.tulum-app.com/venues/${overrides.id}.webp`,
    instagramHandle: overrides.id,
    followers: 0,
    ...overrides,
  };
}

const PUBLISHED: PublishResult = {
  status: 'published',
  mediaId: 'media-1',
  permalink: 'https://www.instagram.com/p/abc/',
};

async function picture(size: number): Promise<Buffer> {
  return sharp({
    create: { width: size, height: size, channels: 3, background: '#6747f7' },
  })
    .png()
    .toBuffer();
}

interface Setup {
  venues?: FeatureVenue[];
  featured?: string[];
  ledgerMissing?: boolean;
  ledgerTakes?: boolean;
  result?: PublishResult;
  quota?: PublishingQuota | null;
  pictures?: Record<string, 'missing' | number>;
}

async function setup({
  venues = [
    venue({ id: 'kptm', followers: 900 }),
    venue({ id: 'bife', followers: 100 }),
  ],
  featured = [],
  ledgerMissing = false,
  ledgerTakes = true,
  result = PUBLISHED,
  quota = { used: 0, total: 100 },
  pictures = {},
}: Setup = {}) {
  const store = new Map<string, unknown>();
  const redis = {
    store,
    get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    set: jest.fn((key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    }),
    del: jest.fn((key: string) => {
      store.delete(key);
      return Promise.resolve();
    }),
    setIfAbsent: jest.fn((key: string, value: unknown) => {
      if (store.has(key)) return Promise.resolve<boolean | null>(false);
      store.set(key, value);
      return Promise.resolve<boolean | null>(true);
    }),
  };
  const data = {
    fetchFeatureVenues: jest.fn(() => Promise.resolve(venues)),
  };
  const graph = {
    isConfigured: jest.fn(() => true),
    renewTokenIfDue: jest.fn(() => Promise.resolve('never-expires')),
    publishingQuota: jest.fn(() => Promise.resolve(quota)),
    publishImage: jest.fn(
      (imageUrl: string, caption: string, altText: string) => {
        void imageUrl;
        void caption;
        void altText;
        return Promise.resolve(result);
      },
    ),
  };
  const uploads: string[] = [];
  const r2 = {
    isConfigured: jest.fn(() => true),
    uploadBuffer: jest.fn((key: string) => {
      uploads.push(key);
      return Promise.resolve(`https://img.tulum-app.com/${key}`);
    }),
    deleteFolder: jest.fn(() => Promise.resolve(0)),
  };
  const ledger = {
    activeDedupeKeys: jest.fn((contentType: string) => {
      void contentType;
      return ledgerMissing
        ? Promise.reject(new ContentLedgerMissingError())
        : Promise.resolve(new Set(featured));
    }),
    begin: jest.fn((publication: LedgerPublication) =>
      Promise.resolve<LedgerEntry | null>(
        ledgerTakes
          ? { id: 'row-1', lifecycle: publication.content.lifecycle }
          : null,
      ),
    ),
    settle: jest.fn((entry: LedgerEntry | null, outcome: PublishResult) => {
      void entry;
      void outcome;
      return Promise.resolve();
    }),
  };
  const pictureFor: Record<string, Buffer> = {};
  for (const item of venues) {
    const wanted = pictures[item.id] ?? 320;
    if (wanted !== 'missing')
      pictureFor[item.pictureUrl] = await picture(wanted);
  }
  jest
    .spyOn(downloads, 'downloadPicture')
    .mockImplementation((url: string) =>
      Promise.resolve(
        pictureFor[url]
          ? { picture: pictureFor[url] }
          : { error: 'HTTP 404', gone: true },
      ),
    );
  const render = jest
    .spyOn(slides, 'renderVenueFeature')
    .mockResolvedValue(Buffer.from('jpeg'));

  const service = new InstagramVenueFeaturesService(
    data as unknown as InstagramPostsDataService,
    graph as unknown as InstagramGraphService,
    r2 as unknown as R2Service,
    redis as unknown as RedisService,
    ledger as unknown as InstagramContentLedgerService,
  );
  return { service, data, graph, r2, redis, ledger, uploads, render };
}

describe('InstagramVenueFeaturesService', () => {
  beforeEach(() => {
    process.env.INSTAGRAM_LANGUAGE = 'EN';
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  it('features the most followed venue never featured, as an evergreen post, once a day', async () => {
    const { service, graph, ledger, redis, render } = await setup();

    const run = await service.publishScheduled(TUESDAY);

    expect(run).toMatchObject({
      outcome: 'published',
      venue: { id: 'kptm' },
      mediaId: 'media-1',
    });
    expect(ledger.begin).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          contentType: 'venue_feature',
          mediaFormat: 'image',
          lifecycle: 'evergreen',
          expiresAt: null,
          contentDate: '2027-01-19',
        }),
        dedupeKey: 'venue:ig:kptm',
        venue: expect.objectContaining({ id: 'kptm', followers: 900 }),
      }),
    );
    expect(ledger.begin.mock.invocationCallOrder[0]).toBeLessThan(
      graph.publishImage.mock.invocationCallOrder[0],
    );
    const [, caption, altText] = graph.publishImage.mock.calls[0];
    expect(caption.split('\n')[0]).toBe('Meet Venue kptm');
    expect(caption).not.toContain('@kptm');
    expect(altText).toContain('Venue kptm, Žorža Klemensoa 29g');
    expect(render.mock.calls[0][0]).toMatchObject({
      venue: { name: 'Venue kptm', venueType: 'bar' },
      kicker: 'A place to know',
    });
    expect(ledger.settle).toHaveBeenCalledWith(
      { id: 'row-1', lifecycle: 'evergreen' },
      PUBLISHED,
    );
    expect(redis.store.get(RECORD_KEY)).toMatchObject({
      status: 'published',
      venueId: 'kptm',
    });

    await expect(service.publishScheduled(TUESDAY)).resolves.toMatchObject({
      outcome: 'already-published',
    });
    expect(graph.publishImage).toHaveBeenCalledTimes(1);
  });

  it('never features a venue twice', async () => {
    const { service } = await setup({ featured: ['venue:ig:kptm'] });

    await expect(service.publishScheduled(TUESDAY)).resolves.toMatchObject({
      venue: { id: 'bife' },
    });
  });

  it('posts nothing on other days, on the campaign’s carousel days, or when switched off', async () => {
    const { service, graph } = await setup();

    await expect(service.publishScheduled(MONDAY)).resolves.toMatchObject({
      outcome: 'nothing-scheduled',
    });
    await expect(
      service.publishScheduled(CAMPAIGN_TUESDAY),
    ).resolves.toMatchObject({ outcome: 'campaign-day' });
    process.env.INSTAGRAM_VENUE_FEATURES_SCHEDULE = 'off';
    await expect(service.publishScheduled(TUESDAY)).resolves.toMatchObject({
      outcome: 'nothing-scheduled',
    });
    expect(graph.publishImage).not.toHaveBeenCalled();
  });

  it('posts nothing without the ledger, which keeps a venue to one feature', async () => {
    const missing = await setup({ ledgerMissing: true });
    await expect(
      missing.service.publishScheduled(TUESDAY),
    ).resolves.toMatchObject({
      outcome: 'not-configured',
      error: expect.stringContaining('social_media_posts is missing'),
    });
    expect(missing.graph.publishImage).not.toHaveBeenCalled();

    const refused = await setup({ ledgerTakes: false });
    await expect(
      refused.service.publishScheduled(TUESDAY),
    ).resolves.toMatchObject({
      outcome: 'failed',
      error: expect.stringContaining('a venue is featured once'),
    });
    expect(refused.graph.publishImage).not.toHaveBeenCalled();
    // The day's claim is let go, for the next hourly run.
    expect(refused.redis.store.has(RECORD_KEY)).toBe(false);
  });

  it("passes over venues whose picture won't download or is too small", async () => {
    const { service } = await setup({
      venues: [
        venue({ id: 'gone', followers: 3 }),
        venue({ id: 'tiny', followers: 2 }),
        venue({ id: 'fine', followers: 1 }),
      ],
      pictures: { gone: 'missing', tiny: 96 },
    });

    const run = await service.publishScheduled(TUESDAY);

    expect(run.venue?.id).toBe('fine');
    expect(run.skipped).toEqual([
      { venueId: 'gone', name: 'Venue gone', why: 'HTTP 404' },
      { venueId: 'tiny', name: 'Venue tiny', why: 'its picture is 96×96' },
    ]);
  });

  it('gives way to every other post in the daily budget', async () => {
    process.env.INSTAGRAM_DAILY_LIMIT = '10';
    const { service, graph } = await setup({ quota: { used: 6, total: 100 } });

    await expect(service.publishScheduled(TUESDAY)).resolves.toMatchObject({
      outcome: 'over-budget',
    });
    expect(graph.publishImage).not.toHaveBeenCalled();
  });

  it('lets the next run try after a failure, and keeps a post that may be up', async () => {
    const failed = await setup({
      result: { status: 'failed', error: 'ERROR' },
    });
    await expect(
      failed.service.publishScheduled(TUESDAY),
    ).resolves.toMatchObject({
      outcome: 'failed',
    });
    expect(failed.redis.store.has(RECORD_KEY)).toBe(false);

    const unclear = await setup({
      result: { status: 'unknown', error: 'ECONNABORTED' },
    });
    await unclear.service.publishScheduled(TUESDAY);
    await expect(
      unclear.service.publishScheduled(TUESDAY),
    ).resolves.toMatchObject({
      outcome: 'already-published',
    });
    expect(unclear.graph.publishImage).toHaveBeenCalledTimes(1);
  });

  it('mentions the venue only while INSTAGRAM_VENUE_FEATURE_MENTIONS is on', async () => {
    process.env.INSTAGRAM_VENUE_FEATURE_MENTIONS = 'on';
    const { service, graph } = await setup();

    await service.publishScheduled(TUESDAY);

    expect(graph.publishImage.mock.calls[0][1]).toContain('Venue kptm (@kptm)');
  });

  it('draws a dry run to look at, recording and posting nothing', async () => {
    const { service, graph, ledger, redis, uploads } = await setup();

    await expect(
      service.publish({ dryRun: true, now: TUESDAY }),
    ).resolves.toMatchObject({
      outcome: 'previewed',
      imageUrl: expect.stringContaining('instagram-venue-features/preview/'),
      venue: { id: 'kptm' },
    });
    expect(uploads).toHaveLength(1);
    expect(ledger.begin).not.toHaveBeenCalled();
    expect(redis.setIfAbsent).not.toHaveBeenCalled();
    expect(graph.publishImage).not.toHaveBeenCalled();
  });

  it('plans without drawing or posting', async () => {
    const { service, graph, render } = await setup({
      featured: ['venue:ig:bife'],
    });

    await expect(service.plan(TUESDAY)).resolves.toMatchObject({
      date: '2027-01-19',
      schedule: [0, 2, 4],
      campaignDay: false,
      configured: { instagram: true, r2: true, ledger: true },
      featured: 1,
      venuesLeft: 1,
      next: [expect.objectContaining({ id: 'kptm' })],
    });
    expect(render).not.toHaveBeenCalled();
    expect(graph.publishImage).not.toHaveBeenCalled();
  });
});
