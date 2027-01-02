/**
 * The requests PublicationHistoryService sends to PostgREST and how it reads
 * the answers. A real supabase-js client talks to a stubbed fetch, so
 * nothing reaches Supabase.
 */
import { describe, expect, it } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import {
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';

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
  headers?: Record<string, string>;
}

const FROM = new Date('2026-11-27T10:00:00.000Z');
const UNTIL = new Date('2026-11-29T09:00:00.000Z');
const RUN_KEY = 'story:2026-11-27T10:00:mih3k2';

/* Before 20261230203512_social_media_publications_channels.sql: a read
 * naming the column, and a write sending it. */
const MISSING_COLUMN: Reply = {
  status: 400,
  body: {
    code: '42703',
    message: 'column social_media_publications.channel does not exist',
  },
};
const MISSING_COLUMN_WRITE: Reply = {
  status: 400,
  body: {
    code: 'PGRST204',
    message:
      "Could not find the 'channel' column of 'social_media_publications' in the schema cache",
  },
};

const MISSING_TABLE: Reply = {
  status: 404,
  body: {
    code: 'PGRST205',
    message:
      "Could not find the table 'public.social_media_publications' in the schema cache",
  },
};

/* Answers each request with the next reply, or an empty list. */
function setup(replies: Reply[] = []) {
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
      new Response(
        init?.method === 'HEAD' ? null : JSON.stringify(reply.body ?? []),
        {
          status: reply.status ?? 200,
          headers: { 'Content-Type': 'application/json', ...reply.headers },
        },
      ),
    );
  };

  const client = createClient('https://project.supabase.co', 'service-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch },
  });
  const service = new PublicationHistoryService({
    getClient: () => client,
  } as unknown as SupabaseService);
  // No waiting between a write's tries.
  Object.assign(service, { sleep: () => Promise.resolve() });
  return { service, calls };
}

const ROW = {
  event_id: 'e1',
  format: 'story',
  channel: 'story',
  status: 'published',
  run_key: RUN_KEY,
  created_at: '2026-11-27T09:01:00+00:00',
  events: { title: 'Jazz night', venue_id: 'v1' },
};

