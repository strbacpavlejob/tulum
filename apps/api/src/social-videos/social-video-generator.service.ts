import { mkdir, readFile, rm } from 'node:fs/promises';
import * as path from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { COPY, instagramLanguage } from '../instagram-posts/instagram-copy';
import {
  formatTime,
  PostEvent,
  slideText,
  venueTagsEnabled,
} from '../instagram-posts/instagram-post-rules';
import { MIN_LEAD_MINUTES } from '../instagram-posts/instagram-story-rules';
import { InstagramPostsDataService } from '../instagram-posts/instagram-posts-data.service';
import {
  belowVenueLimit,
  venuePromotionCounts,
  venueWeeklyLimit,
  WeekPromotion,
} from '../instagram-posts/instagram-promotion-rules';
import {
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from '../instagram-posts/publication-history.service';
import { R2Service } from '../r2/r2.service';
import {
  addCalendarDays,
  normalizeText,
} from '../scrape/shared/scraper.helpers';
import { genreSearches } from './instagram-music';
import { InstagramMusicService } from './instagram-music.service';
import {
  MascotScene,
  mascotVariations,
  pickMascots,
  videoMascot,
} from './mascot-library';
import {
  DEFAULT_STYLES,
  manualSoundHint,
  MusicChoice,
  MusicPlatform,
  musicProfile,
  pickTrack,
  tagGenres,
  TrendingSound,
  trackVolume,
} from './music-library';
import {
  AssetLibrary,
  SocialVideoAssetsService,
} from './social-video-assets.service';
import { SocialVideoConfig } from './social-video-config';
import type {
  VideoEventSnapshot,
  VideoMascotRecord,
  VideoMusicRecord,
  VideoRecord,
} from './social-video-history.service';
import {
  buildReelCaption,
  buildTikTokCaption,
  CaptionEvent,
  ctaOptions,
  pickTemplate,
  pickVariation,
  pickVideoEvents,
  reelAsk,
  sceneDay,
  ShownVideo,
  themeEvents,
  titleOptions,
  videoSubtitle,
  VideoWindow,
  videoWindow,
  withoutShownEvents,
} from './social-video-rules';
import type {
  SocialVideoProps,
  VideoEventScene,
  VideoMascot,
  VideoSoundtrack,
  VideoTheme,
} from './video-props';
import {
  RenderProgress,
  VIDEO_CACHE_DIR,
  VideoRendererService,
} from './video-renderer.service';
import { videoTimeline } from './video-timeline';

/*
 * Makes one video: picks its events, capybaras and music, renders it in the
 * worker and stores the MP4 and its cover in R2's temporary folder, where
 * the platforms fetch them. A reel's music is a track from Instagram's
 * library, which Instagram adds when it publishes it, so its file is
 * silent; a TikTok video's file carries a licensed track, if the library
 * has one. It writes nothing to the history: the caller records what it
 * returns. Rules are in social-video-rules.ts and docs/social-videos.md.
 */

export interface GenerateInput {
  theme: VideoTheme;
  /** The Belgrade date the video is for. */
  date: string;
  config: SocialVideoConfig;
  /** Earlier videos, newest first; empty without the history. */
  history: VideoRecord[];
  /** The video's row, for its file names; null for a dry run. */
  videoId: string | null;
  dryRun: boolean;
  /** Where the video goes: a reel (and a reel's preview) or a TikTok post. */
  platform: MusicPlatform;
  /** Trending sounds for the manual TikTok hint, if the refresh found any. */
  trending?: TrendingSound[];
  now?: Date;
  /** Told how the render gets on, as well as the logs. */
  onProgress?: RenderProgress;
}

export interface RenderedVideo {
  template: SocialVideoProps['template'];
  script: { title: string; subtitle: string; cta: string };
  events: VideoEventSnapshot[];
  mascots: VideoMascotRecord[];
  music: VideoMusicRecord;
  captions: { instagram: string; tiktok: string };
  window: VideoWindow;
  videoObjectKey: string;
  coverObjectKey: string;
  videoUrl: string;
  coverUrl: string;
  videoBytes: number;
  durationSeconds: number;
  renderMs: number;
  peakMemoryMb: number | null;
}

export type GenerateResult =
  | { outcome: 'rendered'; video: RenderedVideo }
  | { outcome: 'too-few-events'; eligible: number; picked: number };

interface Chosen {
  event: PostEvent;
  poster: { path: string; width: number; height: number };
}

/* How many times events whose poster won't download are swapped. */
const PICK_ROUNDS = 3;

/* The last day's videos' venues come last in the picks. */
const RECENT_VENUE_DAYS = 1;

/* The capybaras of the last five videos are avoided. */
const RECENT_MASCOT_VIDEOS = 5;

const EMPTY_LIBRARY_ERROR = 'the assets could not be listed';

@Injectable()
export class SocialVideoGeneratorService {
  private readonly logger = new Logger(SocialVideoGeneratorService.name);

  /* The picks' chance; the specs replace it. */
  private random: () => number = Math.random;

  constructor(
    private readonly data: InstagramPostsDataService,
    private readonly assets: SocialVideoAssetsService,
    private readonly renderer: VideoRendererService,
    private readonly r2Service: R2Service,
    private readonly instagramMusic: InstagramMusicService,
    private readonly promotions: PublicationHistoryService,
  ) {}

  /**
   * The events a video for `date` could show now, before it picks. A reel
   * leaves out the venues at their weekly limit
   * (INSTAGRAM_VENUE_WEEKLY_LIMIT, instagram-promotion-rules.ts); a TikTok
   * video picks as it always has.
   */
  async candidates(
    theme: VideoTheme,
    date: string,
    config: SocialVideoConfig,
    history: VideoRecord[],
    videoId: string | null = null,
    now = new Date(),
    platform: MusicPlatform = 'instagram',
  ): Promise<{ window: VideoWindow; events: PostEvent[] }> {
    const scheduled = videoWindow(theme, date, config.publishAt);
    // A video made after its time goes out at once: its events start an
    // hour from now at the earliest.
    const window = {
      ...scheduled,
      from: new Date(
        Math.max(
          scheduled.from.getTime(),
          now.getTime() + MIN_LEAD_MINUTES * 60_000,
        ),
      ),
    };
    const [events, week] = await Promise.all([
      this.data.fetchEvents(window.from, window.until),
      platform === 'instagram' ? this.weekPromotions(now) : Promise.resolve([]),
    ]);
    const stored = belowVenueLimit(
      events.filter(
        (event) => this.r2Service.extractKeyFromUrl(event.pictureUrl) !== null,
      ),
      venuePromotionCounts(week),
      venueWeeklyLimit(process.env.INSTAGRAM_VENUE_WEEKLY_LIMIT),
    );
    const shown: ShownVideo[] = history
      .filter(
        (video) =>
          video.id !== videoId &&
          (video.renderStatus === 'rendered' ||
            video.renderStatus === 'rendering'),
      )
      .map((video) => ({ theme: video.theme, events: video.events }));
    return {
      window,
      events: withoutShownEvents(
        themeEvents(stored, theme),
        shown,
        theme,
        config.reminderThemes,
      ),
    };
  }

  /* The week's promotions, for the venue limit; none without the history
   * (the reels went out without it before). */
  private async weekPromotions(now: Date): Promise<WeekPromotion[]> {
    try {
      return await this.promotions.weekPromotions(now);
    } catch (error) {
      if (!(error instanceof PublicationHistoryMissingError)) throw error;
      return [];
    }
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const { theme, date, config, history, dryRun } = input;
    // The reels speak the posts' language, and so do their TikTok copies.
    const language = instagramLanguage();
    const runId = Date.now().toString(36);
    const jobDir = path.join(VIDEO_CACHE_DIR, 'jobs', runId);
    await mkdir(jobDir, { recursive: true });
    try {
      const { window, events } = await this.candidates(
        theme,
        date,
        config,
        history,
        input.videoId,
        input.now,
        input.platform,
      );
      const recentVenueIds = new Set(
        history
          .filter(
            (v) => v.videoDate >= addCalendarDays(date, -RECENT_VENUE_DAYS),
          )
          .flatMap((v) => v.events.map((e) => e.venueId)),
      );
      const chosen = await this.pickWithPosters(
        events,
        config.maxEvents,
        recentVenueIds,
        jobDir,
      );
      if (chosen.length < config.minEvents) {
        this.log('log', 'too-few-events', {
          theme,
          date,
          eligible: events.length,
          picked: chosen.length,
          min: config.minEvents,
        });
        return {
          outcome: 'too-few-events',
          eligible: events.length,
          picked: chosen.length,
        };
      }

      const library = await this.assets
        .library(config.assetsPrefix)
        .catch((error: unknown) => {
          this.log('warn', 'assets-unlisted', { error: message(error) });
          return null;
        });
      const files: { from: string; to: string }[] = [];
      const slots: MascotScene[] = [
        { scene: 'intro' },
        ...chosen.map(({ event }) => ({
          scene: 'event' as const,
          venueType: event.venueType,
          genres: tagGenres(event.tags ?? []),
        })),
        { scene: 'outro' },
      ];
      const mascots = await this.mascots(
        slots,
        library,
        config,
        history,
        files,
      );
      const music = await this.music({
        theme,
        chosen,
        library,
        config,
        history,
        platform: input.platform,
        files,
        trending: input.trending,
        // Without a track's beats the scenes keep their own lengths.
        videoSeconds:
          videoTimeline(chosen.length, config.fps, null, 0).timeline
            .totalFrames / config.fps,
      });

      const previous = history.find((v) => v.theme === theme)?.script.title;
      const script = {
        title: pickVariation(
          titleOptions(theme, language),
          previous,
          this.random,
        ),
        subtitle: videoSubtitle(theme, window, language),
        cta: pickVariation(
          ctaOptions(language),
          history[0]?.script.cta,
          this.random,
        ),
      };
      const posterDir = `jobs/${runId}`;
      const scenes: VideoEventScene[] = chosen.map(({ event, poster }, i) => {
        files.push({ from: poster.path, to: `${posterDir}/poster-${i}.jpg` });
        return {
          id: event.id,
          title: slideText(event.title),
          venue: slideText(event.venueName),
          venueType: event.venueType,
          group: event.group,
          groupLabel: COPY[language].groups[event.group],
          day: sceneDay(theme, event.startsAt, window.publishAt, language),
          time: formatTime(event.startsAt),
          poster: {
            src: `${posterDir}/poster-${i}.jpg`,
            width: poster.width,
            height: poster.height,
          },
          mascot: mascots.props[i + 1],
        };
      });

      const timed = videoTimeline(
        scenes.length,
        config.fps,
        music.track?.bpm && music.track.firstBeatSeconds !== null
          ? {
              bpm: music.track.bpm,
              firstBeatSeconds: music.track.firstBeatSeconds,
            }
          : null,
        music.track?.highlightStartSeconds ?? 0,
      );
      const props: SocialVideoProps = {
        width: config.width,
        height: config.height,
        template: pickTemplate(theme, date, config.templates),
        theme,
        title: script.title,
        subtitle: script.subtitle,
        picks: COPY[language].picks(scenes.length),
        ask: slideText(reelAsk(theme, date, language)),
        cta: script.cta,
        link: 'tulum-app.com',
        introMascot: mascots.props[0],
        outroMascot: mascots.props[mascots.props.length - 1],
        events: scenes,
        soundtrack: music.soundtrack(
          timed.musicStartSeconds,
          timed.timeline.totalFrames / config.fps,
        ),
        timeline: timed.timeline,
      };

      const result = await this.renderer.render(
        {
          files,
          temporary: [posterDir],
          props,
          videoPath: path.join(jobDir, 'video.mp4'),
          coverPath: path.join(jobDir, 'cover.jpg'),
          coverFrame: Math.round(timed.timeline.introFrames * 0.8),
          concurrency: config.renderConcurrency,
          timeoutMs: config.renderTimeoutMs,
          licenseKey: config.remotionLicenseKey,
          production: !dryRun,
          gl: config.chromiumGl,
          parallelEncoding: config.parallelEncoding,
        },
        this.progressLogger(theme, date, input.onProgress),
      );

      const name = dryRun
        ? `previews/${date}-${theme}`
        : `${input.videoId ?? 'video'}-${runId}`;
      const videoObjectKey = `${config.tempPrefix}${dryRun ? '' : 'videos/'}${name}.mp4`;
      const coverObjectKey = `${config.tempPrefix}${dryRun ? '' : 'covers/'}${name}.jpg`;
      const videoUrl = await this.r2Service.uploadBuffer(
        videoObjectKey,
        await readFile(result.videoPath),
        'video/mp4',
      );
      const coverUrl = await this.r2Service.uploadBuffer(
        coverObjectKey,
        await readFile(result.coverPath),
        'image/jpeg',
      );

      const captionEvents: CaptionEvent[] = chosen.map(({ event }, i) => ({
        title: event.title,
        venueName: event.venueName,
        instagramHandle: event.instagramHandle,
        group: event.group,
        day: scenes[i].day,
      }));
      const credit = music.record.credit ?? null;
      const video: RenderedVideo = {
        template: props.template,
        script,
        events: chosen.map(({ event }) => ({
          id: event.id,
          title: event.title,
          venueId: event.venueId,
          venue: event.venueName,
          venueType: event.venueType,
          startsAt: event.startsAt,
        })),
        mascots: mascots.records,
        music: music.record,
        captions: {
          instagram: buildReelCaption(
            theme,
            date,
            script.subtitle,
            captionEvents,
            credit,
            language,
            venueTagsEnabled(process.env.INSTAGRAM_VENUE_TAGS),
          ),
          tiktok: buildTikTokCaption(
            theme,
            script.subtitle,
            captionEvents,
            credit,
            language,
          ),
        },
        window,
        videoObjectKey,
        coverObjectKey,
        videoUrl,
        coverUrl,
        videoBytes: result.videoBytes,
        durationSeconds: result.durationSeconds,
        renderMs: result.renderMs,
        peakMemoryMb: result.peakMemoryMb,
      };
      this.log('log', 'rendered', {
        theme,
        date,
        dryRun,
        events: video.events.map((e) => e.id),
        template: video.template,
        mascots: video.mascots.map((m) => m.key ?? `still:${m.scene}`),
        music: video.music.trackId ?? `none (${video.music.reason})`,
        seconds: video.durationSeconds,
        bytes: video.videoBytes,
        bundled: result.bundled,
        bundleMs: result.bundleMs,
        renderMs: result.renderMs,
        workerMaxRssMb: result.workerMaxRssMb,
        peakMemoryMb: result.peakMemoryMb,
        videoObjectKey,
      });
      return { outcome: 'rendered', video };
    } finally {
      await rm(jobDir, { recursive: true, force: true });
    }
  }

  /* Picks the events and downloads their posters; an event whose poster
   * won't download is swapped for another pick. */
  private async pickWithPosters(
    events: PostEvent[],
    max: number,
    recentVenueIds: Set<string>,
    dir: string,
  ): Promise<Chosen[]> {
    const chosen: Chosen[] = [];
    let pool = events;
    for (let round = 1; round <= PICK_ROUNDS && chosen.length < max; round++) {
      const venues = new Set(chosen.map((c) => c.event.venueId));
      const titles = new Set(chosen.map((c) => normalizeText(c.event.title)));
      const open = pool.filter(
        (e) => !venues.has(e.venueId) && !titles.has(normalizeText(e.title)),
      );
      const picks = pickVideoEvents(open, max - chosen.length, {
        recentVenueIds,
        random: this.random,
      });
      if (picks.length === 0) break;
      pool = pool.filter((event) => !picks.includes(event));
      const posters = await Promise.all(
        picks.map((event) =>
          this.assets.poster(event.pictureUrl, dir, `poster-${event.id}`),
        ),
      );
      picks.forEach((event, i) => {
        const poster = posters[i];
        if ('path' in poster) chosen.push({ event, poster });
        else {
          this.log('warn', 'poster-not-downloaded', {
            eventId: event.id,
            error: poster.error,
          });
        }
      });
    }
    return chosen.sort(
      (a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt),
    );
  }

  /* A capybara per scene: a bundled dance or an animation from R2 when one
   * fits (and, from R2, downloads), else the still one. */
  private async mascots(
    slots: MascotScene[],
    library: AssetLibrary | null,
    config: SocialVideoConfig,
    history: VideoRecord[],
    files: { from: string; to: string }[],
  ) {
    const bundled = await this.assets.bundledMascots().catch((error) => {
      this.log('warn', 'dances-unreadable', { error: message(error) });
      return [];
    });
    const variations = mascotVariations(
      [...(library?.mascots ?? []), ...bundled],
      config.mascotFormat,
      library?.mascotOverrides,
    );
    const recentKeys = new Set(
      history
        .slice(0, RECENT_MASCOT_VIDEOS)
        .flatMap((video) => video.mascots.map((m) => m.key))
        .filter((key): key is string => key !== null),
    );
    const picks = pickMascots(slots, variations, {
      recentKeys,
      random: this.random,
    });
    const props: VideoMascot[] = [];
    const records: VideoMascotRecord[] = [];
    for (const [i, slot] of slots.entries()) {
      const asset = picks[i];
      let mediaPath: string | null = asset?.publicPath ?? null;
      if (asset && !mediaPath) {
        try {
          const cached = await this.assets.mascotFile(asset);
          files.push({ from: cached.path, to: cached.publicPath });
          mediaPath = cached.publicPath;
        } catch (error) {
          this.log('warn', 'mascot-not-downloaded', {
            key: asset.key,
            error: message(error),
          });
        }
      }
      const mascot = videoMascot(slot, asset, mediaPath, {
        overrides: library?.mascotOverrides,
      });
      props.push(mascot);
      records.push({
        scene: slot.scene === 'event' ? `event:${slot.venueType}` : slot.scene,
        key: mediaPath && asset ? asset.key : null,
        format: mascot.format,
      });
    }
    return { props, records };
  }

  /* The video's music: Instagram's track for a reel (Instagram adds it, so
   * the file is silent), else a library track downloaded into the file,
   * else silence and why. */
  private async music({
    theme,
    chosen,
    library,
    config,
    history,
    platform,
    files,
    trending = [],
    videoSeconds,
  }: {
    theme: VideoTheme;
    chosen: Chosen[];
    library: AssetLibrary | null;
    config: SocialVideoConfig;
    history: VideoRecord[];
    platform: MusicPlatform;
    files: { from: string; to: string }[];
    trending?: TrendingSound[];
    videoSeconds: number;
  }) {
    const profile = musicProfile(
      theme,
      chosen.map(({ event }) => event.venueType),
    );
    const extraGenres =
      profile === 'event_venue' || theme === 'culture'
        ? tagGenres(chosen.flatMap(({ event }) => event.tags ?? []))
        : [];

    if (platform === 'instagram' && config.instagramMusic) {
      const found = await this.instagramMusic.pick({
        profile,
        searches: config.instagramMusicSearches,
        extraSearches: genreSearches(extraGenres),
        recentAudioIds: history
          .map((video) => video.music?.instagram?.audioId)
          .filter((id): id is string => Boolean(id)),
        recentTitles: history
          .filter((video) => video.music?.source === 'instagram')
          .map((video) => video.music?.title)
          .filter((title): title is string => Boolean(title)),
        minSeconds: Math.ceil(videoSeconds) + 1,
        random: this.random,
      });
      if ('pick' in found) {
        const { audio, query, trending: isTrending } = found.pick;
        const record: VideoMusicRecord = {
          source: 'instagram',
          trackId: `instagram:${audio.audioId}`,
          title: audio.title,
          artist: audio.artist ?? undefined,
          license: "Instagram's music library",
          credit: null,
          bpm: null,
          instagram: {
            audioId: audio.audioId,
            coverUrl: audio.coverUrl,
            previewUrl: audio.previewUrl,
            durationSeconds:
              audio.durationMs === null
                ? null
                : Math.round(audio.durationMs / 1000),
            query,
            trending: isTrending,
            pickedAt: new Date().toISOString(),
          },
        };
        this.log('log', 'instagram-music', {
          theme,
          profile,
          audioId: audio.audioId,
          title: audio.title,
          artist: audio.artist,
          query,
          trending: isTrending,
        });
        return { track: null, record, soundtrack: () => null };
      }
      // The file carries a library track instead, if there is one.
      this.log('warn', 'instagram-music-unavailable', {
        theme,
        error: found.error,
      });
    }

    const choice: MusicChoice = library
      ? pickTrack(library.music, {
          profile,
          platforms: [platform],
          extraGenres,
          recentTrackIds: history
            .map((video) => video.music?.trackId)
            .filter((id): id is string => Boolean(id)),
          random: this.random,
        })
      : { source: 'none', reason: EMPTY_LIBRARY_ERROR };
    // Only a TikTok post is made by hand, so only it needs the hint.
    const tiktokHint =
      platform === 'tiktok'
        ? manualSoundHint(
            library?.music.styles[profile] ?? DEFAULT_STYLES[profile],
            trending,
            choice.source !== 'none',
          )
        : undefined;

    if (choice.source === 'none' || !library) {
      const reason =
        choice.source === 'none' ? choice.reason : EMPTY_LIBRARY_ERROR;
      this.log('log', 'music-none', { theme, reason });
      return {
        track: null,
        record: { source: 'none', reason, tiktokHint } as VideoMusicRecord,
        soundtrack: () => null,
      };
    }

    const { track } = choice;
    let src: string;
    try {
      const cached = await this.assets.trackFile(
        track,
        config.assetsPrefix,
        library.musicFiles,
      );
      files.push({ from: cached.path, to: cached.publicPath });
      src = cached.publicPath;
    } catch (error) {
      const reason = `the track didn't download: ${message(error)}`;
      this.log('warn', 'music-not-downloaded', { trackId: track.id, reason });
      return {
        track: null,
        record: {
          source: 'none',
          reason,
          tiktokHint:
            platform === 'tiktok'
              ? manualSoundHint(library.music.styles[profile], trending, false)
              : undefined,
        } as VideoMusicRecord,
        soundtrack: () => null,
      };
    }
    const record: VideoMusicRecord = {
      source: choice.source,
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      license: track.license.name,
      credit: track.license.attribution ?? null,
      bpm: track.bpm,
      tiktokHint,
    };
    return {
      track,
      record,
      soundtrack: (
        startAtSeconds: number | null,
        videoSeconds: number,
      ): VideoSoundtrack => {
        const start = startAtSeconds ?? track.highlightStartSeconds;
        return {
          src,
          startAtSeconds: start,
          volume: trackVolume(track),
          fadeInSeconds: 0.4,
          fadeOutSeconds: 1,
          loop: track.durationSeconds - start < videoSeconds,
        };
      },
    };
  }

  private progressLogger(
    theme: VideoTheme,
    date: string,
    onProgress?: RenderProgress,
  ): RenderProgress {
    let logged = -1;
    return (stage, progress) => {
      onProgress?.(stage, progress);
      const quarter = Math.floor(progress * 4);
      if (stage === 'render' && quarter !== logged) {
        logged = quarter;
        this.log('log', 'render-progress', {
          theme,
          date,
          progress: quarter * 25,
        });
      } else if (stage !== 'render' && progress >= 1) {
        this.log('log', `${stage}-ready`, { theme, date });
      }
    };
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`social-videos.${event} ${JSON.stringify(fields)}`);
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
