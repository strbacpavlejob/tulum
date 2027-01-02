import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import * as downloads from '../common/download-picture';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import {
  InstagramContentLedgerService,
  LedgerEntry,
  LedgerPublication,
} from './instagram-content-ledger.service';
import {
  InstagramGraphService,
  PublishResult,
  StoryImage,
  TokenRenewal,
} from './instagram-graph.service';
import {
  EventGroup,
  GROUP_VENUE_TYPES,
  PostEvent,
} from './instagram-post-rules';
import {
  InstagramNewYearService,
  NewYearShowing,
} from './instagram-new-year.service';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { PublishingQuota } from './instagram-publishing-budget';
import {
  InstagramStoriesService,
  StorySlotRecord,
} from './instagram-stories.service';
import * as slides from './instagram-slides';
import {
  Publication,
  ClaimChannel,
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';
import { WeekPromotion } from './instagram-promotion-rules';

// Friday 27 November: 10:00 in Belgrade is 09:00 UTC.
const AT_10 = new Date('2026-11-27T09:00:00Z');
const minutes = (n: number) => new Date(AT_10.getTime() + n * 60_000);
const SLOT_KEY = 'instagram-stories:slot:2026-11-27T10:00';
const BUCKET = 'https://img.tulum-app.com/';
const ENV_KEYS = [
  'INSTAGRAM_LANGUAGE',
  'INSTAGRAM_STORIES_SCHEDULE',
  'INSTAGRAM_STORIES_EVENTS',
  'INSTAGRAM_STORIES_WINDOW_HOURS',
  'INSTAGRAM_NEW_YEAR_POSTS',
  'INSTAGRAM_NEW_YEAR_STORIES',
  'INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS',
  'INSTAGRAM_STORY_MENTIONS',
  'INSTAGRAM_PUBLISH_DELAY_MINUTES',
  'INSTAGRAM_DAILY_LIMIT',
  'INSTAGRAM_VENUE_TAGS',
  'INSTAGRAM_VENUE_WEEKLY_LIMIT',
];

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'bars';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2026-11-27T19:00:00Z',
    pictureUrl: `${BUCKET}event-images/${overrides.id}.webp`,
    venueId: `venue-${overrides.id}`,
    venueName: `Venue ${overrides.id}`,
    venueType: GROUP_VENUE_TYPES[group][0],
    group,
    instagramHandle: null,
    guestCount: 0,
    ...overrides,
  };
}

const EVENTS: PostEvent[] = [
  event({ id: 'bar', instagramHandle: 'kptm.bar' }),
  event({ id: 'club', group: 'clubs', startsAt: '2026-11-27T22:00:00Z' }),
  event({ id: 'gig', group: 'culture', startsAt: '2026-11-28T19:00:00Z' }),
  event({ id: 'dinner', group: 'food', startsAt: '2026-11-28T18:00:00Z' }),
];

const PUBLISHED = (n: number): PublishResult => ({
  status: 'published',
  mediaId: `media-${n}`,
  permalink: `https://www.instagram.com/stories/tulum_app/${n}/`,
});

interface Setup {
  events?: PostEvent[];
  promoted?: Publication[];
  recent?: Publication[];
  /** The week's promotions, for the venue limit. */
  weekPromotions?: WeekPromotion[];
  publishResults?: PublishResult[];
  missingPictures?: string[];
  /** Events another run claims first. */
  takenByOthers?: string[];
  historyMissing?: boolean;
  redisDown?: boolean;
  instagramConfigured?: boolean;
  random?: number;
  /** The account's API posts of the last 24 hours, and its limit. */
  quota?: PublishingQuota | null;
  /** The New Year campaign's showings so far. */
  shownBefore?: NewYearShowing[];
  /** The content ledger can't take a row (its migration isn't applied). */
  ledgerDown?: boolean;
}

