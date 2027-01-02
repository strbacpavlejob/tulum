import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { InstagramGraphService } from './instagram-graph.service';
import { newYearCampaign } from './instagram-new-year-rules';
import {
  InstagramNewYearService,
  NewYearShowing,
} from './instagram-new-year.service';
import { GROUP_VENUE_TYPES, PostEvent } from './instagram-post-rules';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { PublishingQuota } from './instagram-publishing-budget';
import {
  Publication,
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';

// Saturday 12 December, 12:00 in Belgrade.
const NOW = new Date('2026-12-12T11:00:00Z');
const CAMPAIGN = newYearCampaign(NOW);
const LEDGER_KEY = 'instagram-new-year:2026:showings';
const BUCKET = 'https://img.tulum-app.com/';
const SOME_QUOTA: PublishingQuota | null = { used: 7, total: 100 };

function event(id: string, overrides: Partial<PostEvent> = {}): PostEvent {
  return {
    id,
    title: `Event ${id}`,
    startsAt: '2026-12-31T21:00:00Z',
    pictureUrl: `${BUCKET}event-images/${id}.webp`,
    venueId: `venue-${id}`,
    venueName: `Venue ${id}`,
    venueType: GROUP_VENUE_TYPES.bars[0],
    group: 'bars',
    instagramHandle: null,
    guestCount: 0,
    ...overrides,
  };
}

function showing(
  eventId: string,
  format: 'feed' | 'story',
  runKey: string,
  at = '2026-12-05T19:00:00Z',
): NewYearShowing {
  return {
    eventId,
    title: `Event ${eventId}`,
    format,
    at,
    runKey,
    status: 'published',
  };
}

function row(eventId: string, runKey: string): Publication {
  return {
    eventId,
    title: `Event ${eventId}`,
    venueId: `venue-${eventId}`,
    format: 'story',
    channel: 'story',
    status: 'published',
    runKey,
    createdAt: '2026-12-01T09:00:00Z',
  };
}

function setup({
  ledger = [] as NewYearShowing[],
  rows = [] as Publication[],
  historyMissing = false,
  events = [] as PostEvent[],
  quota = SOME_QUOTA,
} = {}) {
  const store = new Map<string, unknown>([[LEDGER_KEY, { showings: ledger }]]);
  const redis = {
    store,
    get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    set: jest.fn((key: string, value: unknown, ttl: number) => {
      void ttl;
      store.set(key, value);
      return Promise.resolve();
    }),
  };
  const history = {
    promotedEvents: jest.fn<
      (from: Date, until: Date) => Promise<Publication[]>
    >(() =>
      historyMissing
        ? Promise.reject(new PublicationHistoryMissingError())
        : Promise.resolve(rows),
    ),
  };
  const data = { fetchEvents: jest.fn(() => Promise.resolve(events)) };
  const r2 = {
    extractKeyFromUrl: jest.fn((url: string) =>
      url.startsWith(BUCKET) ? url.slice(BUCKET.length) : null,
    ),
  };
  const graph = {
    isConfigured: jest.fn(() => true),
    publishingQuota: jest.fn(() => Promise.resolve(quota)),
  };
  const service = new InstagramNewYearService(
    redis as unknown as RedisService,
    history as unknown as PublicationHistoryService,
    data as unknown as InstagramPostsDataService,
    r2 as unknown as R2Service,
    graph as unknown as InstagramGraphService,
  );
  return { service, redis, history, data };
}

describe('InstagramNewYearService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.INSTAGRAM_NEW_YEAR_POSTS;
  });

  it("merges its own showings with the shared history's first showings, once each", async () => {
    const { service, history } = setup({
      ledger: [
        showing('a', 'feed', 'feed:new-year:2026-12-05T20:00:x1'),
        showing('a', 'story', 'story:new-year:2026-12-08T19:00:x2'),
      ],
      rows: [
        // The campaign's first showing of a, in both.
        { ...row('a', 'feed:new-year:2026-12-05T20:00:x1'), format: 'feed' },
        // A daily story's, before the campaign kept the night to itself.
        row('b', 'story:2026-12-01T10:00:x0'),
      ],
    });

    const promotions = await service.promotions(CAMPAIGN);

    expect(history.promotedEvents).toHaveBeenCalledWith(
      new Date('2026-12-30T23:00:00Z'),
      new Date('2027-01-01T23:00:00Z'),
    );
    expect(promotions).toEqual([
      {
        eventId: 'a',
        title: 'Event a',
        format: 'feed',
        at: '2026-12-05T19:00:00Z',
      },
      {
        eventId: 'a',
        title: 'Event a',
        format: 'story',
        at: '2026-12-05T19:00:00Z',
      },
      {
        eventId: 'b',
        title: 'Event b',
        format: 'story',
        at: '2026-12-01T09:00:00Z',
      },
    ]);
  });

  it('works from its own showings while the history table is missing', async () => {
    const { service } = setup({
      ledger: [showing('a', 'feed', 'feed:new-year:x:1')],
      historyMissing: true,
    });

    await expect(service.promotions(CAMPAIGN)).resolves.toHaveLength(1);
  });

  it('adds showings to its record, kept until a month after the campaign', async () => {
    // The record's lifetime counts from the clock; this spec's is NOW.
    jest.spyOn(Date, 'now').mockReturnValue(NOW.getTime());
    const { service, redis } = setup({
      ledger: [showing('a', 'feed', 'feed:new-year:x:1')],
    });

    await service.record(CAMPAIGN, [
      showing('b', 'story', 'story:new-year:y:2'),
    ]);
    await service.record(CAMPAIGN, []);

    expect(redis.set).toHaveBeenCalledTimes(1);
    expect(
      (redis.store.get(LEDGER_KEY) as { showings: NewYearShowing[] }).showings,
    ).toHaveLength(2);
    const ttl = redis.set.mock.calls[0][2];
    expect(ttl).toBeGreaterThan(30 * 24 * 60 * 60);
  });

  it('gives the schedule, the next slots, the coverage and the API use', async () => {
    const events = ['a', 'b', 'c', 'd'].map((id) => event(id));
    const { service } = setup({
      events: [
        ...events,
        event('linked', { pictureUrl: 'https://eventzeka.com/x.jpg' }),
      ],
      ledger: [
        showing('a', 'feed', 'feed:new-year:x:1'),
        showing('a', 'story', 'story:new-year:x:2', '2026-12-09T18:00:00Z'),
        showing('b', 'story', 'story:new-year:x:3'),
      ],
    });

    const overview = await service.overview(NOW);

    expect(overview).toMatchObject({
      eve: '2026-12-31',
      cooldowns: { feed: 7, story: 3, lastMinuteFrom: '2026-12-28' },
      coverage: {
        available: 4,
        promoted: 2,
        remaining: 2,
        percent: 50,
        repeats: 1,
        byFormat: {
          feed: { events: 1, showings: 1 },
          story: { events: 2, showings: 2 },
        },
      },
      usage: {
        peak: { date: '2026-12-31', total: 8 },
        quota: { used: 7, total: 100 },
      },
    });
    expect(overview.schedule.posts[0]).toBe('2026-12-03T20:00 ×5');
    expect(overview.schedule.stories).toHaveLength(42);
    expect(overview.upcoming[0]).toEqual({
      slot: '2026-12-12T19:00',
      format: 'story',
      events: 3,
    });
    expect(overview.upcoming[1]).toEqual({
      slot: '2026-12-12T20:00',
      format: 'post',
      events: 5,
    });
    expect(overview.upcoming).toHaveLength(10);
  });

  it('logs one line per happening, its fields as JSON', () => {
    const { service } = setup();
    const warn = jest
      .spyOn(
        (service as unknown as { logger: { warn: (line: string) => void } })
          .logger,
        'warn',
      )
      .mockImplementation(() => undefined);

    service.log('warn', 'publishing-limit', { format: 'post', used: 50 });

    expect(warn).toHaveBeenCalledWith(
      'instagram-new-year.publishing-limit {"format":"post","used":50}',
    );
  });
});