describe('PublicationHistoryService', () => {
  it('reads the promoted events that start in a window', async () => {
    const { service, calls } = setup([{ body: [ROW] }]);

    await expect(service.promotedEvents(FROM, UNTIL)).resolves.toEqual([
      {
        eventId: 'e1',
        title: 'Jazz night',
        venueId: 'v1',
        format: 'story',
        channel: 'story',
        status: 'published',
        runKey: RUN_KEY,
        createdAt: '2026-11-27T09:01:00+00:00',
      },
    ]);
    const { method, table, params } = calls[0];
    expect({ method, table }).toEqual({
      method: 'GET',
      table: 'social_media_publications',
    });
    expect(params.get('select')).toContain('channel');
    expect(params.get('select')).toContain('events!inner(title,venue_id)');
    expect(params.get('platform')).toBe('eq.instagram');
    expect(params.getAll('events.start_date_time')).toEqual([
      'gte.2026-11-27T10:00:00.000Z',
      'lt.2026-11-29T09:00:00.000Z',
    ]);
  });

  it("reads the last day's stories, newest first", async () => {
    const { service, calls } = setup([{ body: [ROW] }]);

    await service.storiesSince(FROM);

    expect(calls[0].params.get('format')).toBe('eq.story');
    expect(calls[0].params.get('created_at')).toBe(
      'gte.2026-11-27T10:00:00.000Z',
    );
    expect(calls[0].params.get('order')).toBe('created_at.desc');
  });

  it('tells whether a run of a slot got as far as claiming events', async () => {
    const { service, calls } = setup([
      { headers: { 'Content-Range': '*/2' } },
      { headers: { 'Content-Range': '*/0' } },
    ]);

    await expect(service.hasRun('story:2026-11-27T10:00:')).resolves.toBe(true);
    await expect(service.hasRun('story:2026-11-27T15:00:')).resolves.toBe(
      false,
    );
    expect(calls[0].method).toBe('HEAD');
    expect(calls[0].params.get('run_key')).toBe(
      'like.story:2026-11-27T10:00:%',
    );
  });

  it('reads a row from before the channels as out of every channel', async () => {
    const legacy: Partial<typeof ROW> = { ...ROW };
    delete legacy.channel;
    const { service, calls } = setup([MISSING_COLUMN, { body: [legacy] }]);

    const [row] = await service.promotedEvents(FROM, UNTIL);

    expect(row.channel).toBeNull();
    expect(calls[1].params.get('select')).not.toContain('channel');
  });

  it("reads the week's promotions with their venues, Monday to Monday in Belgrade", async () => {
    const { service, calls } = setup([{ body: [ROW] }]);

    // Sunday 3 January 2027, 23:30 in Belgrade: still the week of 28 December.
    await expect(
      service.weekPromotions(new Date('2027-01-03T22:30:00Z')),
    ).resolves.toEqual([{ venueId: 'v1', channel: 'story', runKey: RUN_KEY }]);
    expect(calls[0].params.getAll('created_at')).toEqual([
      'gte.2026-12-27T23:00:00.000Z',
      'lt.2027-01-03T23:00:00.000Z',
    ]);
  });

  it('claims events in a channel and week with one insert that skips those claimed before', async () => {
    const { service, calls } = setup([
      { status: 201, body: [{ event_id: 'e1' }] },
    ]);

    const claimed = await service.claim(
      ['e1', 'e2'],
      'story',
      RUN_KEY,
      new Date('2026-11-27T09:00:00Z'),
    );

    // e2 had a story this week already.
    expect(claimed).toEqual(new Set(['e1']));
    const { method, params, headers, body } = calls[0];
    expect(method).toBe('POST');
    expect(params.get('on_conflict')).toBe(
      'event_id,platform,channel,week_start',
    );
    expect(headers.get('Prefer')).toContain('resolution=ignore-duplicates');
    expect(headers.get('Prefer')).toContain('return=representation');
    const row = (eventId: string) => ({
      event_id: eventId,
      platform: 'instagram',
      format: 'story',
      channel: 'story',
      week_start: '2026-11-23',
      status: 'publishing',
      run_key: RUN_KEY,
    });
    expect(body).toEqual([row('e1'), row('e2')]);
  });

  it("claims the overview's events as feed posts", async () => {
    const { service, calls } = setup([{ status: 201, body: [] }]);

    await service.claim(['e1'], 'overview', 'feed:2026-11-30:week:x');

    expect(calls[0].body).toEqual([
      expect.objectContaining({ format: 'feed', channel: 'overview' }),
    ]);
  });

  it('claims once per event, as before, until the channels are there', async () => {
    const { service, calls } = setup([
      MISSING_COLUMN_WRITE,
      { status: 201, body: [{ event_id: 'e1' }] },
    ]);

    await expect(service.claim(['e1'], 'feed', RUN_KEY)).resolves.toEqual(
      new Set(['e1']),
    );
    expect(calls).toHaveLength(2);
    expect(calls[1].params.get('on_conflict')).toBe('event_id,platform');
    expect(calls[1].body).toEqual([
      {
        event_id: 'e1',
        platform: 'instagram',
        format: 'feed',
        status: 'publishing',
        run_key: RUN_KEY,
      },
    ]);
  });

  it("records a reel's events once it is up, or without its media when it may be", async () => {
    const { service, calls } = setup([{ status: 201 }, { status: 201 }]);
    const now = new Date('2026-12-01T11:12:00Z');

    await service.recordReel(
      ['e1'],
      'video:2026-12-01:instagram:1',
      { mediaId: '1790', permalink: 'https://www.instagram.com/reel/x/' },
      now,
    );
    await service.recordReel(['e2'], 'video:2026-12-01:instagram:2', null, now);

    expect(calls[0].params.get('on_conflict')).toBe(
      'event_id,platform,channel,week_start',
    );
    expect(calls[0].body).toEqual([
      {
        event_id: 'e1',
        platform: 'instagram',
        format: 'reel',
        channel: 'reel',
        week_start: '2026-11-30',
        run_key: 'video:2026-12-01:instagram:1',
        status: 'published',
        media_id: '1790',
        permalink: 'https://www.instagram.com/reel/x/',
        published_at: '2026-12-01T11:12:00.000Z',
      },
    ]);
    expect(calls[1].body).toEqual([
      expect.objectContaining({ event_id: 'e2', status: 'unknown' }),
    ]);
    expect(calls[1].body).toEqual([
      expect.not.objectContaining({ media_id: expect.anything() }),
    ]);
  });

  it('records no reel before the channels are there', async () => {
    const { service, calls } = setup([MISSING_COLUMN_WRITE]);

    await service.recordReel(['e1'], 'video:x:instagram:1', null);

    expect(calls).toHaveLength(1);
  });

  it("marks only the run's own claims published, with the media", async () => {
    const { service, calls } = setup();

    await service.markPublished(
      ['e1'],
      RUN_KEY,
      { mediaId: '1789', permalink: 'https://www.instagram.com/stories/x/1/' },
      new Date('2026-11-27T09:02:00Z'),
    );

    const { method, params, body } = calls[0];
    expect(method).toBe('PATCH');
    expect(params.get('run_key')).toBe(`eq.${RUN_KEY}`);
    expect(params.get('status')).toBe('eq.publishing');
    expect(params.get('event_id')).toBe('in.(e1)');
    expect(body).toEqual({
      status: 'published',
      media_id: '1789',
      permalink: 'https://www.instagram.com/stories/x/1/',
      published_at: '2026-11-27T09:02:00.000Z',
    });
  });

  it('keeps a maybe-published claim as unknown, and deletes a failed one', async () => {
    const { service, calls } = setup();

    await service.markUnknown(['e1'], RUN_KEY, 'x'.repeat(2_000));
    await service.release(['e2'], RUN_KEY);

    expect(calls[0].body).toEqual({
      status: 'unknown',
      error: 'x'.repeat(500),
    });
    expect(calls[1].method).toBe('DELETE');
    expect(calls[1].params.get('event_id')).toBe('in.(e2)');
    expect(calls[1].params.get('status')).toBe('eq.publishing');
  });

  it('tries a write again when it fails', async () => {
    const { service, calls } = setup([
      { status: 503, body: { message: 'Service Unavailable' } },
      { status: 503, body: { message: 'Service Unavailable' } },
    ]);

    await service.release(['e1'], RUN_KEY);

    expect(calls).toHaveLength(3);
  });

  it('says when the table is missing: its migration is not applied', async () => {
    const { service, calls } = setup([MISSING_TABLE, MISSING_TABLE]);

    await expect(service.promotedEvents(FROM, UNTIL)).rejects.toBeInstanceOf(
      PublicationHistoryMissingError,
    );
    // Not tried again: the table won't appear between tries.
    await expect(service.release(['e1'], RUN_KEY)).rejects.toBeInstanceOf(
      PublicationHistoryMissingError,
    );
    expect(calls).toHaveLength(2);
  });

  it('asks nothing for no events', async () => {
    const { service, calls } = setup();

    await expect(service.claim([], 'feed', RUN_KEY)).resolves.toEqual(
      new Set(),
    );
    await service.markPublished([], RUN_KEY, { mediaId: '1', permalink: null });
    await service.release([], RUN_KEY);
    expect(calls).toHaveLength(0);
  });
});