function setup({
  events = EVENTS,
  promoted = [],
  recent = [],
  weekPromotions = [],
  publishResults = [],
  missingPictures = [],
  takenByOthers = [],
  historyMissing = false,
  redisDown = false,
  instagramConfigured = true,
  random = 0.99,
  quota = { used: 0, total: 50 },
  shownBefore = [],
  ledgerDown = false,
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
      if (redisDown) return Promise.resolve(null);
      if (store.has(key)) return Promise.resolve(false);
      store.set(key, value);
      return Promise.resolve(true);
    }),
  };

  // Like the query: the events that start from `from` until `until`.
  const data = {
    fetchEvents: jest.fn<(from: Date, until: Date) => Promise<PostEvent[]>>(
      (from, until) =>
        Promise.resolve(
          events.filter((e) => {
            const start = Date.parse(e.startsAt);
            return start >= from.getTime() && start < until.getTime();
          }),
        ),
    ),
  };

  // The table: an event's claim, by event id.
  const rows = new Map<
    string,
    { channel: ClaimChannel; status: string; runKey: string }
  >();
  for (const id of takenByOthers) {
    rows.set(id, { channel: 'story', status: 'publishing', runKey: 'other' });
  }
  const missing = () => Promise.reject(new PublicationHistoryMissingError());
  const history = {
    rows,
    promotedEvents: jest.fn(() =>
      historyMissing ? missing() : Promise.resolve(promoted),
    ),
    storiesSince: jest.fn(() =>
      historyMissing ? missing() : Promise.resolve(recent),
    ),
    weekPromotions: jest.fn((now: Date) => {
      void now;
      return historyMissing ? missing() : Promise.resolve(weekPromotions);
    }),
    hasRun: jest.fn((prefix: string) =>
      Promise.resolve(
        [...rows.values()].some((row) => row.runKey.startsWith(prefix)),
      ),
    ),
    claim: jest.fn(
      (ids: readonly string[], channel: ClaimChannel, runKey: string) => {
        const claimed = new Set<string>();
        for (const id of ids) {
          if (rows.has(id)) continue;
          rows.set(id, { channel, status: 'publishing', runKey });
          claimed.add(id);
        }
        return Promise.resolve(claimed);
      },
    ),
    markPublished: jest.fn<
      (
        ids: readonly string[],
        runKey: string,
        media: { mediaId: string; permalink: string | null },
      ) => Promise<void>
    >((ids, runKey) => {
      for (const id of ids) {
        const row = rows.get(id);
        if (row?.runKey === runKey) row.status = 'published';
      }
      return Promise.resolve();
    }),
    markUnknown: jest.fn<
      (ids: readonly string[], runKey: string, error: string) => Promise<void>
    >((ids, runKey) => {
      for (const id of ids) {
        const row = rows.get(id);
        if (row?.runKey === runKey) row.status = 'unknown';
      }
      return Promise.resolve();
    }),
    release: jest.fn((ids: readonly string[], runKey: string) => {
      for (const id of ids) {
        if (rows.get(id)?.runKey === runKey) rows.delete(id);
      }
      return Promise.resolve();
    }),
  };

  const results = [...publishResults];
  let published = 0;
  const graph = {
    isConfigured: jest.fn(() => instagramConfigured),
    renewTokenIfDue: jest.fn<(now?: Date) => Promise<TokenRenewal>>(() =>
      Promise.resolve('never-expires'),
    ),
    publishStory: jest.fn<(story: StoryImage) => Promise<PublishResult>>(() =>
      Promise.resolve(results.shift() ?? PUBLISHED(++published)),
    ),
    publishingQuota: jest.fn(() => Promise.resolve(quota)),
  };

  const uploads: string[] = [];
  const r2 = {
    isConfigured: jest.fn(() => true),
    extractKeyFromUrl: jest.fn((url: string) =>
      url.startsWith(BUCKET) ? url.slice(BUCKET.length) : null,
    ),
    uploadBuffer: jest.fn((key: string) => {
      uploads.push(key);
      return Promise.resolve(`${BUCKET}${key}`);
    }),
    deleteFolder: jest.fn<(prefix: string) => Promise<number>>(() =>
      Promise.resolve(0),
    ),
  };

  const render = jest
    .spyOn(slides, 'renderStory')
    .mockResolvedValue(Buffer.from('jpeg'));
  jest
    .spyOn(downloads, 'downloadPicture')
    .mockImplementation((url: string) =>
      Promise.resolve(
        missingPictures.some((id) => url.includes(`/${id}.webp`))
          ? { error: 'HTTP 404', gone: true }
          : { picture: Buffer.from('picture') },
      ),
    );

  // The campaign's record of its showings, kept in memory.
  const ledger: NewYearShowing[] = [...shownBefore];
  const newYear = {
    ledger,
    promotions: jest.fn(() =>
      Promise.resolve(
        ledger.map(({ eventId, title, format, at }) => ({
          eventId,
          title,
          format,
          at,
        })),
      ),
    ),
    record: jest.fn((campaign: unknown, showings: NewYearShowing[]) => {
      void campaign;
      ledger.push(...showings);
      return Promise.resolve();
    }),
    log: jest.fn(),
  };

  // The ledger of what the API published: a row per story, and its answer.
  let rowsBegun = 0;
  const contentLedger = {
    begin: jest.fn((publication: LedgerPublication) =>
      Promise.resolve<LedgerEntry | null>(
        ledgerDown
          ? null
          : {
              id: `ledger-${++rowsBegun}`,
              lifecycle: publication.content.lifecycle,
            },
      ),
    ),
    settle: jest.fn<
      (entry: LedgerEntry | null, result: PublishResult) => Promise<void>
    >(() => Promise.resolve()),
  };

  const service = new InstagramStoriesService(
    data as unknown as InstagramPostsDataService,
    history as unknown as PublicationHistoryService,
    graph as unknown as InstagramGraphService,
    r2 as unknown as R2Service,
    redis as unknown as RedisService,
    newYear as unknown as InstagramNewYearService,
    contentLedger as unknown as InstagramContentLedgerService,
  );
  // 0.99 asks for 3 stories; the picks themselves are covered by the rules' specs.
  Object.assign(service, { random: () => random });
  return {
    service,
    contentLedger,
    data,
    history,
    graph,
    r2,
    redis,
    uploads,
    render,
    newYear,
  };
}

