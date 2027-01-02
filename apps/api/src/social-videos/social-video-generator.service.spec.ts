/**
 * How a video is made from the events, the assets in R2 and the renderer:
 * the picks, the swaps for posters that won't download, the capybaras'
 * fallbacks, Instagram's music for reels and the library's licenses, the
 * captions and the stored files. The data, the assets, Instagram's music,
 * the renderer and R2 are fakes.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it, jest } from '@jest/globals';
import {
  GROUP_VENUE_TYPES,
  PostEvent,
} from '../instagram-posts/instagram-post-rules';
import { InstagramPostsDataService } from '../instagram-posts/instagram-posts-data.service';
import type { WeekPromotion } from '../instagram-posts/instagram-promotion-rules';
import { PublicationHistoryService } from '../instagram-posts/publication-history.service';
import { R2Service } from '../r2/r2.service';
import type { InstagramMusicPick } from './instagram-music';
import { InstagramMusicService } from './instagram-music.service';
import type { MascotAsset } from './mascot-library';
import { DEFAULT_STYLES, MusicPlatform, MusicTrack } from './music-library';
import {
  AssetLibrary,
  SocialVideoAssetsService,
} from './social-video-assets.service';
import { socialVideoConfig } from './social-video-config';
import { SocialVideoGeneratorService } from './social-video-generator.service';
import type { VideoRecord } from './social-video-history.service';
import type { RenderJob } from './render-worker';
import type { SocialVideoProps } from './video-props';
import { VideoRendererService } from './video-renderer.service';

const BUCKET = 'https://img.tulum-app.com/';

function event(
  overrides: Partial<PostEvent> & Pick<PostEvent, 'id'>,
): PostEvent {
  const group = overrides.group ?? 'culture';
  return {
    title: `Event ${overrides.id}`,
    startsAt: '2026-12-02T19:00:00Z',
    pictureUrl: `${BUCKET}event-images/${overrides.id}.webp`,
    venueId: `venue-${overrides.id}`,
    venueName: `Venue ${overrides.id}`,
    venueType: GROUP_VENUE_TYPES[group][0],
    group,
    instagramHandle: `handle.${overrides.id}`,
    guestCount: 0,
    tags: [],
    ownPicture: true,
    ...overrides,
  };
}

const TRACK: MusicTrack = {
  id: 'indie-1',
  file: 'indie-1.mp3',
  title: 'Indie One',
  artist: 'Band',
  license: {
    name: 'CC BY 4.0',
    commercialUse: true,
    attribution: 'Indie One by Band (CC BY 4.0)',
    platforms: ['instagram', 'tiktok'],
  },
  genres: ['indie', 'rock'],
  moods: ['upbeat'],
  bpm: 120,
  firstBeatSeconds: 0.2,
  energy: 0.7,
  durationSeconds: 15,
  highlightStartSeconds: 4,
  loudnessLufs: -10,
  regions: [],
  trending: false,
  default: false,
  disabled: false,
};

const INSTAGRAM_PICK: InstagramMusicPick = {
  audio: {
    audioId: '275636563365567',
    title: 'Vecherai Rado',
    artist: 'Azam Ali',
    durationMs: 229_000,
    coverUrl: 'https://scontent.example/cover.jpg',
    previewUrl: 'https://scontent.example/preview.m4a',
  },
  query: 'narodna',
  trending: false,
  profile: 'tavern',
  score: 2,
};

interface Options {
  events?: PostEvent[];
  missingPosters?: string[];
  library?: Partial<AssetLibrary> | 'unlisted';
  mascotDownloadFails?: boolean;
  /** The dances shipped with the API; none by default. */
  bundled?: MascotAsset[];
  env?: Record<string, string>;
  history?: VideoRecord[];
  /** What Instagram's music answers; it doesn't, by default. */
  instagramMusic?: { pick: InstagramMusicPick } | { error: string };
  platform?: MusicPlatform;
  /** The week's promotions in the history the posts share, for the venue limit. */
  weekPromotions?: WeekPromotion[];
}

