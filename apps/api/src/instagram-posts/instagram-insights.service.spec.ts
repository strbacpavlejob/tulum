/**
 * What InstagramInsightsService reads from Instagram and writes to
 * social_media_post_insights. A real supabase-js client talks to a stubbed
 * fetch and the Graph client is a mock, so nothing reaches Supabase or
 * Instagram.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import {
  AccountMedia,
  InstagramApiError,
  InstagramGraphService,
} from './instagram-graph.service';
import {
  BASIC_METRICS,
  FEED_METRICS,
  REEL_METRICS,
} from './instagram-insights-rules';
import {
  dueReads,
  INSIGHTS_PER_RUN,
  InsightsTableMissingError,
  InstagramInsightsService,
} from './instagram-insights.service';

// Monday 4 January 2027, 05:20 Belgrade: the daily run.
const NOW = new Date('2027-01-04T04:20:00Z');

interface Call {
  method: string;
  table: string;
  params: URLSearchParams;
  headers: Headers;
  body: unknown;
}

interface Reply {
  status?: number;
  body?: unknown;
}

const MISSING_TABLE: Reply = {
  status: 404,
  body: {
    code: 'PGRST205',
    message:
      "Could not find the table 'public.social_media_post_insights' in the schema cache",
  },
};

function media(overrides: Partial<AccountMedia> = {}): AccountMedia {
  return {
    mediaId: '18088561820541087',
    timestamp: '2026-12-30T19:16:22+0000',
    permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
    mediaType: 'CAROUSEL_ALBUM',
    mediaProductType: 'FEED',
    ...overrides,
  };
}

// The 30 December New Year carousel (day2 due), the 2 December food reel
// (a week old: day7), a carousel posted last night (nothing due yet) and
// one whose week has been read.
const CAROUSEL = media();
const REEL = media({
  mediaId: '18150925558575205',
  timestamp: '2026-12-02T11:40:00+0000',
  permalink: 'https://www.instagram.com/reel/Dgcd_jcAeTy/',
  mediaType: 'VIDEO',
  mediaProductType: 'REELS',
});
const LAST_NIGHT = media({
  mediaId: '18000000000000001',
  timestamp: '2027-01-03T17:05:00+0000',
});
const READ = media({
  mediaId: '18000000000000002',
  timestamp: '2026-12-20T19:05:00+0000',
});

function apiError(message: string, code: number): InstagramApiError {
  return new InstagramApiError(message, true, code);
}

const NO_PERMISSION = () =>
  apiError('(#10) Application does not have permission for this action', 10);

type ReadInsights = (
  mediaId: string,
  metrics: readonly string[],
) => Promise<Record<string, number>>;

const SOME_INSIGHTS: ReadInsights = () =>
  Promise.resolve({ reach: 61, shares: 2 });

let warn: ReturnType<typeof jest.spyOn>;

function setup({
  replies = [] as Reply[],
  listed = [CAROUSEL, REEL, LAST_NIGHT, READ] as AccountMedia[],
  configured = true,
  insights = SOME_INSIGHTS,
} = {}) {
  const calls: Call[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    calls.push({
      method: init?.method ?? 'GET',
      table: url.pathname.split('/').pop() ?? '',
      params: url.searchParams,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const reply = replies.shift() ?? {};
    return Promise.resolve(
      new Response(JSON.stringify(reply.body ?? []), {
        status: reply.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };
  const client = createClient('https://project.supabase.co', 'service-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch },
  });
  const graph = {
    isConfigured: jest.fn(() => configured),
    allMedia: jest.fn((max: number) => Promise.resolve(listed.slice(0, max))),
    mediaInsights: jest.fn(insights),
  };
  const service = new InstagramInsightsService(
    { getClient: () => client } as unknown as SupabaseService,
    graph as unknown as InstagramGraphService,
  );
  return { service, calls, graph };
}

const writes = (calls: Call[]) =>
  calls.filter((call) => call.method === 'POST');

describe('InstagramInsightsService', () => {
  const saved = process.env.INSTAGRAM_INSIGHTS;

  beforeEach(() => {
    delete process.env.INSTAGRAM_INSIGHTS;
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.INSTAGRAM_INSIGHTS;
    else process.env.INSTAGRAM_INSIGHTS = saved;
    jest.restoreAllMocks();
  });

  it('reads and stores the captures that are due, oldest post first', async () => {
    const { service, calls, graph } = setup({
      replies: [{ body: [{ media_id: READ.mediaId, capture: 'day7' }] }],
    });

    const run = await service.captureDue(NOW);

    expect(run).toEqual({
      checked: 2,
      left: 0,
      stored: [
        {
          mediaId: REEL.mediaId,
          capture: 'day7',
          metrics: { reach: 61, shares: 2 },
        },
        {
          mediaId: CAROUSEL.mediaId,
          capture: 'day2',
          metrics: { reach: 61, shares: 2 },
        },
      ],
    });
    expect(graph.mediaInsights.mock.calls).toEqual([
      [REEL.mediaId, REEL_METRICS],
      [CAROUSEL.mediaId, FEED_METRICS],
    ]);

    const [read] = calls;
    expect({ method: read.method, table: read.table }).toEqual({
      method: 'GET',
      table: 'social_media_post_insights',
    });
    expect(read.params.get('select')).toBe('media_id,capture');
    expect(read.params.get('platform')).toBe('eq.instagram');

    const stored = writes(calls);
    expect(stored).toHaveLength(2);
    expect(stored[1].params.get('on_conflict')).toBe(
      'platform,media_id,capture',
    );
    expect(stored[1].headers.get('Prefer')).toContain(
      'resolution=ignore-duplicates',
    );
    expect(stored[1].body).toEqual({
      platform: 'instagram',
      media_id: CAROUSEL.mediaId,
      media_product_type: 'FEED',
      media_type: 'CAROUSEL_ALBUM',
      permalink: CAROUSEL.permalink,
      published_at: CAROUSEL.timestamp,
      capture: 'day2',
      captured_at: NOW.toISOString(),
      metrics: { reach: 61, shares: 2 },
    });
  });

  it('stops at the first refusal while the token can’t read insights', async () => {
    const { service, calls, graph } = setup({
      insights: () => Promise.reject(NO_PERMISSION()),
    });

    const run = await service.captureDue(NOW);

    expect(run).toEqual({
      checked: 1,
      left: 0,
      stored: [],
      skipped: 'no-permission',
    });
    expect(graph.mediaInsights).toHaveBeenCalledTimes(1);
    expect(writes(calls)).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('instagram-insights.no-permission'),
    );
  });

  it('asks again for the basic metrics when Instagram refuses one', async () => {
    const { service, graph } = setup({
      listed: [REEL],
      insights: (_id, metrics) =>
        metrics === REEL_METRICS
          ? Promise.reject(
              apiError(
                '(#100) The Media Insights API does not support the reels_skip_rate metric for this media product type.',
                100,
              ),
            )
          : Promise.resolve({ reach: 48 }),
    });

    const run = await service.captureDue(NOW);

    expect(run.stored).toEqual([
      { mediaId: REEL.mediaId, capture: 'day7', metrics: { reach: 48 } },
    ]);
    expect(
      graph.mediaInsights.mock.calls.map(([, metrics]) => metrics),
    ).toEqual([REEL_METRICS, BASIC_METRICS]);
  });

  it('stores an empty capture for a post with too few viewers', async () => {
    const { service, calls } = setup({
      listed: [CAROUSEL],
      insights: () =>
        Promise.reject(
          apiError(
            '(#10) Not enough viewers for the media to show insights',
            10,
          ),
        ),
    });

    const run = await service.captureDue(NOW);

    expect(run.stored).toEqual([
      { mediaId: CAROUSEL.mediaId, capture: 'day2', metrics: {} },
    ]);
    expect((writes(calls)[0].body as { metrics: unknown }).metrics).toEqual({});
  });

  it('goes on to the next post when one read fails', async () => {
    const { service } = setup({
      insights: (mediaId) =>
        mediaId === REEL.mediaId
          ? Promise.reject(new InstagramApiError('HTTP 500', false))
          : Promise.resolve({ reach: 61 }),
    });

    const run = await service.captureDue(NOW);

    // The reel failed; the 20 December post (unread here) and the carousel
    // follow, oldest first.
    expect(run.checked).toBe(3);
    expect(run.stored.map((row) => row.mediaId)).toEqual([
      READ.mediaId,
      CAROUSEL.mediaId,
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('instagram-insights.read-failed'),
    );
  });

  it('reads at most its share of posts a run and leaves the rest', async () => {
    const listed = Array.from({ length: INSIGHTS_PER_RUN + 5 }, (_, i) =>
      media({
        mediaId: String(18000000000001000 + i),
        timestamp: new Date(Date.UTC(2026, 10, 1, 12, i)).toISOString(),
      }),
    );
    const { service, graph } = setup({ listed });

    const run = await service.captureDue(NOW);

    expect(run.checked).toBe(INSIGHTS_PER_RUN);
    expect(run.left).toBe(5);
    expect(graph.mediaInsights).toHaveBeenCalledTimes(INSIGHTS_PER_RUN);
  });

  it('does nothing before its migration, without asking Instagram', async () => {
    const { service, graph } = setup({ replies: [MISSING_TABLE] });

    await expect(service.captureDue(NOW)).resolves.toEqual({
      checked: 0,
      left: 0,
      stored: [],
      skipped: 'table-missing',
    });
    expect(graph.allMedia).not.toHaveBeenCalled();
  });

  it('does nothing while INSTAGRAM_INSIGHTS is off or without a token', async () => {
    process.env.INSTAGRAM_INSIGHTS = 'off';
    const off = setup();
    await expect(off.service.captureDue(NOW)).resolves.toMatchObject({
      skipped: 'off',
    });
    expect(off.calls).toEqual([]);

    delete process.env.INSTAGRAM_INSIGHTS;
    const unconfigured = setup({ configured: false });
    await expect(unconfigured.service.captureDue(NOW)).resolves.toMatchObject({
      skipped: 'not-configured',
    });
    expect(unconfigured.calls).toEqual([]);
  });

  it('lists the newest captures', async () => {
    const { service, calls } = setup({
      replies: [
        {
          body: [
            {
              media_id: CAROUSEL.mediaId,
              media_product_type: 'FEED',
              media_type: 'CAROUSEL_ALBUM',
              permalink: CAROUSEL.permalink,
              published_at: '2026-12-30T19:16:22+00:00',
              capture: 'day2',
              captured_at: '2027-01-02T04:20:00+00:00',
              metrics: { reach: 61 },
            },
          ],
        },
      ],
    });

    await expect(service.list(20)).resolves.toEqual([
      {
        mediaId: CAROUSEL.mediaId,
        mediaProductType: 'FEED',
        mediaType: 'CAROUSEL_ALBUM',
        permalink: CAROUSEL.permalink,
        publishedAt: '2026-12-30T19:16:22+00:00',
        capture: 'day2',
        capturedAt: '2027-01-02T04:20:00+00:00',
        metrics: { reach: 61 },
      },
    ]);
    expect(calls[0].params.get('limit')).toBe('20');
    expect(calls[0].params.get('order')).toBe('published_at.desc,capture.asc');
  });

  it('says when its table is missing', async () => {
    const { service } = setup({ replies: [MISSING_TABLE] });

    await expect(service.list(20)).rejects.toBeInstanceOf(
      InsightsTableMissingError,
    );
  });
});

describe('dueReads', () => {
  it('skips stories and posts without a time', () => {
    const due = dueReads(
      [
        media({ mediaProductType: 'STORY' }),
        media({ mediaId: '2', timestamp: null }),
        CAROUSEL,
      ],
      new Map(),
      NOW,
    );
    expect(due.map((read) => read.media.mediaId)).toEqual([CAROUSEL.mediaId]);
  });
});