describe('InstagramStoriesService', () => {
  // Most tests read the English copy; the language's own tests unset it.
  // They run three slots a day of 2 or 3 stories, each at its exact time:
  // the defaults (one slot at 17:00 of 1 or 2, a few minutes late) are the
  // rules' specs', and the delay has its own test below.
  beforeEach(() => {
    process.env.INSTAGRAM_LANGUAGE = 'EN';
    process.env.INSTAGRAM_STORIES_SCHEDULE = '10:00,15:00,18:00';
    process.env.INSTAGRAM_STORIES_EVENTS = '2-3';
    process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES = '0';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  it('labels the stories in INSTAGRAM_LANGUAGE, Serbian unless it says otherwise', async () => {
    delete process.env.INSTAGRAM_LANGUAGE;
    const serbian = setup();
    const run = await serbian.service.publishDueStories(AT_10);

    expect(run?.stories.length).toBeGreaterThan(0);
    for (const story of run!.stories) {
      expect(['Večeras', 'Danas', 'Sutra']).toContain(story.day);
    }
    expect(serbian.render.mock.calls.every((call) => call[2] === 'sr')).toBe(
      true,
    );

    process.env.INSTAGRAM_LANGUAGE = 'ru';
    jest.restoreAllMocks();
    const russian = setup();
    await russian.service.publishDueStories(AT_10);
    expect(russian.render.mock.calls.every((call) => call[2] === 'ru')).toBe(
      true,
    );
  });

  it("publishes the slot's stories at 10:00, and marks each event once Instagram confirms it", async () => {
    const { service, graph, history, redis, data } = setup();

    const run = await service.publishDueStories(AT_10);

    expect(run).toMatchObject({
      slot: '2026-11-27T10:00',
      outcome: 'published',
      eligible: 4,
      attempts: 1,
    });
    expect(run?.stories).toHaveLength(3);
    expect(run?.stories.every((s) => s.status === 'published')).toBe(true);
    // Three groups, in date order.
    expect(new Set(run?.stories.map((s) => s.group)).size).toBe(3);
    const starts = run!.stories.map((s) => Date.parse(s.startsAt));
    expect(starts).toEqual([...starts].sort((a, b) => a - b));

    // Events starting from an hour after the run until 48 hours after it.
    expect(data.fetchEvents).toHaveBeenCalledWith(
      new Date('2026-11-27T10:00:00Z'),
      new Date('2026-11-29T09:00:00Z'),
    );
    const [ids, format, runKey] = history.claim.mock.calls[0];
    expect(format).toBe('story');
    expect(runKey).toMatch(/^story:2026-11-27T10:00:[a-z0-9]+$/);
    expect(ids).toHaveLength(3);
    expect(history.markPublished).toHaveBeenCalledTimes(3);
    expect(history.markPublished.mock.calls[0][2]).toEqual({
      mediaId: 'media-1',
      permalink: 'https://www.instagram.com/stories/tulum_app/1/',
    });
    expect([...history.rows.values()].map((row) => row.status)).toEqual([
      'published',
      'published',
      'published',
    ]);
    expect(graph.publishStory).toHaveBeenCalledTimes(3);
    expect(redis.store.get(SLOT_KEY)).toMatchObject({
      status: 'done',
      outcome: 'published',
      attempts: 1,
    });
    // The lock is let go.
    expect(redis.store.has('instagram-stories:lock')).toBe(false);
  });

  it('mentions no venue, and stores each story where Instagram can fetch it, then deletes it', async () => {
    const { service, graph, uploads, r2 } = setup({
      events: [EVENTS[0]],
    });

    await service.publishDueStories(AT_10);

    expect(graph.publishStory).toHaveBeenCalledWith({
      imageUrl: `${BUCKET}${uploads[0]}`,
      mentions: [],
    });
    expect(uploads[0]).toMatch(
      /^instagram-stories\/2026-11-27T1000-[a-z0-9]+\/01\.jpg$/,
    );
    expect(r2.deleteFolder).toHaveBeenCalledWith(
      uploads[0].replace('01.jpg', ''),
    );
  });

  it('mentions a venue INSTAGRAM_STORY_MENTIONS lists, or every venue with "all", while INSTAGRAM_VENUE_TAGS is on', async () => {
    process.env.INSTAGRAM_STORY_MENTIONS = 'all';
    const off = setup({ events: [EVENTS[0]] });
    await off.service.publishDueStories(AT_10);
    expect(off.graph.publishStory).toHaveBeenCalledWith(
      expect.objectContaining({ mentions: [] }),
    );

    process.env.INSTAGRAM_VENUE_TAGS = 'on';
    process.env.INSTAGRAM_STORY_MENTIONS = '@KPTM.bar, other.bar';
    jest.restoreAllMocks();
    const listed = setup({ events: [EVENTS[0]] });
    await listed.service.publishDueStories(AT_10);
    expect(listed.graph.publishStory).toHaveBeenCalledWith(
      expect.objectContaining({ mentions: ['kptm.bar'] }),
    );

    process.env.INSTAGRAM_STORY_MENTIONS = 'other.bar';
    jest.restoreAllMocks();
    const unlisted = setup({ events: [EVENTS[0]] });
    await unlisted.service.publishDueStories(AT_10);
    expect(unlisted.graph.publishStory).toHaveBeenCalledWith(
      expect.objectContaining({ mentions: [] }),
    );

    process.env.INSTAGRAM_STORY_MENTIONS = 'all';
    jest.restoreAllMocks();
    const all = setup({ events: [EVENTS[0]] });
    await all.service.publishDueStories(AT_10);
    expect(all.graph.publishStory).toHaveBeenCalledWith(
      expect.objectContaining({ mentions: ['kptm.bar'] }),
    );
  });

  it("goes out its delay after the slot's time, and tries again counting from then", async () => {
    // The 10:00 slot of 27 November waits 9 of up to 20 minutes.
    delete process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES;
    const failure: PublishResult = { status: 'failed', error: 'Timeout' };
    const { service, graph } = setup({ publishResults: [failure] });

    await expect(service.publishDueStories(minutes(8))).resolves.toBeNull();
    expect(graph.publishStory).not.toHaveBeenCalled();
    await expect(service.publishDueStories(minutes(9))).resolves.toMatchObject({
      slot: '2026-11-27T10:00',
      outcome: 'failed',
      retryAt: '2026-11-27T09:19:00.000Z',
    });
    expect(graph.publishStory).toHaveBeenCalledTimes(1);
  });

  it('runs a slot once: the later ticks find it done', async () => {
    const { service, graph } = setup();

    await service.publishDueStories(AT_10);
    await expect(service.publishDueStories(minutes(5))).resolves.toMatchObject({
      outcome: 'already-done',
    });
    await expect(service.publishDueStories(minutes(40))).resolves.toMatchObject(
      { outcome: 'already-done' },
    );
    expect(graph.publishStory).toHaveBeenCalledTimes(3);
  });

  it("doesn't run a slot again when its record is lost but the history shows it ran", async () => {
    const { service, graph, redis } = setup();
    await service.publishDueStories(AT_10);
    redis.store.delete(SLOT_KEY);

    await expect(service.publishDueStories(minutes(5))).resolves.toMatchObject({
      outcome: 'already-done',
    });
    expect(graph.publishStory).toHaveBeenCalledTimes(3);
  });

  it('does nothing outside the 45 minutes after a slot', async () => {
    const { service, data } = setup();

    await expect(service.publishDueStories(minutes(-5))).resolves.toBeNull();
    await expect(service.publishDueStories(minutes(45))).resolves.toBeNull();
    expect(data.fetchEvents).not.toHaveBeenCalled();
  });

  it("shows the week's post's and a group post's events, but not a story's twice", async () => {
    const { service } = setup({
      promoted: [
        { ...promotedEvent('bar', 'Event bar'), channel: 'overview' },
        { ...promotedEvent('club', 'Event club'), channel: 'feed' },
        promotedEvent('gig', 'Event gig'),
      ],
    });

    const run = await service.publishDueStories(AT_10);

    expect(run?.eligible).toBe(3);
    expect(run?.stories.map((s) => s.eventId)).not.toContain('gig');
  });

  it("takes tonight's events before tomorrow's", async () => {
    const { service } = setup();

    const run = await service.publishDueStories(AT_10);

    // bar and club are tonight's (club at 23:00), gig and dinner tomorrow's:
    // the stories are in date order, and tonight's come first.
    expect(run?.stories.slice(0, 2).map((s) => s.eventId)).toEqual([
      'bar',
      'club',
    ]);
  });

  it('leaves out venues at their weekly limit, but not for the New Year campaign', async () => {
    const weekPromotions: WeekPromotion[] = [1, 2, 3].map((n) => ({
      venueId: 'venue-bar',
      channel: 'feed',
      runKey: `feed:2026-11-2${n}:bars:x`,
    }));
    const { service, history } = setup({ weekPromotions });

    const run = await service.publishDueStories(AT_10);

    expect(run?.eligible).toBe(3);
    expect(run?.stories.map((s) => s.eventId)).not.toContain('bar');
    expect(history.weekPromotions).toHaveBeenCalledWith(AT_10);
  });

  it('leaves out promoted events and events whose title is a promoted one', async () => {
    const { service, graph } = setup({
      promoted: [
        promotedEvent('bar', 'Event bar'),
        promotedEvent('elsewhere', 'Event club'),
      ],
    });

    const run = await service.publishDueStories(AT_10);

    expect(run?.eligible).toBe(2);
    expect(run?.stories.map((s) => s.eventId).sort()).toEqual([
      'dinner',
      'gig',
    ]);
    expect(graph.publishStory).toHaveBeenCalledTimes(2);
  });

  it('skips the slot when every event is promoted, rather than repeating one', async () => {
    const { service, graph, redis } = setup({
      promoted: EVENTS.map((e) => promotedEvent(e.id, e.title)),
    });

    await expect(service.publishDueStories(AT_10)).resolves.toMatchObject({
      outcome: 'nothing-to-publish',
      eligible: 0,
    });
    expect(graph.publishStory).not.toHaveBeenCalled();
    expect(redis.store.get(SLOT_KEY)).toMatchObject({
      status: 'done',
      outcome: 'nothing-to-publish',
    });
  });

  it('frees an event whose story failed, skips the rest, and tries the slot again at 10:10 and 10:30', async () => {
    const failure: PublishResult = {
      status: 'failed',
      error: 'Container is ERROR',
    };
    const { service, graph, history, redis } = setup({
      publishResults: [failure, failure, failure],
    });

    const first = await service.publishDueStories(AT_10);
    expect(first).toMatchObject({
      outcome: 'failed',
      attempts: 1,
      retryAt: '2026-11-27T09:10:00.000Z',
      error: 'Container is ERROR',
    });
    expect(first?.stories.map((s) => s.status)).toEqual([
      'failed',
      'skipped',
      'skipped',
    ]);
    expect(history.markPublished).not.toHaveBeenCalled();
    expect(history.release).toHaveBeenCalledTimes(3);
    expect(history.rows.size).toBe(0);

    await expect(service.publishDueStories(minutes(5))).resolves.toMatchObject({
      outcome: 'waiting',
      retryAt: '2026-11-27T09:10:00.000Z',
    });
    await expect(service.publishDueStories(minutes(10))).resolves.toMatchObject(
      { outcome: 'failed', attempts: 2, retryAt: '2026-11-27T09:30:00.000Z' },
    );
    await expect(service.publishDueStories(minutes(30))).resolves.toMatchObject(
      { outcome: 'failed', attempts: 3 },
    );
    expect(redis.store.get(SLOT_KEY)).toMatchObject({
      status: 'done',
      outcome: 'failed',
      attempts: 3,
    });
    await expect(service.publishDueStories(minutes(35))).resolves.toMatchObject(
      { outcome: 'already-done' },
    );
    expect(graph.publishStory).toHaveBeenCalledTimes(3);
  });

  it('keeps an event whose story may have gone out, and leaves the slot done', async () => {
    const { service, history, redis } = setup({
      events: [EVENTS[0]],
      publishResults: [{ status: 'unknown', error: 'ECONNABORTED' }],
    });

    await expect(service.publishDueStories(AT_10)).resolves.toMatchObject({
      outcome: 'unknown',
      error: 'ECONNABORTED',
    });
    expect(history.markUnknown).toHaveBeenCalledWith(
      ['bar'],
      expect.stringMatching(/^story:/),
      'ECONNABORTED',
    );
    expect(history.rows.get('bar')?.status).toBe('unknown');
    expect(redis.store.get(SLOT_KEY)).toMatchObject({ status: 'done' });
  });

  it("swaps an event whose picture won't download, or that another run took, for another", async () => {
    const { service } = setup({
      events: [
        ...EVENTS,
        event({ id: 'bar-2', startsAt: '2026-11-28T21:00:00Z' }),
        event({ id: 'club-2', group: 'clubs' }),
      ],
      missingPictures: ['bar'],
      takenByOthers: ['club'],
      random: 0,
    });
    process.env.INSTAGRAM_STORIES_EVENTS = '4';

    const run = await service.publishDueStories(AT_10);

    const ids = run?.stories.map((s) => s.eventId) ?? [];
    expect(ids).toHaveLength(4);
    expect(ids).not.toContain('bar');
    expect(ids).not.toContain('club');
  });

  it("doesn't publish without the history table, and says what to apply", async () => {
    const { service, graph, redis } = setup({ historyMissing: true });

    const run = await service.publishDueStories(AT_10);

    expect(run).toMatchObject({ outcome: 'not-configured' });
    expect(run?.error).toContain('20261126213507_social_media_publications');
    expect(graph.publishStory).not.toHaveBeenCalled();
    // Once per slot, not every five minutes.
    expect(redis.store.get(SLOT_KEY)).toMatchObject({ status: 'done' });
  });

  it("publishes nothing while another run holds the lock, or when Redis doesn't answer", async () => {
    const busy = setup();
    busy.redis.store.set('instagram-stories:lock', { slot: 'manual' });
    await expect(busy.service.publishDueStories(AT_10)).resolves.toMatchObject({
      outcome: 'in-progress',
    });

    const down = setup({ redisDown: true });
    await expect(down.service.publishDueStories(AT_10)).resolves.toMatchObject({
      outcome: 'failed',
    });

    expect(busy.graph.publishStory).not.toHaveBeenCalled();
    expect(down.graph.publishStory).not.toHaveBeenCalled();
  });

  it('records a slot without a token once, and posts nothing', async () => {
    const { service, data, redis } = setup({ instagramConfigured: false });

    await expect(service.publishDueStories(AT_10)).resolves.toMatchObject({
      outcome: 'not-configured',
      error: 'INSTAGRAM_ACCESS_TOKEN is not set',
    });
    await expect(service.publishDueStories(minutes(5))).resolves.toMatchObject({
      outcome: 'already-done',
    });
    expect(data.fetchEvents).not.toHaveBeenCalled();
    expect(redis.store.get(SLOT_KEY)).toMatchObject({
      outcome: 'not-configured',
    });
  });

  it("gives way first near Tulum's daily limit: fewer stories, then none", async () => {
    // Tulum's limit is 10 in 24 hours, under the account's 50.
    const near = setup({ quota: { used: 6, total: 50 } });
    const run = await near.service.publishDueStories(AT_10);
    // Three wanted, two kept for the day's carousel and reel.
    expect(run?.stories).toHaveLength(2);

    const full = setup({ quota: { used: 8, total: 50 } });
    await expect(full.service.publishDueStories(AT_10)).resolves.toMatchObject({
      outcome: 'over-budget',
    });
    expect(full.history.claim).not.toHaveBeenCalled();
    expect(full.graph.publishStory).not.toHaveBeenCalled();
    expect(full.redis.store.get(SLOT_KEY)).toMatchObject({
      status: 'done',
      outcome: 'over-budget',
    });

    process.env.INSTAGRAM_DAILY_LIMIT = '20';
    const raised = setup({ quota: { used: 8, total: 50 } });
    const all = await raised.service.publishDueStories(AT_10);
    expect(all?.stories).toHaveLength(3);
  });

  it('follows the schedule, event count and window in the environment', async () => {
    process.env.INSTAGRAM_STORIES_SCHEDULE = '9:30';
    process.env.INSTAGRAM_STORIES_EVENTS = '1';
    process.env.INSTAGRAM_STORIES_WINDOW_HOURS = '24';
    const { service, data } = setup();

    await expect(service.publishDueStories(AT_10)).resolves.toMatchObject({
      slot: '2026-11-27T09:30',
    });
    const run = await service.publish({ now: AT_10 });
    expect(run.stories).toHaveLength(1);
    expect(data.fetchEvents).toHaveBeenCalledWith(
      new Date('2026-11-27T10:00:00Z'),
      new Date('2026-11-28T09:00:00Z'),
    );
  });

  it('publishes now outside the schedule, under the same rules', async () => {
    const { service, history } = setup();

    const run = await service.publish({ now: minutes(-120) });

    expect(run).toMatchObject({ slot: 'manual', outcome: 'published' });
    expect(history.claim.mock.calls[0][2]).toMatch(/^story:manual:/);
  });

  it('draws a dry run’s stories to look at, without claiming or posting', async () => {
    const { service, graph, history, uploads, r2 } = setup({
      instagramConfigured: false,
    });

    const run = await service.publish({ dryRun: true, now: AT_10 });

    expect(run.outcome).toBe('previewed');
    expect(run.stories.map((s) => s.status)).toEqual([
      'previewed',
      'previewed',
      'previewed',
    ]);
    expect(run.stories[0].imageUrl).toBe(`${BUCKET}${uploads[0]}`);
    expect(
      uploads.every((key) => key.startsWith('instagram-stories/preview/')),
    ).toBe(true);
    expect(r2.deleteFolder).toHaveBeenCalledWith('instagram-stories/preview/');
    expect(history.claim).not.toHaveBeenCalled();
    expect(graph.publishStory).not.toHaveBeenCalled();
  });

  it('plans without drawing, claiming or posting anything', async () => {
    const { service, render, history, redis } = setup({
      recent: [promotedEvent('yesterday', 'Old night')],
    });

    const plan = await service.plan(minutes(5));

    expect(plan).toMatchObject({
      schedule: ['10:00', '15:00', '18:00'],
      windowHours: 48,
      events: { min: 2, max: 3 },
      configured: { instagram: true, r2: true, history: true },
      dueSlot: { slot: '2026-11-27T10:00', record: null },
      nextSlot: '2026-11-27T15:00',
    });
    expect(plan.eligible).toHaveLength(4);
    expect(plan.samplePick).toHaveLength(3);
    expect(plan.recentStories).toEqual([
      expect.objectContaining({ eventId: 'yesterday' }),
    ]);
    expect(render).not.toHaveBeenCalled();
    expect(history.claim).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('plans with the history missing, and says so', async () => {
    const { service } = setup({ historyMissing: true });

    const plan = await service.plan(AT_10);

    expect(plan.configured.history).toBe(false);
    expect(plan.error).toContain('apply migrations/');
  });

  it("names a slot's record fields the plan shows", async () => {
    const { service, redis } = setup();
    const record: StorySlotRecord = {
      status: 'done',
      outcome: 'published',
      at: AT_10.toISOString(),
      attempts: 1,
      stories: [{ eventId: 'bar', mediaId: 'media-1' }],
    };
    redis.store.set(SLOT_KEY, record);

    await expect(service.plan(minutes(5))).resolves.toMatchObject({
      dueSlot: { slot: '2026-11-27T10:00', record },
    });
  });

  describe('the ledger of what the API published', () => {
    it('records each story as ephemeral before it goes out, and settles it', async () => {
      const { service, graph, contentLedger } = setup();

      const run = await service.publishDueStories(AT_10);

      expect(contentLedger.begin).toHaveBeenCalledTimes(3);
      const [first] = contentLedger.begin.mock.calls[0];
      expect(first).toEqual({
        content: {
          contentType: 'story',
          kind: null,
          campaignId: null,
          mediaFormat: 'story',
          // Instagram removes it after 24 hours; Tulum never does.
          lifecycle: 'ephemeral',
          expiresAt: null,
          contentDate: '2026-11-27',
        },
        runKey: expect.stringMatching(/^story:2026-11-27T10:00:[a-z0-9]+$/),
        caption: null,
        events: [expect.objectContaining({ id: run?.stories[0].eventId })],
        startedAt: AT_10,
      });
      expect(contentLedger.begin.mock.invocationCallOrder[0]).toBeLessThan(
        graph.publishStory.mock.invocationCallOrder[0],
      );
      expect(contentLedger.settle.mock.calls).toEqual([
        [{ id: 'ledger-1', lifecycle: 'ephemeral' }, PUBLISHED(1)],
        [{ id: 'ledger-2', lifecycle: 'ephemeral' }, PUBLISHED(2)],
        [{ id: 'ledger-3', lifecycle: 'ephemeral' }, PUBLISHED(3)],
      ]);
    });

    it('settles a story that failed, and records none for the skipped ones', async () => {
      const failure: PublishResult = { status: 'failed', error: 'ERROR' };
      const { service, contentLedger } = setup({ publishResults: [failure] });

      await service.publishDueStories(AT_10);

      expect(contentLedger.begin).toHaveBeenCalledTimes(1);
      expect(contentLedger.settle).toHaveBeenCalledWith(
        { id: 'ledger-1', lifecycle: 'ephemeral' },
        failure,
      );
    });

    it("publishes as before when the ledger can't take the stories", async () => {
      const { service, graph } = setup({ ledgerDown: true });

      await expect(service.publishDueStories(AT_10)).resolves.toMatchObject({
        outcome: 'published',
      });
      expect(graph.publishStory).toHaveBeenCalledTimes(3);
    });

    it('records nothing for a dry run', async () => {
      const { service, contentLedger } = setup();

      await service.publish({ dryRun: true, now: AT_10 });

      expect(contentLedger.begin).not.toHaveBeenCalled();
    });
  });

  describe('the New Year campaign', () => {
    // Thursday 3 December, 19:00 in Belgrade: the campaign's first stories.
    const FIRST = new Date('2026-12-03T18:00:00Z');
    // Saturday 12 December, 19:00.
    const SAT = new Date('2026-12-12T18:00:00Z');
    const FIRST_KEY = 'instagram-stories:new-year-slot:2026-12-03T19:00';
    const GROUPS: EventGroup[] = [
      'clubs',
      'bars',
      'taverns',
      'culture',
      'food',
    ];

    /* count events on New Year's Eve, at as many venues. */
    function newYearEvents(count: number): PostEvent[] {
      return Array.from({ length: count }, (_, i) =>
        event({
          id: `nye-${i}`,
          group: GROUPS[i % GROUPS.length],
          startsAt: `2026-12-31T${String(12 + (i % 11)).padStart(2, '0')}:00:00Z`,
        }),
      );
    }

    function showing(
      eventId: string,
      format: 'feed' | 'story',
      at: string,
    ): NewYearShowing {
      return {
        eventId,
        title: `Event ${eventId}`,
        format,
        at,
        runKey: `${format}:new-year:earlier:abc`,
        status: 'published',
      };
    }

    it("labels the campaign's stories in INSTAGRAM_LANGUAGE, Serbian unless it says otherwise", async () => {
      delete process.env.INSTAGRAM_LANGUAGE;
      const { service, render } = setup({ events: newYearEvents(16) });

      const run = await service.publishDueNewYearStories(FIRST);

      expect(run?.stories.map((s) => s.day)).toEqual([
        'Doček Nove godine',
        'Doček Nove godine',
      ]);
      expect(render.mock.calls.every((call) => call[2] === 'sr')).toBe(true);
    });

    it("publishes the slot's two never-shown stories at 19:00 on 3 December, in the campaign's look", async () => {
      const { service, data, history, graph, redis, render, uploads, newYear } =
        setup({ events: newYearEvents(16) });

      const run = await service.publishDueNewYearStories(FIRST);

      expect(run).toMatchObject({
        slot: 'new-year:2026-12-03T19:00',
        outcome: 'published',
        eligible: 16,
        attempts: 1,
      });
      expect(run?.stories.map((s) => s.day)).toEqual([
        "New Year's Eve",
        "New Year's Eve",
      ]);
      expect(data.fetchEvents).toHaveBeenCalledWith(
        new Date('2026-12-30T23:00:00Z'),
        new Date('2027-01-01T23:00:00Z'),
      );
      const runKey = history.claim.mock.calls[0][2];
      expect(runKey).toMatch(/^story:new-year:2026-12-03T19:00:[a-z0-9]+$/);
      expect(render.mock.calls.every((call) => call[1] === 'new-year')).toBe(
        true,
      );
      expect(uploads[0]).toMatch(
        /^instagram-stories\/new-year-2026-12-03T1900-[a-z0-9]+\/01\.jpg$/,
      );
      expect(newYear.ledger).toEqual([
        expect.objectContaining({
          format: 'story',
          runKey,
          status: 'published',
        }),
        expect.objectContaining({
          format: 'story',
          runKey,
          status: 'published',
        }),
      ]);
      expect(newYear.log).toHaveBeenCalledWith(
        'log',
        'published',
        expect.objectContaining({ format: 'story', events: 2, repeats: 0 }),
      );
      expect(redis.store.get(FIRST_KEY)).toMatchObject({
        status: 'done',
        outcome: 'published',
      });

      await expect(
        service.publishDueNewYearStories(new Date('2026-12-03T18:05:00Z')),
      ).resolves.toMatchObject({ outcome: 'already-done' });
      await expect(
        service.publishDueNewYearStories(new Date('2026-12-03T17:55:00Z')),
      ).resolves.toBeNull();
      expect(graph.publishStory).toHaveBeenCalledTimes(2);
    });

    it("records the campaign's stories as ephemeral, with the campaign", async () => {
      const { service, contentLedger } = setup({ events: newYearEvents(16) });

      await service.publishDueNewYearStories(FIRST);

      expect(contentLedger.begin.mock.calls[0][0]).toMatchObject({
        content: {
          contentType: 'campaign_story',
          kind: 'new-year',
          campaignId: 'new-year-2026',
          lifecycle: 'ephemeral',
          expiresAt: null,
          contentDate: '2026-12-03',
        },
        runKey: expect.stringMatching(/^story:new-year:2026-12-03T19:00:/),
      });
    });

    it('shows three a run from 11 December', async () => {
      const { service } = setup({ events: newYearEvents(16) });

      const run = await service.publishDueNewYearStories(
        new Date('2026-12-11T18:00:00Z'),
      );

      expect(run?.stories).toHaveLength(3);
    });

    it('shows events again three days after their story, never-shown ones first, though the history has them', async () => {
      const { service, newYear } = setup({
        events: newYearEvents(4),
        takenByOthers: ['nye-0', 'nye-1', 'nye-2'],
        shownBefore: [
          showing('nye-0', 'story', '2026-12-08T18:00:00Z'),
          showing('nye-1', 'story', '2026-12-08T18:00:00Z'),
          showing('nye-2', 'story', '2026-12-08T18:00:00Z'),
        ],
      });

      const run = await service.publishDueNewYearStories(SAT);

      expect(run?.stories.map((s) => s.eventId).sort()).toEqual([
        'nye-0',
        'nye-1',
        'nye-3',
      ]);
      expect(newYear.log).toHaveBeenCalledWith(
        'log',
        'published',
        expect.objectContaining({ events: 3, repeats: 2 }),
      );
    });

    it('never shows an event a carousel showed today', async () => {
      const { service, newYear } = setup({
        events: newYearEvents(4),
        shownBefore: ['nye-0', 'nye-1', 'nye-2'].map((id) =>
          showing(id, 'feed', '2026-12-12T07:00:00Z'),
        ),
      });

      const run = await service.publishDueNewYearStories(SAT);

      expect(run?.stories.map((s) => s.eventId)).toEqual(['nye-3']);
      expect(newYear.log).toHaveBeenCalledWith(
        'log',
        'cooldown',
        expect.objectContaining({ format: 'story', shownToday: 3 }),
      );
    });

    it('skips a slot whose events were all shown too recently, without failing', async () => {
      const { service, graph, redis, newYear } = setup({
        events: newYearEvents(2),
        shownBefore: ['nye-0', 'nye-1'].map((id) =>
          showing(id, 'story', '2026-12-11T18:00:00Z'),
        ),
      });

      await expect(
        service.publishDueNewYearStories(SAT),
      ).resolves.toMatchObject({ outcome: 'nothing-to-publish' });
      expect(graph.publishStory).not.toHaveBeenCalled();
      expect(
        redis.store.get('instagram-stories:new-year-slot:2026-12-12T19:00'),
      ).toMatchObject({ status: 'done', outcome: 'nothing-to-publish' });
      expect(newYear.log).toHaveBeenCalledWith(
        'log',
        'slot-skipped',
        expect.objectContaining({ reason: 'nothing-to-publish' }),
      );
    });

    it('shows fewer stories near the daily limit, and none at it', async () => {
      const near = setup({
        events: newYearEvents(16),
        quota: { used: 8, total: 50 },
      });
      const run = await near.service.publishDueNewYearStories(FIRST);
      // Two wanted, one kept for the day's carousel.
      expect(run?.stories).toHaveLength(1);
      expect(near.newYear.log).toHaveBeenCalledWith(
        'warn',
        'publishing-limit',
        expect.objectContaining({ wanted: 2, allowed: 1 }),
      );

      const full = setup({
        events: newYearEvents(16),
        quota: { used: 9, total: 50 },
      });
      await expect(
        full.service.publishDueNewYearStories(FIRST),
      ).resolves.toMatchObject({ outcome: 'over-budget' });
      expect(full.graph.publishStory).not.toHaveBeenCalled();
      expect(full.redis.store.get(FIRST_KEY)).toMatchObject({
        status: 'done',
        outcome: 'over-budget',
      });
    });

    it("leaves New Year's Eve out of the daily stories, and each keeps its own slot", async () => {
      process.env.INSTAGRAM_NEW_YEAR_STORIES = '12-30@10:00';
      const at10 = new Date('2026-12-30T09:00:00Z');
      const { service, history, redis } = setup({
        events: [
          event({ id: 'tonight', startsAt: '2026-12-30T19:00:00Z' }),
          event({
            id: 'late',
            group: 'clubs',
            startsAt: '2026-12-30T21:00:00Z',
          }),
          ...newYearEvents(14),
        ],
      });

      const daily = await service.publishDueStories(at10);
      expect(daily).toMatchObject({
        slot: '2026-12-30T10:00',
        outcome: 'published',
        eligible: 2,
      });
      expect(daily?.stories.map((s) => s.eventId).sort()).toEqual([
        'late',
        'tonight',
      ]);

      const newYear = await service.publishDueNewYearStories(at10);
      expect(newYear).toMatchObject({
        slot: 'new-year:2026-12-30T10:00',
        outcome: 'published',
        eligible: 14,
      });
      expect(newYear?.stories).toHaveLength(3);
      expect(newYear?.stories.every((s) => s.eventId.startsWith('nye-'))).toBe(
        true,
      );
      expect(
        redis.store.get('instagram-stories:slot:2026-12-30T10:00'),
      ).toMatchObject({ status: 'done' });
      expect(
        redis.store.get('instagram-stories:new-year-slot:2026-12-30T10:00'),
      ).toMatchObject({ status: 'done' });
      expect(history.rows.size).toBe(5);
    });

    it('draws campaign stories by hand to look at, writing no history', async () => {
      const { service, graph, history, uploads, newYear, redis } = setup({
        events: newYearEvents(16),
        instagramConfigured: false,
      });

      const run = await service.publishNewYearStories({
        dryRun: true,
        now: FIRST,
      });

      expect(run).toMatchObject({
        slot: 'new-year:manual',
        outcome: 'previewed',
      });
      expect(run.stories).toHaveLength(3);
      expect(
        uploads.every((key) => key.startsWith('instagram-stories/preview/')),
      ).toBe(true);
      expect(history.claim).not.toHaveBeenCalled();
      expect(newYear.record).not.toHaveBeenCalled();
      expect(graph.publishStory).not.toHaveBeenCalled();
      expect(redis.set).not.toHaveBeenCalled();
    });

    it("plans the campaign's stories without drawing, claiming or posting", async () => {
      const { service, render, history, newYear } = setup({
        events: newYearEvents(16),
        shownBefore: [showing('nye-0', 'feed', '2026-12-03T10:00:00Z')],
      });

      const plan = await service.planNewYearStories(
        new Date('2026-12-03T18:05:00Z'),
      );

      expect(plan).toMatchObject({
        configured: { instagram: true, r2: true, history: true },
        dueSlot: { slot: '2026-12-03T19:00', record: null },
        nextSlot: '2026-12-04T19:00',
        events: 2,
        eligible: 16,
        unshown: 15,
        held: { shownToday: 1, coolingDown: 0 },
      });
      expect(plan.samplePick).toHaveLength(2);
      expect(plan.samplePick[0].day).toBe("New Year's Eve");
      expect(render).not.toHaveBeenCalled();
      expect(history.claim).not.toHaveBeenCalled();
      expect(newYear.record).not.toHaveBeenCalled();
    });
  });
});

function promotedEvent(eventId: string, title: string): Publication {
  return {
    eventId,
    title,
    venueId: `venue-${eventId}`,
    format: 'story',
    channel: 'story',
    status: 'published',
    runKey: 'story:2026-11-26T18:00:abc',
    createdAt: '2026-11-26T17:01:00Z',
  };
}