function setup(options: Options = {}) {
  const events = options.events ?? [
    event({ id: 'a' }),
    event({ id: 'b' }),
    event({ id: 'c', ownPicture: false }),
    event({ id: 'd' }),
  ];
  const data = {
    fetchEvents: jest.fn(() => Promise.resolve(events)),
  } as unknown as InstagramPostsDataService;
  const library: AssetLibrary = {
    mascots: [],
    mascotOverrides: {},
    music: { tracks: [TRACK], styles: DEFAULT_STYLES, invalid: [] },
    musicFiles: new Map([
      ['indie-1.mp3', { key: 'x', size: 1, etag: 'e', lastModified: null }],
    ]),
    ...(options.library === 'unlisted' ? {} : options.library),
  };
  const trackFile = jest.fn(() =>
    Promise.resolve({ path: '/cache/t.mp3', publicPath: 'media/t.mp3' }),
  );
  const assets = {
    library: jest.fn(() =>
      options.library === 'unlisted'
        ? Promise.reject(new Error('R2 is down'))
        : Promise.resolve(library),
    ),
    poster: jest.fn((url: string, dir: string, name: string) =>
      Promise.resolve(
        options.missingPosters?.some((id) => url.includes(`/${id}.webp`))
          ? { error: 'HTTP 404' }
          : { path: `${dir}/${name}.jpg`, width: 800, height: 1000 },
      ),
    ),
    mascotFile: jest.fn((asset: MascotAsset) =>
      options.mascotDownloadFails
        ? Promise.reject(new Error(`${asset.key} is not in R2`))
        : Promise.resolve({
            path: '/cache/m.webm',
            publicPath: 'media/m.webm',
          }),
    ),
    trackFile,
    bundledMascots: jest.fn(() => Promise.resolve(options.bundled ?? [])),
  } as unknown as SocialVideoAssetsService;
  const jobs: RenderJob[] = [];
  const renderer = {
    render: jest.fn((job: Omit<RenderJob, 'cacheDir'>) => {
      jobs.push(job as RenderJob);
      // Leaves real files for the upload.
      const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
      fs.writeFileSync(job.videoPath, 'mp4');
      fs.writeFileSync(job.coverPath, 'jpg');
      return Promise.resolve({
        videoPath: job.videoPath,
        coverPath: job.coverPath,
        videoBytes: 3,
        durationSeconds: job.props.timeline.totalFrames / 30,
        bundled: false,
        bundleMs: 0,
        renderMs: 1000,
        workerMaxRssMb: 10,
        peakMemoryMb: null,
      });
    }),
  } as unknown as VideoRendererService;
  const uploads: string[] = [];
  const r2 = {
    extractKeyFromUrl: (url: string) =>
      url.startsWith(BUCKET) ? url.slice(BUCKET.length) : null,
    uploadBuffer: jest.fn((key: string) => {
      uploads.push(key);
      return Promise.resolve(`${BUCKET}${key}`);
    }),
  } as unknown as R2Service;

  const instagramMusic = {
    pick: jest.fn<
      (
        input: object,
      ) => Promise<{ pick: InstagramMusicPick } | { error: string }>
    >(() =>
      Promise.resolve(
        options.instagramMusic ?? {
          error: 'INSTAGRAM_ACCESS_TOKEN is not set',
        },
      ),
    ),
  };

  const generator = new SocialVideoGeneratorService(
    data,
    assets,
    renderer,
    r2,
    instagramMusic as unknown as InstagramMusicService,
    {
      weekPromotions: () => Promise.resolve(options.weekPromotions ?? []),
    } as unknown as PublicationHistoryService,
  );
  Object.assign(generator, { random: () => 0 });
  const { config } = socialVideoConfig(options.env ?? {});
  const generate = (dryRun = false) =>
    generator.generate({
      theme: 'culture',
      date: '2026-12-01',
      config,
      history: options.history ?? [],
      videoId: dryRun ? null : 'video-1',
      dryRun,
      platform: options.platform ?? 'instagram',
      now: new Date('2026-12-01T08:00:00Z'),
    });
  const props = (): SocialVideoProps => jobs[0].props;
  return { generate, jobs, props, uploads, data, instagramMusic, trackFile };
}

