/**
 * The requests SocialVideoHistoryService sends to PostgREST: the atomic
 * claim of a day's video, the compare-and-set updates and the reads. A real
 * supabase-js client talks to a stubbed fetch, so nothing reaches Supabase.
 */
import { describe, expect, it } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import {
  SocialVideoHistoryMissingError,
  SocialVideoHistoryService,
} from './social-video-history.service';

interface Call {
  method: string;
  table: string;
  params: URLSearchParams;
  body: unknown;
  prefer: string | null;
}

const VIDEO_ROW = {
  id: 'video-1',
  video_key: 'video:2026-12-01',
  theme: 'culture',
  video_date: '2026-12-01',
  template: 'pop',
  script: null,
  event_ids: null,
  events: null,
  mascots: null,
  music: null,
  render_status: 'rendering',
  render_attempts: 1,
  render_error: null,
  render_started_at: '2026-12-01T08:00:00+00:00',
  rendered_at: null,
  render_ms: null,
  next_attempt_at: null,
  video_object_key: null,
  cover_object_key: null,
  video_bytes: '7000000',
  duration_seconds: '18.50',
  cleanup_status: 'retained',
  cleanup_attempts: 0,
  cleanup_error: null,
  assets_deleted_at: null,
  created_at: '2026-12-01T08:00:00+00:00',
  social_media_video_publications: [],
};

function setup(reply: unknown = [], status = 200) {
  const calls: Call[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const headers = new Headers(init?.headers);
    calls.push({
      method: init?.method ?? 'GET',
      table: url.pathname.split('/').pop() ?? '',
      params: url.searchParams,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      prefer: headers.get('Prefer'),
    });
    return Promise.resolve(
      new Response(JSON.stringify(reply), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };
  const client = createClient('https://project.supabase.co', 'service-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch },
  });
  const service = new SocialVideoHistoryService({
    getClient: () => client,
  } as unknown as SupabaseService);
  return { service, calls };
}

describe('SocialVideoHistoryService', () => {
  it("claims a day's video atomically, skipping a key that exists", async () => {
    const { service, calls } = setup([VIDEO_ROW]);

    const video = await service.claimVideo({
      videoKey: 'video:2026-12-01',
      theme: 'culture',
      videoDate: '2026-12-01',
      template: 'pop',
      now: new Date('2026-12-01T08:00:00Z'),
    });

    expect(calls[0]).toMatchObject({
      method: 'POST',
      table: 'social_media_videos',
    });
    expect(calls[0].params.get('on_conflict')).toBe('video_key');
    expect(calls[0].prefer).toContain('resolution=ignore-duplicates');
    expect(calls[0].body).toMatchObject({
      video_key: 'video:2026-12-01',
      render_status: 'rendering',
      render_attempts: 1,
    });
    expect(video).toMatchObject({
      id: 'video-1',
      renderStatus: 'rendering',
      eventIds: [],
      videoBytes: 7_000_000,
      durationSeconds: 18.5,
      publications: [],
    });
  });

  it('returns null when another run claimed the day first', async () => {
    const { service } = setup([]);

    await expect(
      service.claimVideo({
        videoKey: 'video:2026-12-01',
        theme: 'culture',
        videoDate: '2026-12-01',
        template: 'pop',
        now: new Date(),
      }),
    ).resolves.toBeNull();
  });

  it('updates a video only from the statuses it names', async () => {
    const { service, calls } = setup([{ id: 'video-1' }]);

    await expect(
      service.updateVideo(
        'video-1',
        { render_status: 'rendered', render_error: 'x'.repeat(2000) },
        { render: ['rendering'], cleanup: ['retained'] },
      ),
    ).resolves.toBe(true);

    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].params.get('id')).toBe('eq.video-1');
    expect(calls[0].params.get('render_status')).toBe('in.(rendering)');
    expect(calls[0].params.get('cleanup_status')).toBe('in.(retained)');
    expect(
      (calls[0].body as { render_error: string }).render_error,
    ).toHaveLength(500);
  });

  it('reports a compare-and-set that changed nothing', async () => {
    const { service, calls } = setup([]);

    await expect(
      service.updatePublication('pub-1', ['ready'], { status: 'publishing' }),
    ).resolves.toBe(false);
    expect(calls[0].params.get('status')).toBe('in.(ready)');
  });

  it("adds a video's publications once per platform", async () => {
    const { service, calls } = setup([]);

    await service.addPublications('video-1', [
      {
        platform: 'instagram',
        mode: 'api',
        status: 'awaiting_approval',
        caption: 'c',
        publishAfter: new Date('2026-12-01T11:00:00Z'),
      },
    ]);

    expect(calls[0].table).toBe('social_media_video_publications');
    expect(calls[0].params.get('on_conflict')).toBe('video_id,platform');
    expect(calls[0].prefer).toContain('resolution=ignore-duplicates');
  });

  it('reads the open publications and the videos with files', async () => {
    const { service, calls } = setup([]);

    await service.openPublications();
    await service.videosWithFiles();

    expect(calls[0].params.get('status')).toBe(
      'not.in.("published","abandoned")',
    );
    expect(calls[1].params.get('or')).toBe(
      '(video_object_key.not.is.null,cover_object_key.not.is.null)',
    );
  });

  it('says the migration is missing when the table is', async () => {
    const { service } = setup(
      {
        code: 'PGRST205',
        message: "Could not find the table 'public.social_media_videos'",
      },
      404,
    );

    await expect(service.check()).rejects.toBeInstanceOf(
      SocialVideoHistoryMissingError,
    );
  });
});
