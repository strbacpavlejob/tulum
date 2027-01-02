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
  CarouselSlide,
  InstagramGraphService,
  PublishResult,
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
import { InstagramPostsService, PostRecord } from './instagram-posts.service';
import { PublishingQuota } from './instagram-publishing-budget';
import * as slides from './instagram-slides';
import { COPY } from './instagram-copy';
import { WeekPromotion } from './instagram-promotion-rules';
import {
  ClaimChannel,
  Publication,
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';

// Monday 30 November, 18:05 in Belgrade: the week's post is due.
const MONDAY = new Date('2026-11-30T17:05:00Z');
const SATURDAY = new Date('2026-12-05T17:05:00Z');
const SUNDAY = new Date('2026-12-06T17:05:00Z');
const BUCKET = 'https://img.tulum-app.com/';
const FREE_QUOTA: PublishingQuota | null = { used: 0, total: 50 };
const RECORD_KEY = 'instagram-posts:published:2026-11-30:week';

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'bars';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2026-12-01T19:00:00Z',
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

const WEEK: PostEvent[] = [
  event({
    id: 'bar',
    startsAt: '2026-12-01T19:00:00Z',
    instagramHandle: 'kptm.bar',
  }),
  event({ id: 'gig', group: 'culture', startsAt: '2026-12-02T19:00:00Z' }),
  event({ id: 'dinner', group: 'food', startsAt: '2026-12-03T19:00:00Z' }),
  event({ id: 'club', group: 'clubs', startsAt: '2026-12-04T21:00:00Z' }),
];

const PUBLISHED: PublishResult = {
  status: 'published',
  mediaId: 'media-1',
  permalink: 'https://www.instagram.com/p/abc/',
};

function setup({
  events = WEEK,
  instagramConfigured = true,
  publishResults = [PUBLISHED],
  missingPictures = [] as string[],
  redisDown = false,
  promoted = [] as Publication[],
  /** The week's promotions, for the venue limit. */
  weekPromotions = [] as WeekPromotion[],
  /** Events a story claims between the post's pick and its claim. */
  takenByStories = [] as string[],
  history: historyState = 'ok',
  /** The account's API posts of the last 24 hours, and its limit. */
  quota = FREE_QUOTA,
  /** The New Year campaign's showings so far. */
  shownBefore = [] as NewYearShowing[],
  /** The content ledger can't take a row (its migration isn't applied). */
  ledgerDown = false,
} = {}) {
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
  const data = {
    fetchEvents: jest.fn<(from: Date, until: Date) => Promise<PostEvent[]>>(
      () => Promise.resolve(events),
    ),
  };
  const results = [...publishResults];
  const graph = {
    isConfigured: jest.fn(() => instagramConfigured),
    renewTokenIfDue: jest.fn<(now?: Date) => Promise<TokenRenewal>>(() =>
      Promise.resolve('not-due'),
    ),
    publishCarousel: jest.fn<
      (slides: CarouselSlide[], caption: string) => Promise<PublishResult>
    >(() => Promise.resolve(results.shift() ?? PUBLISHED)),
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
    .spyOn(slides, 'renderSlide')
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

  const failure = () =>
    Promise.reject(
      historyState === 'missing'
        ? new PublicationHistoryMissingError()
        : new Error('Supabase is down'),
    );
  const history = {
    promotedEvents: jest.fn(() =>
      historyState === 'missing' ? failure() : Promise.resolve(promoted),
    ),
    weekPromotions: jest.fn(() =>
      historyState === 'missing' ? failure() : Promise.resolve(weekPromotions),
    ),
    claim: jest.fn(
      (ids: readonly string[], channel: ClaimChannel, runKey: string) => {
        void channel;
        void runKey;
        return historyState === 'ok'
          ? Promise.resolve(
              new Set(ids.filter((id) => !takenByStories.includes(id))),
            )
          : failure();
      },
    ),
    markPublished: jest.fn<
      (
        ids: readonly string[],
        runKey: string,
        media: { mediaId: string; permalink: string | null },
      ) => Promise<void>
    >(() => Promise.resolve()),
    markUnknown: jest.fn<
      (ids: readonly string[], runKey: string, error: string) => Promise<void>
    >(() => Promise.resolve()),
    release: jest.fn<(ids: readonly string[], runKey: string) => Promise<void>>(
      () => Promise.resolve(),
    ),
  };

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

  // The ledger of what the API published: rows begun, and their answers.
  const contentLedger = {
    begin: jest.fn((publication: LedgerPublication) =>
      Promise.resolve<LedgerEntry | null>(
        ledgerDown
          ? null
          : { id: 'ledger-1', lifecycle: publication.content.lifecycle },
      ),
    ),
    settle: jest.fn<
      (entry: LedgerEntry | null, result: PublishResult) => Promise<void>
    >(() => Promise.resolve()),
  };

  const service = new InstagramPostsService(
    data as unknown as InstagramPostsDataService,
    graph as unknown as InstagramGraphService,
    r2 as unknown as R2Service,
    redis as unknown as RedisService,
    history as unknown as PublicationHistoryService,
    newYear as unknown as InstagramNewYearService,
    contentLedger as unknown as InstagramContentLedgerService,
  );
  return {
    service,
    contentLedger,
    data,
    graph,
    r2,
    redis,
    history,
    uploads,
    render,
    newYear,
  };
}

function promotedEvent(eventId: string, title: string): Publication {
  return {
    eventId,
    title,
    venueId: `venue-${eventId}`,
    format: 'story',
    channel: 'story',
    status: 'published',
    runKey: 'story:2026-11-30T10:00:abc',
    createdAt: '2026-11-30T09:01:00Z',
  };
}

describe('InstagramPostsService', () => {
  // Most tests read the English copy; the language's own tests unset it.
  // The campaign's carousels go out at their exact times, but in the
  // delay's own test.
  // Most tests read Monday's post as an event a slide; the overview's own
  // tests turn it back on.
  beforeEach(() => {
    process.env.INSTAGRAM_LANGUAGE = 'EN';
    process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES = '0';
    process.env.INSTAGRAM_WEEKLY_OVERVIEW = 'off';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.INSTAGRAM_LANGUAGE;
    delete process.env.INSTAGRAM_POSTS_SCHEDULE;
    delete process.env.INSTAGRAM_NEW_YEAR_POSTS;
    delete process.env.INSTAGRAM_NEW_YEAR_STORIES;
    delete process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES;
    delete process.env.INSTAGRAM_DAILY_LIMIT;
    delete process.env.INSTAGRAM_VENUE_TAGS;
    delete process.env.INSTAGRAM_WEEKLY_OVERVIEW;
    delete process.env.INSTAGRAM_POSTS_MAX_SLIDES;
  });

  describe("Monday's overview", () => {
    beforeEach(() => {
      delete process.env.INSTAGRAM_WEEKLY_OVERVIEW;
    });

    /* The week's events at n venues, venue i with i + 1 followers and
     * (i % 4) + 1 events, none with a picture in R2. */
    const busyWeek = (venues: number): PostEvent[] =>
      Array.from({ length: venues }, (_, i) =>
        Array.from({ length: (i % 4) + 1 }, (_, j) =>
          event({
            id: `v${i}-e${j}`,
            venueId: `venue-${i}`,
            venueName: `Venue ${i}`,
            venueFollowers: i + 1,
            startsAt: `2026-12-0${1 + j}T19:00:00Z`,
            pictureUrl: 'https://elsewhere.example/picture.jpg',
          }),
        ),
      ).flat();

    it('lists the week by venue on text slides, and counts the rest on the last', async () => {
      const { service, graph, render, history } = setup({
        events: busyWeek(40),
      });

      const run = await service.publish('week', { now: MONDAY });

      expect(run.outcome).toBe('published');
      const slides = render.mock.calls.map(([slide]) => slide);
      // A cover, eight list slides and the closing one: INSTAGRAM_POSTS_MAX_SLIDES' 10.
      expect(slides).toHaveLength(10);
      expect(slides[0]).toMatchObject({ type: 'cover', kind: 'week' });
      const lists = slides.slice(1, 9);
      expect(lists.every((slide) => slide.type === 'venue-list')).toBe(true);
      const venues = lists.flatMap((slide) =>
        slide.type === 'venue-list' ? slide.venues : [],
      );
      // The most-followed first, and each venue on one slide only.
      expect(venues[0].venueId).toBe('venue-39');
      expect(new Set(venues.map((v) => v.venueId)).size).toBe(venues.length);
      const shown = venues.reduce((sum, v) => sum + v.events.length, 0);
      expect(slides[9]).toEqual({
        type: 'overview-closing',
        more: busyWeek(40).length - shown,
      });
      // The cover counts the whole week; no picture was downloaded.
      expect(slides[0]).toMatchObject({ eventCount: busyWeek(40).length });
      expect(
        graph.publishCarousel.mock.calls[0][0].every(
          (slide) => slide.userTags.length === 0,
        ),
      ).toBe(true);
      const [ids, channel] = history.claim.mock.calls[0];
      expect(channel).toBe('overview');
      expect(ids).toHaveLength(shown);
    });

    it('ends with the usual closing slide when every event fits', async () => {
      const { service, render } = setup();

      await service.publish('week', { now: MONDAY });

      const slides = render.mock.calls.map(([slide]) => slide);
      expect(slides.map((slide) => slide.type)).toEqual([
        'cover',
        'venue-list',
        'closing',
      ]);
    });

    it('shows its slides and the rest of the week in the plan', async () => {
      process.env.INSTAGRAM_POSTS_MAX_SLIDES = '6';
      const { service, render } = setup({ events: busyWeek(40) });

      const plan = await service.plan('week', MONDAY);

      expect(plan.overview).toMatchObject({ slides: 4 });
      expect(plan.overview?.more).toBeGreaterThan(0);
      expect(plan.caption).toMatch(/^\d+ things to do in Belgrade this week/);
      expect(render).not.toHaveBeenCalled();
    });
  });

  it("publishes the day's post once, however many runs try", async () => {
    const { service, data, graph, redis } = setup();

    const run = await service.publishScheduledPost(MONDAY);

    expect(run).toMatchObject({
      date: '2026-11-30',
      kind: 'week',
      outcome: 'published',
      mediaId: 'media-1',
      permalink: 'https://www.instagram.com/p/abc/',
    });
    expect(run.events.map((e) => e.id)).toEqual([
      'bar',
      'gig',
      'dinner',
      'club',
    ]);
    expect(run.caption).toContain('things to do in Belgrade this week');
    expect(graph.renewTokenIfDue).toHaveBeenCalledWith(MONDAY);
    expect(redis.store.get(RECORD_KEY)).toMatchObject({
      status: 'published',
      mediaId: 'media-1',
    });

    await expect(service.publishScheduledPost(MONDAY)).resolves.toMatchObject({
      outcome: 'already-published',
      mediaId: 'media-1',
    });
    expect(graph.publishCarousel).toHaveBeenCalledTimes(1);
    // The later run stopped before reading the events.
    expect(data.fetchEvents).toHaveBeenCalledTimes(1);
  });

  it('writes in INSTAGRAM_LANGUAGE, Serbian unless it says otherwise', async () => {
    delete process.env.INSTAGRAM_LANGUAGE;
    const serbian = setup();
    const run = await serbian.service.publish('week', { now: MONDAY });

    expect(run.caption).toContain(
      'Gde izaći u Beogradu ove nedelje: 4 događaja (30. nov - 6. dec)',
    );
    expect(serbian.render.mock.calls[0][0]).toMatchObject({
      type: 'cover',
      dateRange: '30. nov – 6. dec',
    });
    expect(serbian.render.mock.calls.every((call) => call[3] === 'sr')).toBe(
      true,
    );

    process.env.INSTAGRAM_LANGUAGE = 'RU';
    jest.restoreAllMocks();
    const russian = setup();
    const inRussian = await russian.service.publish('week', { now: MONDAY });

    expect(inRussian.caption).toContain(
      'Куда сходить в Белграде на этой неделе: 4 события (30 нояб. - 6 дек.)',
    );
    expect(russian.render.mock.calls.every((call) => call[3] === 'ru')).toBe(
      true,
    );
  });

  it('tags no venue unless INSTAGRAM_VENUE_TAGS says on', async () => {
    const { service, graph } = setup();
    await service.publish('week', { now: MONDAY });
    const [carousel] = graph.publishCarousel.mock.calls[0];
    expect(carousel.every((slide) => slide.userTags.length === 0)).toBe(true);
  });

  it('posts a cover, a slide per event with its venue tagged, the list and a closing slide', async () => {
    process.env.INSTAGRAM_VENUE_TAGS = 'on';
    const { service, graph, uploads, r2, render } = setup();

    await service.publish('week', { now: MONDAY });

    const [carousel] = graph.publishCarousel.mock.calls[0];
    expect(carousel).toHaveLength(7);
    expect(carousel.map((slide) => slide.userTags)).toEqual([
      [],
      [{ username: 'kptm.bar', x: 0.5, y: 0.44 }],
      [],
      [],
      [],
      [],
      [],
    ]);
    // The list repeats the events' slides, in order, under the cover's words.
    const events = render.mock.calls
      .map(([slide]) => slide)
      .filter((slide) => slide.type === 'event')
      .map((slide) => slide.event);
    expect(render.mock.calls[5][0]).toEqual({
      type: 'recap',
      heading: 'This week in Belgrade 30 Nov – 6 Dec',
      events,
    });
    expect(render.mock.calls[5][1]).toEqual({ number: 6, total: 7 });
    expect(carousel[5].altText).toMatch(
      /^Save the list\. This week in Belgrade 30 Nov – 6 Dec: Event bar, Tue 1 Dec 20:00, Venue bar; /,
    );
    expect(render.mock.calls[6][0]).toEqual({ type: 'closing' });
    expect(uploads).toHaveLength(7);
    expect(uploads[0]).toMatch(
      /^instagram-posts\/2026-11-30-week-[a-z0-9]+\/01\.jpg$/,
    );
    // The slides are deleted once Instagram has them.
    expect(r2.deleteFolder).toHaveBeenCalledWith(
      uploads[0].replace('01.jpg', ''),
    );
  });

  it('shows up to 7 events, so that with the cover, the list and the closing slide a post has 10', async () => {
    const groups: EventGroup[] = ['bars', 'culture', 'food', 'clubs'];
    const many = Array.from({ length: 12 }, (_, i) =>
      event({
        id: `many-${i}`,
        group: groups[i % groups.length],
        startsAt: `2026-12-0${1 + (i % 6)}T19:00:00Z`,
      }),
    );
    const { service, graph, render } = setup({ events: many });

    await service.publish('week', { now: MONDAY });

    expect(graph.publishCarousel.mock.calls[0][0]).toHaveLength(10);
    expect(render.mock.calls.map(([slide]) => slide.type)).toEqual([
      'cover',
      ...Array<string>(7).fill('event'),
      'recap',
      'closing',
    ]);
  });

  it('lets the next run try again after a failure', async () => {
    const { service, graph, redis } = setup({
      publishResults: [{ status: 'failed', error: 'Container is ERROR' }],
    });

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({
      outcome: 'failed',
      error: 'Container is ERROR',
    });
    expect(redis.store.has(RECORD_KEY)).toBe(false);

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'published' });
    expect(graph.publishCarousel).toHaveBeenCalledTimes(2);
  });

  it("doesn't post again when it's unknown whether a post went out", async () => {
    const { service, graph, redis } = setup({
      publishResults: [{ status: 'unknown', error: 'ECONNABORTED' }],
    });

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'unknown' });
    expect(redis.store.get(RECORD_KEY)).toMatchObject({ status: 'unknown' });

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({
      outcome: 'already-published',
      error: 'ECONNABORTED',
    });
    expect(graph.publishCarousel).toHaveBeenCalledTimes(1);
  });

  it("posts nothing when Redis can't record it", async () => {
    const { service, graph } = setup({ redisDown: true });

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'failed' });
    expect(graph.publishCarousel).not.toHaveBeenCalled();
  });

  it('waits while the account is at its publishing limit, and lets the next run try', async () => {
    const full = setup({ quota: { used: 50, total: 50 } });
    await expect(
      full.service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'over-budget' });
    expect(full.graph.publishCarousel).not.toHaveBeenCalled();
    expect(full.redis.store.has(RECORD_KEY)).toBe(false);

    // A limit it can't read doesn't hold a post back.
    const unknown = setup({ quota: null });
    await expect(
      unknown.service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'published' });
  });

  it('leaves a post another run is publishing to that run', async () => {
    const { service, graph, redis } = setup();
    const claim: PostRecord = {
      status: 'publishing',
      at: MONDAY.toISOString(),
    };
    redis.store.set(RECORD_KEY, claim);

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'in-progress' });
    expect(graph.publishCarousel).not.toHaveBeenCalled();
  });

  it('posts nothing on a day without a post, or without a token', async () => {
    const sunday = setup();
    await expect(
      sunday.service.publishScheduledPost(SUNDAY),
    ).resolves.toMatchObject({ kind: null, outcome: 'nothing-scheduled' });

    const noToken = setup({ instagramConfigured: false });
    await expect(
      noToken.service.publishScheduledPost(MONDAY),
    ).resolves.toMatchObject({ kind: 'week', outcome: 'not-configured' });
    expect(noToken.data.fetchEvents).not.toHaveBeenCalled();
  });

  it('follows INSTAGRAM_POSTS_SCHEDULE', async () => {
    process.env.INSTAGRAM_POSTS_SCHEDULE = 'sat:week';
    // The campaign posted every evening from 3 December.
    process.env.INSTAGRAM_NEW_YEAR_POSTS = 'off';
    const { service } = setup();

    await expect(service.publishScheduledPost(SATURDAY)).resolves.toMatchObject(
      { kind: 'week', outcome: 'published' },
    );
  });

  it('steps aside on a day the New Year campaign posts a carousel', async () => {
    // Tuesday 15 December has a campaign carousel, Thursday the 17th none.
    const tuesday = setup();
    await expect(
      tuesday.service.publishScheduledPost(new Date('2026-12-15T17:05:00Z')),
    ).resolves.toMatchObject({ kind: 'culture', outcome: 'campaign-day' });
    expect(tuesday.data.fetchEvents).not.toHaveBeenCalled();

    const thursday = setup();
    await expect(
      thursday.service.publishScheduledPost(new Date('2026-12-17T17:05:00Z')),
    ).resolves.toMatchObject({ kind: 'bars', outcome: 'not-enough-events' });
    expect(thursday.data.fetchEvents).toHaveBeenCalled();

    process.env.INSTAGRAM_NEW_YEAR_POSTS = 'off';
    const campaignOff = setup();
    await expect(
      campaignOff.service.publishScheduledPost(
        new Date('2026-12-15T17:05:00Z'),
      ),
    ).resolves.toMatchObject({ kind: 'culture', outcome: 'not-enough-events' });
  });

  it("doesn't post fewer than three events", async () => {
    const { service, graph, uploads } = setup({ events: WEEK.slice(0, 2) });

    await expect(
      service.publish('week', { now: MONDAY }),
    ).resolves.toMatchObject({ outcome: 'not-enough-events', caption: null });
    expect(uploads).toHaveLength(0);
    expect(graph.publishCarousel).not.toHaveBeenCalled();
  });

  it("swaps an event whose picture won't download for another", async () => {
    const { service } = setup({
      events: [
        ...WEEK,
        event({ id: 'bar-2', startsAt: '2026-12-05T20:00:00Z' }),
      ],
      missingPictures: ['bar'],
    });

    const run = await service.publish('bars', { now: MONDAY });

    expect(run.events.map((e) => e.id)).toEqual(['bar-2']);
  });

  it('leaves out events whose picture is not stored in R2', async () => {
    const { service } = setup({
      events: [
        ...WEEK,
        event({ id: 'linked', pictureUrl: 'https://eventzeka.com/x.jpg' }),
      ],
    });

    const run = await service.publish('week', { now: MONDAY });

    expect(run.events.map((e) => e.id)).not.toContain('linked');
  });

  it('stores a dry run’s slides to look at, and posts nothing', async () => {
    const { service, graph, redis, r2, uploads } = setup({
      instagramConfigured: false,
    });

    const run = await service.publish('week', { dryRun: true, now: MONDAY });

    expect(run.outcome).toBe('previewed');
    expect(run.slideUrls).toHaveLength(7);
    expect(
      uploads.every((key) => key.startsWith('instagram-posts/preview/')),
    ).toBe(true);
    expect(r2.deleteFolder).toHaveBeenCalledWith('instagram-posts/preview/');
    expect(redis.setIfAbsent).not.toHaveBeenCalled();
    expect(graph.publishCarousel).not.toHaveBeenCalled();
  });

  it("plans today's post without drawing or storing anything", async () => {
    const { service, uploads, render } = setup();

    const plan = await service.plan(undefined, MONDAY);

    expect(plan).toMatchObject({
      date: '2026-11-30',
      kind: 'week',
      schedule: {
        mon: 'week',
        tue: 'culture',
        wed: 'food',
        thu: 'bars',
        fri: 'clubs',
        sat: 'taverns',
      },
      configured: { instagram: true, r2: true },
      record: null,
    });
    expect(plan.events).toHaveLength(4);
    // The bar's slide tags it, so the caption names it without a mention.
    expect(plan.caption).toContain('Venue bar');
    expect(plan.caption).not.toContain('@kptm.bar');
    expect(render).not.toHaveBeenCalled();
    expect(uploads).toHaveLength(0);
  });
  describe('the history it shares with the Stories', () => {
    it('leaves out events its channel promoted, and their titles, but not those of a story', async () => {
      const { service } = setup({
        events: [...WEEK, event({ id: 'bar-2', title: 'Event gig' })],
        promoted: [
          { ...promotedEvent('club', 'Event club'), channel: 'overview' },
          // From before the channels: out of every channel.
          { ...promotedEvent('elsewhere', 'Event gig'), channel: null },
          // A story's event can still be in the week's post.
          promotedEvent('dinner', 'Event dinner'),
        ],
      });

      const plan = await service.plan('week', MONDAY);

      expect(plan.events.map((e) => e.id)).toEqual(['bar', 'dinner']);
    });

    it("claims the post's events, and marks them published once Instagram confirms", async () => {
      const { service, history } = setup();

      await service.publish('week', { now: MONDAY });

      const [ids, channel, runKey] = history.claim.mock.calls[0];
      expect(ids).toEqual(['bar', 'gig', 'dinner', 'club']);
      // Monday's post is the week's overview.
      expect(channel).toBe('overview');
      expect(runKey).toMatch(/^feed:2026-11-30:week:[a-z0-9]+$/);
      expect(history.markPublished).toHaveBeenCalledWith(ids, runKey, {
        mediaId: 'media-1',
        permalink: 'https://www.instagram.com/p/abc/',
      });
    });

    it('frees the events of a failed post, and keeps those of a post that may have gone out', async () => {
      const failed = setup({
        publishResults: [{ status: 'failed', error: 'Container is ERROR' }],
      });
      await failed.service.publish('week', { now: MONDAY });
      expect(failed.history.release).toHaveBeenCalledTimes(1);
      expect(failed.history.markPublished).not.toHaveBeenCalled();

      const unknown = setup({
        publishResults: [{ status: 'unknown', error: 'ECONNABORTED' }],
      });
      await unknown.service.publish('week', { now: MONDAY });
      expect(unknown.history.markUnknown).toHaveBeenCalledWith(
        ['bar', 'gig', 'dinner', 'club'],
        expect.stringMatching(/^feed:/),
        'ECONNABORTED',
      );
      expect(unknown.history.release).not.toHaveBeenCalled();
    });

    describe('the weekly venue limit', () => {
      afterEach(() => {
        delete process.env.INSTAGRAM_VENUE_WEEKLY_LIMIT;
      });

      const atLimit = (venueId: string, count: number): WeekPromotion[] =>
        Array.from({ length: count }, (_, i) => ({
          venueId,
          channel: i % 2 ? 'feed' : 'story',
          runKey: `story:2026-11-30T17:00:${i}`,
        }));

      it("leaves a group's post without the venues promoted three times this week", async () => {
        const { service } = setup({
          events: [
            ...WEEK.map((e) => ({ ...e, group: 'bars' as const })),
            event({ id: 'bar-2' }),
          ],
          weekPromotions: [
            ...atLimit('venue-bar', 3),
            ...atLimit('venue-gig', 2),
          ],
        });

        const plan = await service.plan('bars', MONDAY);

        expect(plan.events.map((e) => e.id)).not.toContain('bar');
        expect(plan.events.map((e) => e.id)).toContain('gig');
      });

      it('counts neither the overview nor the New Year campaign, and follows INSTAGRAM_VENUE_WEEKLY_LIMIT', async () => {
        const weekPromotions: WeekPromotion[] = [
          {
            venueId: 'venue-bar',
            channel: 'overview',
            runKey: 'feed:x:week:1',
          },
          {
            venueId: 'venue-bar',
            channel: 'feed',
            runKey: 'feed:new-year:a:1',
          },
          { venueId: 'venue-bar', channel: 'story', runKey: 'story:a:1' },
        ];
        const events = WEEK.map((e) => ({ ...e, group: 'bars' as const }));

        const counted = await setup({ events, weekPromotions }).service.plan(
          'bars',
          MONDAY,
        );
        expect(counted.events.map((e) => e.id)).toContain('bar');

        process.env.INSTAGRAM_VENUE_WEEKLY_LIMIT = '1';
        const limited = await setup({ events, weekPromotions }).service.plan(
          'bars',
          MONDAY,
        );
        expect(limited.events.map((e) => e.id)).not.toContain('bar');
      });

      it("doesn't apply to the week's overview", async () => {
        const { service, history } = setup({
          weekPromotions: atLimit('venue-bar', 5),
        });

        const plan = await service.plan('week', MONDAY);

        expect(plan.events.map((e) => e.id)).toContain('bar');
        expect(history.weekPromotions).not.toHaveBeenCalled();
      });
    });

    it('posts without the events a story claimed meanwhile', async () => {
      const { service, graph } = setup({
        events: [
          ...WEEK,
          event({ id: 'bar-2', startsAt: '2026-12-05T20:00:00Z' }),
        ],
        takenByStories: ['gig'],
      });

      const run = await service.publish('week', { now: MONDAY });

      expect(run.outcome).toBe('published');
      expect(run.events.map((e) => e.id)).not.toContain('gig');
      expect(run.caption).not.toContain('Event gig');
      expect(graph.publishCarousel.mock.calls[0][1]).toBe(run.caption);
    });

    it('lets the next run try when stories took too many of its events', async () => {
      const { service, graph, history, redis } = setup({
        takenByStories: ['gig', 'club'],
      });

      await expect(
        service.publish('week', { now: MONDAY }),
      ).resolves.toMatchObject({ outcome: 'not-enough-events', caption: null });
      expect(history.release).toHaveBeenCalledWith(
        ['bar', 'dinner'],
        expect.stringMatching(/^feed:/),
      );
      expect(redis.store.has(RECORD_KEY)).toBe(false);
      expect(graph.publishCarousel).not.toHaveBeenCalled();
    });

    it("posts as before while the history's migration isn't applied", async () => {
      const { service, history } = setup({ history: 'missing' });

      await expect(
        service.publish('week', { now: MONDAY }),
      ).resolves.toMatchObject({ outcome: 'published' });
      expect(history.markPublished).not.toHaveBeenCalled();
    });

    it("posts nothing when the history can't claim the events", async () => {
      const { service, graph, redis } = setup({ history: 'down' });

      await expect(
        service.publish('week', { now: MONDAY }),
      ).resolves.toMatchObject({
        outcome: 'failed',
        error: 'Supabase is down',
      });
      expect(graph.publishCarousel).not.toHaveBeenCalled();
      // The next hourly run tries again.
      expect(redis.store.has(RECORD_KEY)).toBe(false);
    });
  });

  describe('the ledger of what the API published', () => {
    it("records the week's post before it goes out, and settles it with Instagram's answer", async () => {
      const { service, graph, contentLedger } = setup();

      const run = await service.publish('week', { now: MONDAY });

      expect(contentLedger.begin).toHaveBeenCalledTimes(1);
      const [publication] = contentLedger.begin.mock.calls[0];
      expect(publication).toEqual({
        content: {
          contentType: 'weekly_post',
          kind: 'week',
          campaignId: null,
          mediaFormat: 'carousel',
          lifecycle: 'weekly',
          // The Monday after the week, at 06:00 in Belgrade.
          expiresAt: new Date('2026-12-07T05:00:00Z'),
          contentDate: '2026-11-30',
        },
        runKey: expect.stringMatching(/^feed:2026-11-30:week:[a-z0-9]+$/),
        caption: run.caption,
        events: WEEK.map((event) =>
          expect.objectContaining({
            id: event.id,
            title: event.title,
            venue: event.venueName,
          }),
        ),
        // The cover, four events, the list and the closing slide.
        itemCount: 7,
        startedAt: MONDAY,
      });
      expect(contentLedger.begin.mock.invocationCallOrder[0]).toBeLessThan(
        graph.publishCarousel.mock.invocationCallOrder[0],
      );
      expect(contentLedger.settle).toHaveBeenCalledWith(
        { id: 'ledger-1', lifecycle: 'weekly' },
        PUBLISHED,
      );
    });

    it("claims a group's post's events as feed promotions", async () => {
      const { service, history } = setup({
        events: WEEK.map((e) => ({ ...e, group: 'bars' as const })),
      });

      await service.publish('bars', { now: MONDAY });

      expect(history.claim.mock.calls[0][1]).toBe('feed');
    });

    it("keeps a group's post until the Monday after its week", async () => {
      const { service, contentLedger } = setup({
        events: WEEK.map((e) => ({
          ...e,
          group: 'bars' as const,
          startsAt: '2026-12-05T21:00:00Z',
        })),
      });

      await service.publish('bars', { now: SATURDAY });

      expect(contentLedger.begin.mock.calls[0][0].content).toMatchObject({
        contentType: 'weekly_post',
        kind: 'bars',
        lifecycle: 'weekly',
        expiresAt: new Date('2026-12-07T05:00:00Z'),
        contentDate: '2026-12-05',
      });
    });

    it('settles a failed post and one that may have gone out as Instagram answered', async () => {
      const failed: PublishResult = {
        status: 'failed',
        error: 'Container is ERROR',
      };
      const unclear: PublishResult = {
        status: 'unknown',
        error: 'ECONNABORTED',
        containerId: 'carousel',
      };
      const { service, contentLedger } = setup({
        publishResults: [failed, unclear],
      });

      await service.publish('week', { now: MONDAY });
      await service.publish('week', { now: MONDAY });

      expect(
        contentLedger.settle.mock.calls.map(([, result]) => result),
      ).toEqual([failed, unclear]);
    });

    it("posts as before when the ledger can't take the post", async () => {
      const { service, graph, contentLedger } = setup({ ledgerDown: true });

      await expect(
        service.publish('week', { now: MONDAY }),
      ).resolves.toMatchObject({ outcome: 'published', mediaId: 'media-1' });
      expect(graph.publishCarousel).toHaveBeenCalledTimes(1);
      expect(contentLedger.settle).toHaveBeenCalledWith(null, PUBLISHED);
    });

    it("records nothing for a dry run, or a post that doesn't go out", async () => {
      const preview = setup({ instagramConfigured: false });
      await preview.service.publish('week', { dryRun: true, now: MONDAY });
      expect(preview.contentLedger.begin).not.toHaveBeenCalled();

      const tooFew = setup({ events: WEEK.slice(0, 2) });
      await tooFew.service.publish('week', { now: MONDAY });
      expect(tooFew.contentLedger.begin).not.toHaveBeenCalled();

      const twice = setup();
      await twice.service.publish('week', { now: MONDAY });
      await twice.service.publish('week', { now: MONDAY });
      expect(twice.contentLedger.begin).toHaveBeenCalledTimes(1);
    });
  });

  describe('the New Year campaign', () => {
    // Thursday 3 December, 20:00 in Belgrade: the campaign's first carousel.
    const FIRST = new Date('2026-12-03T19:00:00Z');
    // Saturday 12 December, 20:00.
    const SAT = new Date('2026-12-12T19:00:00Z');
    const minutes = (n: number) => new Date(FIRST.getTime() + n * 60_000);
    const SLOT_KEY = 'instagram-posts:new-year-slot:2026-12-03T20:00';
    const GROUPS: EventGroup[] = [
      'clubs',
      'bars',
      'taverns',
      'culture',
      'food',
    ];

    /* count events on New Year's Eve, from 13:00 to 23:00 Belgrade time. */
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

    it("goes out its delay after the slot's time", async () => {
      // The 20:00 slot of 3 December waits 5 of up to 20 minutes.
      delete process.env.INSTAGRAM_PUBLISH_DELAY_MINUTES;
      const { service, graph } = setup({ events: newYearEvents(20) });

      await expect(service.publishDueNewYearPost(minutes(4))).resolves.toBe(
        null,
      );
      expect(graph.publishCarousel).not.toHaveBeenCalled();
      await expect(
        service.publishDueNewYearPost(minutes(5)),
      ).resolves.toMatchObject({
        newYearSlot: '2026-12-03T20:00',
        outcome: 'published',
      });
    });

    it("posts five never-shown New Year's events at 20:00 on 3 December, in the campaign's look, once per slot", async () => {
      const { service, data, graph, history, newYear, redis, render, uploads } =
        setup({ events: newYearEvents(20) });

      const run = await service.publishDueNewYearPost(FIRST);

      expect(run).toMatchObject({
        newYearSlot: '2026-12-03T20:00',
        outcome: 'published',
        mediaId: 'media-1',
        attempts: 1,
        repeats: 0,
      });
      expect(run?.events).toHaveLength(5);
      expect(run?.caption).toContain('31 Dec - 1 Jan, 28 days to go');
      expect(data.fetchEvents).toHaveBeenCalledWith(
        new Date('2026-12-30T23:00:00Z'),
        new Date('2027-01-01T23:00:00Z'),
      );
      expect(render.mock.calls[0][0]).toMatchObject({
        type: 'new-year-cover',
        year: 2027,
        countdown: '28 days to go',
        eventCount: 5,
        theme: run?.theme ? COPY.en.newYear.themes[run.theme] : null,
      });
      expect(render.mock.calls.at(-2)?.[0]).toMatchObject({
        type: 'recap',
        heading: expect.stringMatching(/ 31 Dec – 1 Jan$/),
        events: run?.events?.map((event) =>
          expect.objectContaining({ id: event.id }),
        ),
      });
      expect(render.mock.calls.at(-1)?.[0]).toEqual({
        type: 'new-year-closing',
      });
      expect(render.mock.calls.every((call) => call[2] === 'new-year')).toBe(
        true,
      );
      expect(uploads[0]).toMatch(
        /^instagram-posts\/new-year-2026-12-03T2000-[a-z0-9]+\/01\.jpg$/,
      );
      const runKey = history.claim.mock.calls[0][2];
      expect(runKey).toMatch(/^feed:new-year:2026-12-03T20:00:[a-z0-9]+$/);
      expect(newYear.ledger).toHaveLength(5);
      expect(newYear.ledger[0]).toMatchObject({
        format: 'feed',
        at: FIRST.toISOString(),
        runKey,
        status: 'published',
        mediaId: 'media-1',
      });
      expect(newYear.log).toHaveBeenCalledWith(
        'log',
        'published',
        expect.objectContaining({ format: 'post', events: 5, repeats: 0 }),
      );
      expect(redis.store.get(SLOT_KEY)).toMatchObject({
        status: 'done',
        outcome: 'published',
      });

      await expect(
        service.publishDueNewYearPost(minutes(5)),
      ).resolves.toMatchObject({ outcome: 'already-done', mediaId: 'media-1' });
      await expect(service.publishDueNewYearPost(minutes(45))).resolves.toBe(
        null,
      );
      await expect(service.publishDueNewYearPost(minutes(-5))).resolves.toBe(
        null,
      );
      expect(graph.publishCarousel).toHaveBeenCalledTimes(1);
      // The lock it shares with the stories is let go.
      expect(redis.store.has('instagram-stories:lock')).toBe(false);
    });

    it('records its carousels as seasonal, until 06:00 the day after New Year’s Day', async () => {
      const { service, contentLedger } = setup({ events: newYearEvents(20) });

      await service.publishDueNewYearPost(FIRST);

      expect(contentLedger.begin.mock.calls[0][0]).toMatchObject({
        content: {
          contentType: 'campaign_post',
          kind: 'new-year',
          campaignId: 'new-year-2026',
          mediaFormat: 'carousel',
          lifecycle: 'seasonal',
          expiresAt: new Date('2027-01-02T05:00:00Z'),
          contentDate: '2026-12-03',
        },
        runKey: expect.stringMatching(/^feed:new-year:2026-12-03T20:00:/),
      });
      expect(contentLedger.settle).toHaveBeenCalledWith(
        { id: 'ledger-1', lifecycle: 'seasonal' },
        PUBLISHED,
      );
    });

    it('keeps events the history has, and records only their first showing there', async () => {
      const { service, history, newYear } = setup({
        events: newYearEvents(5),
        takenByStories: ['nye-0', 'nye-1'],
      });

      const run = await service.publishDueNewYearPost(FIRST);

      expect(run?.events).toHaveLength(5);
      const [ids, runKey] = history.markPublished.mock.calls[0];
      expect(ids).toEqual(['nye-2', 'nye-3', 'nye-4']);
      expect(runKey).toMatch(/^feed:new-year:/);
      expect(newYear.ledger).toHaveLength(5);
    });

    it('shows never-shown events first, then the carousel repeats shown longest ago once their week is over', async () => {
      const { service } = setup({
        events: newYearEvents(8),
        shownBefore: [
          showing('nye-0', 'feed', '2026-12-03T19:00:00Z'),
          showing('nye-1', 'feed', '2026-12-03T19:00:00Z'),
          showing('nye-2', 'feed', '2026-12-04T19:00:00Z'),
          showing('nye-3', 'feed', '2026-12-04T19:00:00Z'),
          showing('nye-4', 'feed', '2026-12-05T19:00:00Z'),
          // Six days ago: not yet.
          showing('nye-5', 'feed', '2026-12-06T19:00:00Z'),
        ],
      });

      const run = await service.publishNewYearPost({ now: SAT });

      expect(run.outcome).toBe('published');
      expect(run.events.map((e) => e.id).sort()).toEqual([
        'nye-0',
        'nye-1',
        'nye-2',
        'nye-6',
        'nye-7',
      ]);
      expect(run.repeats).toBe(3);
    });

    it('never shows an event a story showed today', async () => {
      const { service, newYear } = setup({
        events: newYearEvents(6),
        shownBefore: [showing('nye-0', 'story', '2026-12-12T18:00:00Z')],
      });

      const run = await service.publishNewYearPost({ now: SAT });

      expect(run.events.map((e) => e.id)).not.toContain('nye-0');
      expect(run.events).toHaveLength(5);
      expect(newYear.log).toHaveBeenCalledWith(
        'log',
        'cooldown',
        expect.objectContaining({ shownToday: 1, coolingDown: 0 }),
      );
    });

    it('posts a smaller carousel when fewer events can be shown, and skips a slot without them', async () => {
      const few = setup({ events: newYearEvents(3) });
      await expect(
        few.service.publishDueNewYearPost(FIRST),
      ).resolves.toMatchObject({ outcome: 'published' });
      // The cover, three events, the list and the closing slide.
      expect(few.graph.publishCarousel.mock.calls[0][0]).toHaveLength(6);

      // Two events go without the list.
      const two = setup({ events: newYearEvents(2) });
      two.render.mockClear();
      await expect(
        two.service.publishDueNewYearPost(FIRST),
      ).resolves.toMatchObject({ outcome: 'published' });
      expect(two.render.mock.calls.map(([slide]) => slide.type)).toEqual([
        'new-year-cover',
        'event',
        'event',
        'new-year-closing',
      ]);

      const none = setup({ events: newYearEvents(1) });
      await expect(
        none.service.publishDueNewYearPost(FIRST),
      ).resolves.toMatchObject({ outcome: 'not-enough-events' });
      expect(none.graph.publishCarousel).not.toHaveBeenCalled();
      expect(none.redis.store.get(SLOT_KEY)).toMatchObject({
        status: 'done',
        outcome: 'not-enough-events',
      });
      expect(none.newYear.log).toHaveBeenCalledWith(
        'log',
        'slot-skipped',
        expect.objectContaining({
          format: 'post',
          reason: 'not-enough-events',
        }),
      );
    });

    it('waits while the account is at its publishing limit, and tries again 10 and 30 minutes later', async () => {
      const { service, graph, newYear } = setup({
        events: newYearEvents(20),
        quota: { used: 50, total: 50 },
      });

      await expect(service.publishDueNewYearPost(FIRST)).resolves.toMatchObject(
        {
          outcome: 'over-budget',
          attempts: 1,
          retryAt: '2026-12-03T19:10:00.000Z',
        },
      );
      await expect(
        service.publishDueNewYearPost(minutes(5)),
      ).resolves.toMatchObject({ outcome: 'waiting' });
      expect(graph.publishCarousel).not.toHaveBeenCalled();
      expect(newYear.ledger).toHaveLength(0);
      expect(newYear.log).toHaveBeenCalledWith(
        'warn',
        'publishing-limit',
        expect.objectContaining({ format: 'post', used: 50, total: 50 }),
      );
    });

    it('tries a failed slot again 10 and 30 minutes after its time, then gives up', async () => {
      const failure: PublishResult = {
        status: 'failed',
        error: 'Container is ERROR',
      };
      const { service, graph, redis, newYear } = setup({
        events: newYearEvents(20),
        publishResults: [failure, failure, failure],
      });

      await expect(service.publishDueNewYearPost(FIRST)).resolves.toMatchObject(
        {
          outcome: 'failed',
          attempts: 1,
          retryAt: '2026-12-03T19:10:00.000Z',
        },
      );
      await expect(
        service.publishDueNewYearPost(minutes(5)),
      ).resolves.toMatchObject({ outcome: 'waiting' });
      await expect(
        service.publishDueNewYearPost(minutes(10)),
      ).resolves.toMatchObject({
        outcome: 'failed',
        attempts: 2,
        retryAt: '2026-12-03T19:30:00.000Z',
      });
      await expect(
        service.publishDueNewYearPost(minutes(30)),
      ).resolves.toMatchObject({ outcome: 'failed', attempts: 3 });
      expect(redis.store.get(SLOT_KEY)).toMatchObject({ status: 'done' });
      await expect(
        service.publishDueNewYearPost(minutes(35)),
      ).resolves.toMatchObject({ outcome: 'already-done' });
      expect(graph.publishCarousel).toHaveBeenCalledTimes(3);
      // Failed posts aren't showings.
      expect(newYear.ledger).toHaveLength(0);
    });

    it('waits for another run holding the lock it shares with the stories', async () => {
      const { service, graph, redis } = setup({ events: newYearEvents(20) });
      redis.store.set('instagram-stories:lock', { slot: 'new-year:story' });

      await expect(service.publishDueNewYearPost(FIRST)).resolves.toMatchObject(
        { outcome: 'in-progress' },
      );
      expect(redis.store.has(SLOT_KEY)).toBe(false);
      expect(graph.publishCarousel).not.toHaveBeenCalled();
    });

    it("leaves New Year's Eve and Day out of the weekly posts while the campaign is on", async () => {
      // Monday 28 December, 18:05 in Belgrade.
      const monday = new Date('2026-12-28T17:05:00Z');
      const events = [
        event({ id: 'tue', startsAt: '2026-12-29T19:00:00Z' }),
        event({ id: 'wed', startsAt: '2026-12-30T19:00:00Z' }),
        event({ id: 'eve', startsAt: '2026-12-31T21:00:00Z' }),
        event({ id: 'day', startsAt: '2027-01-01T18:00:00Z' }),
        event({ id: 'sat', startsAt: '2027-01-02T19:00:00Z' }),
      ];

      const on = setup({ events });
      const plan = await on.service.plan('week', monday);
      expect(plan.events.map((e) => e.id)).toEqual(['tue', 'wed', 'sat']);

      process.env.INSTAGRAM_NEW_YEAR_POSTS = 'off';
      process.env.INSTAGRAM_NEW_YEAR_STORIES = 'off';
      const off = setup({ events });
      const all = await off.service.plan('week', monday);
      expect(all.events).toHaveLength(5);
      await expect(off.service.publishDueNewYearPost(FIRST)).resolves.toBe(
        null,
      );
    });

    it('draws a campaign post by hand to look at, writing no history and using no slot', async () => {
      const { service, graph, history, newYear, redis, uploads } = setup({
        events: newYearEvents(20),
        instagramConfigured: false,
      });

      const run = await service.publishNewYearPost({
        dryRun: true,
        now: FIRST,
      });

      expect(run).toMatchObject({
        outcome: 'previewed',
        newYearSlot: 'manual',
      });
      expect(run.slideUrls).toHaveLength(8);
      expect(
        uploads.every((key) =>
          key.startsWith('instagram-posts/preview/new-year-manual-'),
        ),
      ).toBe(true);
      expect(graph.publishCarousel).not.toHaveBeenCalled();
      expect(history.claim).not.toHaveBeenCalled();
      expect(newYear.record).not.toHaveBeenCalled();
      expect(redis.set).not.toHaveBeenCalled();
      expect(redis.setIfAbsent).not.toHaveBeenCalled();
    });

    it("plans the campaign's carousel without drawing or writing anything", async () => {
      const { service, render, uploads, newYear } = setup({
        events: newYearEvents(20),
        shownBefore: [showing('nye-0', 'story', '2026-12-03T12:00:00Z')],
      });

      const plan = await service.planNewYearPost(minutes(5));

      expect(plan).toMatchObject({
        dueSlot: { slot: '2026-12-03T20:00', record: null },
        nextSlot: '2026-12-04T20:00',
        candidates: 20,
        unshown: 19,
        held: { shownToday: 1, coolingDown: 0 },
        repeats: 0,
      });
      expect(plan.events).toHaveLength(5);
      expect(plan.caption).toContain('28 days to go');
      expect(render).not.toHaveBeenCalled();
      expect(uploads).toHaveLength(0);
      expect(newYear.record).not.toHaveBeenCalled();
    });
  });
});