describe('SocialVideoGeneratorService', () => {
  it('leaves venues at their weekly limit out of a reel, but not out of a TikTok video', async () => {
    const weekPromotions: WeekPromotion[] = [1, 2, 3].map((n) => ({
      venueId: 'venue-a',
      channel: 'story',
      runKey: `story:2026-11-3${n % 2}T17:00:${n}`,
    }));

    const reel = await setup({ weekPromotions }).generate();
    const tiktok = await setup({
      weekPromotions,
      platform: 'tiktok',
    }).generate();

    expect(
      reel.outcome === 'rendered' && reel.video.events.map((e) => e.id),
    ).toEqual(['b', 'c', 'd']);
    expect(
      tiktok.outcome === 'rendered' && tiktok.video.events.map((e) => e.id),
    ).toEqual(['a', 'b', 'c', 'd']);
  });

  it('renders the picked events and stores the video in the temporary folder', async () => {
    const { generate, props, uploads, data } = setup();

    const result = await generate();

    expect(result.outcome).toBe('rendered');
    if (result.outcome !== 'rendered') return;
    // Events start an hour after 12:00, until the week ends.
    expect(
      (data.fetchEvents as jest.Mock).mock.calls[0].map((d) =>
        (d as Date).toISOString(),
      ),
    ).toEqual(['2026-12-01T12:00:00.000Z', '2026-12-06T23:00:00.000Z']);
    // In date order (all start together here, so by id).
    expect(props().events.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(uploads).toEqual([
      expect.stringMatching(/^social-media\/temp\/videos\/video-1-\w+\.mp4$/),
      expect.stringMatching(/^social-media\/temp\/covers\/video-1-\w+\.jpg$/),
    ]);
    expect(result.video.videoUrl).toBe(`${BUCKET}${uploads[0]}`);
    expect(result.video.events.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('speaks INSTAGRAM_LANGUAGE, Serbian unless it says otherwise', async () => {
    const serbian = setup();
    const result = await serbian.generate();

    expect(serbian.props()).toMatchObject({
      title: 'Koncerti i kultura ove nedelje',
      subtitle: '1–6. dec',
      picks: '4 događaja',
      cta: 'Pronađi događaje. Upoznaj nove ljude.',
    });
    expect(serbian.props().events[0]).toMatchObject({
      groupLabel: 'Koncerti i kultura',
      day: 'Sre 2. dec',
    });
    if (result.outcome !== 'rendered') throw new Error(result.outcome);
    // Venue tags are off unless INSTAGRAM_VENUE_TAGS says on.
    expect(result.video.captions.instagram).not.toContain('@handle.a');
    // The card before the outro says the caption's first line, the ask, in
    // six words or fewer: a send ask as "Pošalji ovo ekipi".
    const ask = result.video.captions.instagram.split('\n')[0];
    expect(serbian.props().ask).toBe(
      ask.startsWith('Sačuvaj') ? 'Sačuvaj za kasnije' : 'Pošalji ovo ekipi',
    );

    process.env.INSTAGRAM_LANGUAGE = 'EN';
    try {
      const english = setup();
      await english.generate();
      expect(english.props()).toMatchObject({
        title: 'Concerts & culture this week',
        subtitle: '1 – 6 Dec',
        picks: '4 picks',
      });
    } finally {
      delete process.env.INSTAGRAM_LANGUAGE;
    }
  });

  it('keeps each poster whole, with its own size', async () => {
    const { generate, props, jobs } = setup();

    await generate();

    expect(props().events[0].poster).toEqual({
      src: expect.stringMatching(/^jobs\/\w+\/poster-0\.jpg$/),
      width: 800,
      height: 1000,
    });
    // The posters are copied in for the render and removed after it.
    expect(jobs[0].temporary).toEqual([expect.stringMatching(/^jobs\/\w+$/)]);
  });

  it('swaps an event whose poster will not download', async () => {
    const { generate, props } = setup({
      env: { SOCIAL_VIDEO_MAX_EVENTS: '3' },
      missingPosters: ['a'],
    });

    await generate();

    expect(props().events.map((e) => e.id)).toEqual(['b', 'd', 'c']);
  });

  it('makes no video with too few events', async () => {
    const { generate, jobs } = setup({
      events: [event({ id: 'a' }), event({ id: 'b' })],
    });

    await expect(generate()).resolves.toEqual({
      outcome: 'too-few-events',
      eligible: 2,
      picked: 2,
    });
    expect(jobs).toHaveLength(0);
  });

  it('leaves out events an earlier video showed', async () => {
    const shown = {
      id: 'earlier',
      theme: 'week',
      videoDate: '2026-11-30',
      renderStatus: 'rendered',
      events: [{ id: 'a', title: 'Event a', venueId: 'venue-a' }],
      mascots: [],
      music: null,
      script: {},
    } as unknown as VideoRecord;
    const { generate, props } = setup({ history: [shown] });

    await generate();

    expect(props().events.map((e) => e.id)).not.toContain('a');
  });

  it('uses the still capybaras when no animation is in R2', async () => {
    const { generate, props } = setup();

    const result = await generate();

    expect(props().introMascot).toMatchObject({
      src: 'mascots/mascot-week.webp',
      format: 'still',
    });
    expect(props().events[0].mascot.src).toBe(
      'mascots/mascot-event-venue.webp',
    );
    if (result.outcome === 'rendered') {
      expect(result.video.mascots.every((m) => m.key === null)).toBe(true);
    }
  });

  it("uses an animation from R2 and falls back when it won't download", async () => {
    const disco: MascotAsset = {
      key: 'social-media/assets/mascots/event_venue/dance.webm',
      etag: 'e',
      category: 'event_venue',
      name: 'dance',
      format: 'webm',
    };
    const ok = setup({ library: { mascots: [disco] } });
    await ok.generate();
    expect(ok.props().events[0].mascot).toMatchObject({
      src: 'media/m.webm',
      format: 'webm',
    });
    expect(ok.jobs[0].files).toContainEqual({
      from: '/cache/m.webm',
      to: 'media/m.webm',
    });

    const failing = setup({
      library: { mascots: [disco] },
      mascotDownloadFails: true,
    });
    await failing.generate();
    expect(failing.props().events[0].mascot.format).toBe('still');
  });

  it('uses a bundled dance without downloading it, bottom centre', async () => {
    const dance: MascotAsset = {
      key: 'bundled/dances/air-guitar.webm',
      etag: null,
      category: 'event_venue',
      name: 'air-guitar',
      format: 'webm',
      publicPath: 'mascots/dances/air-guitar.webm',
      genres: ['rock'],
    };
    const { generate, props, jobs } = setup({ bundled: [dance] });

    const result = await generate();

    expect(props().events[0].mascot).toEqual({
      src: 'mascots/dances/air-guitar.webm',
      format: 'webm',
      height: 510,
      placement: 'center',
    });
    expect(jobs[0].files.some((f) => f.to.includes('air-guitar'))).toBe(false);
    if (result.outcome === 'rendered') {
      expect(result.video.mascots[1].key).toBe(
        'bundled/dances/air-guitar.webm',
      );
    }
  });

  it('adds the licensed track, beat-matched, looped and credited', async () => {
    const { generate, props } = setup();

    const result = await generate();

    expect(props().soundtrack).toMatchObject({
      src: 'media/t.mp3',
      volume: 0.63,
      loop: true,
    });
    expect(props().soundtrack!.startAtSeconds).toBeGreaterThanOrEqual(4);
    if (result.outcome !== 'rendered') return;
    expect(result.video.music).toMatchObject({
      source: 'library',
      trackId: 'indie-1',
      credit: 'Indie One by Band (CC BY 4.0)',
    });
    expect(result.video.captions.instagram).toContain('🎵 Indie One by Band');
    expect(result.video.captions.tiktok).toContain('🎵 Indie One by Band');
  });

  it("gives a reel a track from Instagram's library and renders the file silent", async () => {
    const earlier = {
      id: 'earlier',
      theme: 'week',
      videoDate: '2026-11-30',
      renderStatus: 'rendered',
      events: [],
      mascots: [],
      music: {
        source: 'instagram',
        instagram: { audioId: 'used-yesterday' },
      },
      script: {},
    } as unknown as VideoRecord;
    const { generate, props, instagramMusic, trackFile } = setup({
      events: ['a', 'b', 'c'].map((id) => event({ id, tags: ['Jazz večer'] })),
      instagramMusic: { pick: INSTAGRAM_PICK },
      history: [earlier],
    });

    const result = await generate();

    expect(props().soundtrack).toBeNull();
    expect(trackFile).not.toHaveBeenCalled();
    expect(instagramMusic.pick).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: 'event_venue',
        extraSearches: ['jazz'],
        recentAudioIds: ['used-yesterday'],
        // Three events make a 17-second video.
        minSeconds: 18,
      }),
    );
    if (result.outcome !== 'rendered') return;
    expect(result.video.music).toMatchObject({
      source: 'instagram',
      trackId: 'instagram:275636563365567',
      title: 'Vecherai Rado',
      artist: 'Azam Ali',
      credit: null,
      instagram: {
        audioId: '275636563365567',
        query: 'narodna',
        trending: false,
        previewUrl: 'https://scontent.example/preview.m4a',
      },
    });
    expect(result.video.music.tiktokHint).toBeUndefined();
    expect(result.video.captions.instagram).not.toContain('🎵');
  });

  it("puts a library track in a reel's file when Instagram's music doesn't answer, or is off", async () => {
    const unanswered = setup();
    await unanswered.generate();
    expect(unanswered.instagramMusic.pick).toHaveBeenCalled();
    expect(unanswered.props().soundtrack?.src).toBe('media/t.mp3');

    const off = setup({ env: { SOCIAL_VIDEO_INSTAGRAM_MUSIC: 'false' } });
    await off.generate();
    expect(off.instagramMusic.pick).not.toHaveBeenCalled();
    expect(off.props().soundtrack?.src).toBe('media/t.mp3');
  });

  it("never asks Instagram for a TikTok video's music, and says which sound to add", async () => {
    const { generate, props, instagramMusic } = setup({
      platform: 'tiktok',
      library: {
        music: { tracks: [], styles: DEFAULT_STYLES, invalid: [] },
      },
    });

    const result = await generate();

    expect(instagramMusic.pick).not.toHaveBeenCalled();
    expect(props().soundtrack).toBeNull();
    if (result.outcome !== 'rendered') return;
    expect(result.video.music.source).toBe('none');
    expect(result.video.music.tiktokHint).toMatch(
      /^Add a sound in the TikTok app from its Commercial Music Library: indie, rock, pop/,
    );
  });

  it('is silent when the only track is not licensed for the platform', async () => {
    const tiktokOnly = {
      ...TRACK,
      license: { ...TRACK.license, platforms: ['tiktok' as const] },
    };
    const { generate, props } = setup({
      library: {
        music: { tracks: [tiktokOnly], styles: DEFAULT_STYLES, invalid: [] },
      },
    });

    const result = await generate();

    expect(props().soundtrack).toBeNull();
    if (result.outcome === 'rendered') {
      expect(result.video.music.source).toBe('none');
      expect(result.video.captions.instagram).not.toContain('🎵');
    }
  });

  it('still renders, silent and with still capybaras, when R2 cannot be listed', async () => {
    const { generate, props } = setup({ library: 'unlisted' });

    const result = await generate();

    expect(result.outcome).toBe('rendered');
    expect(props().soundtrack).toBeNull();
    expect(props().introMascot.format).toBe('still');
  });

  it("stores a dry run as the day's preview and renders it as one", async () => {
    const { generate, uploads, jobs } = setup();

    await generate(true);

    expect(uploads).toEqual([
      'social-media/temp/previews/2026-12-01-culture.mp4',
      'social-media/temp/previews/2026-12-01-culture.jpg',
    ]);
    expect(jobs[0].production).toBe(false);
  });

  it('removes its local files after the render', async () => {
    const { generate, jobs } = setup();

    await generate();

    expect(existsSync(jobs[0].videoPath)).toBe(false);
  });
});
