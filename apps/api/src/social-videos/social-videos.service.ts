import { Injectable, Logger } from '@nestjs/common';
import { InstagramGraphService } from '../instagram-posts/instagram-graph.service';
import { publishDelay } from '../instagram-posts/instagram-publish-delay';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import {
  addCalendarDays,
  calendarDateInZone,
} from '../scrape/shared/scraper.helpers';
import {
  InstagramMusicService,
  InstagramMusicStatus,
} from './instagram-music.service';
import { MusicTrendsService } from './music-trends.service';
import { SocialVideoAssetsService } from './social-video-assets.service';
import {
  SocialVideoCleanupService,
  SweepResult,
} from './social-video-cleanup.service';
import { SocialVideoConfig, socialVideoConfig } from './social-video-config';
import {
  GenerateResult,
  RenderedVideo,
  SocialVideoGeneratorService,
} from './social-video-generator.service';
import {
  PublicationRecord,
  SocialVideoHistoryMissingError,
  SocialVideoHistoryService,
  VideoPlatform,
  VideoRecord,
} from './social-video-history.service';
import {
  PublicationStep,
  SocialVideoPublisherService,
} from './social-video-publisher.service';
import {
  FALLBACK_THEME,
  pickTemplate,
  retryDelayMinutes,
  themeOn,
  tiktokVideoKey,
  VideoKind,
  videoKey,
  videoKind,
} from './social-video-rules';
import type { VideoTheme } from './video-props';
import {
  RENDER_PREPARE_TIMEOUT_MS,
  RenderProgress,
} from './video-renderer.service';

/*
 * The short videos, end to end. The daily reel: a heartbeat every ten
 * minutes renders the day's video once its time has come, tries failed
 * renders again, takes each open publication one step, and deletes the
 * files as soon as Instagram has the reel. TikTok videos: an admin makes
 * one on the dashboard whenever they like, it renders in the background,
 * and they post it by hand. Every step is recorded in the history before
 * the next, so a restart resumes where it stopped, and a Redis lock keeps
 * two renders or ticks (or two instances) from working at once.
 * docs/social-videos.md has the rules and settings.
 */

const LOCK_KEY = 'social-videos:lock';
const PREVIEW_KEY = 'social-videos:preview';
/* The latest preview and TikTok video, rendering or done, for the
 * dashboard's Videos page. */
const LAST_RENDER_KEYS: Record<RenderKind, string> = {
  preview: 'social-videos:last-preview',
  tiktok: 'social-videos:last-tiktok',
};
const NOT_CONFIGURED_KEY = 'social-videos:not-configured';

/* The history the picks look back over. */
const HISTORY_DAYS = 14;

/* A render left 'rendering' this long after its timeouts was interrupted. */
const STALE_RENDER_MARGIN_MS = 15 * 60_000;

export type TickOutcome =
  | 'disabled'
  | 'in-progress'
  | 'not-configured'
  | 'previewed'
  | 'ran'
  | 'failed';

export interface TickResult {
  outcome: TickOutcome;
  generated?: string | null;
  steps?: PublicationStep[];
  previewUrl?: string;
  error?: string;
}

/** A video as the admin routes show it. */
export interface VideoView {
  id: string;
  kind: VideoKind;
  date: string;
  theme: VideoTheme;
  template: string;
  title: string | undefined;
  renderStatus: string;
  renderError: string | null;
  attempts: number;
  durationSeconds: number | null;
  videoUrl: string | null;
  coverUrl: string | null;
  cleanupStatus: string;
  events: { id: string; title: string; venue: string; startsAt: string }[];
  music: VideoRecord['music'];
  mascots: VideoRecord['mascots'];
  publications: {
    id: string;
    platform: VideoPlatform;
    mode: string;
    status: string;
    caption: string | null;
    publishAfter: string;
    permalink: string | null;
    attempts: number;
    error: string | null;
    nextAttemptAt: string | null;
  }[];
}

/**
 * What renders in the background for the dashboard: a preview of the reel
 * (a dry run nothing is recorded for) or a TikTok video (recorded, for an
 * admin to post by hand).
 */
export type RenderKind = 'preview' | 'tiktok';

/**
 * A render in the background, going or done. The latest of each kind is
 * kept in Redis while its files are, for the dashboard's Videos page.
 */
export interface RenderState {
  kind: RenderKind;
  status: 'rendering' | 'rendered' | 'too-few-events' | 'failed';
  /** A TikTok video's row in the history. */
  videoId: string | null;
  theme: VideoTheme;
  date: string;
  startedAt: string;
  finishedAt: string | null;
  /** While rendering: Chrome's download (the first render after a deploy),
   * the bundle or the frames, and how far it is (0 to 1). */
  stage: 'browser' | 'bundle' | 'render' | null;
  progress: number | null;
  /** With too few events: how many were eligible and how many were picked. */
  eligible: number | null;
  picked: number | null;
  error: string | null;
  video: {
    title: string;
    subtitle: string;
    durationSeconds: number;
    videoUrl: string;
    coverUrl: string;
    events: VideoView['events'];
    music: VideoRecord['music'];
    captions: { instagram: string; tiktok: string };
  } | null;
}

/** What asking for a render answers at once; the render goes on behind. */
export type RenderStart =
  | { outcome: 'started'; render: RenderState }
  | { outcome: 'in-progress' }
  | { outcome: 'failed'; error: string };

@Injectable()
export class SocialVideosService {
  private readonly logger = new Logger(SocialVideosService.name);
  private warned = '';
  /* The render going on in the background; the specs wait for it. */
  private backgroundRun: Promise<void> = Promise.resolve();

  constructor(
    private readonly generator: SocialVideoGeneratorService,
    private readonly publisher: SocialVideoPublisherService,
    private readonly cleanup: SocialVideoCleanupService,
    private readonly history: SocialVideoHistoryService,
    private readonly assets: SocialVideoAssetsService,
    private readonly trends: MusicTrendsService,
    private readonly instagramMusic: InstagramMusicService,
    private readonly redisService: RedisService,
    private readonly r2Service: R2Service,
    private readonly graph: InstagramGraphService,
  ) {}

  /** The heartbeat's work; see the file's comment. */
  async tick(now = new Date()): Promise<TickResult> {
    const config = this.settings();
    if (!config.enabled) return { outcome: 'disabled' };
    if (!this.r2Service.isConfigured()) {
      return this.notConfigured(now, 'R2 is not set up');
    }
    return this.withLock(now, config, async () => {
      if (config.dryRun) return this.previewTick(now, config);
      try {
        await this.history.check();
      } catch (error) {
        if (error instanceof SocialVideoHistoryMissingError) {
          return this.notConfigured(now, error.message);
        }
        throw error;
      }
      const generated = await this.generateDue(now, config);
      if (!generated) await this.retryRender(now, config);
      const steps = await this.advancePublications(now, config);
      return { outcome: 'ran', generated, steps };
    });
  }

  /** The hourly pass: files and expired publications, then the trends. */
  async sweep(
    now = new Date(),
  ): Promise<{ cleanup: SweepResult | null; trends: string }> {
    const config = this.settings();
    let cleanup: SweepResult | null = null;
    if (this.r2Service.isConfigured()) {
      try {
        await this.history.check();
        cleanup = await this.cleanup.sweep(config, now);
      } catch (error) {
        if (!(error instanceof SocialVideoHistoryMissingError)) {
          this.log('error', 'sweep-failed', { error: message(error) });
        }
      }
    }
    const trends = await this.trends.refreshIfDue(config, now);
    return { cleanup, trends };
  }

  /**
   * Renders a video now, outside the schedule: today's theme unless one is
   * given. A dry run is a preview: it renders in the background, the answer
   * comes at once, and latestRender shows how it gets on and what it made;
   * nothing is recorded. Otherwise the video is recorded and published like
   * a scheduled one, and the answer waits for the render.
   */
  async generateNow({
    theme,
    dryRun,
    now = new Date(),
  }: {
    theme?: VideoTheme;
    dryRun: boolean;
    now?: Date;
  }): Promise<RenderStart | VideoView | TickResult> {
    const config = this.settings();
    const date = calendarDateInZone(now, config.timeZone);
    const chosen = theme ?? themeOn(date, config.schedule) ?? 'week';
    if (dryRun) {
      return this.startBackground('preview', chosen, date, config, now);
    }
    return this.withLock(now, config, async () => {
      await this.history.check();
      const claimed = await this.history.claimVideo({
        videoKey: videoKey(date, Date.now().toString(36)),
        theme: chosen,
        videoDate: date,
        template: pickTemplate(chosen, date, config.templates),
        now,
      });
      if (!claimed) return { outcome: 'in-progress' as const };
      await this.render(claimed, now, config);
      const video = await this.history.video(claimed.id);
      return video ? this.view(video) : { outcome: 'failed' as const };
    });
  }

  /**
   * Makes a TikTok video now, for an admin to post by hand: today's theme
   * unless one is given, whatever the schedule and the reels' settings. It
   * renders in the background like a preview (latestRender says how it
   * gets on), then is recorded with a manual TikTok publication: its
   * caption and a sound to add in the TikTok app. Its events may be ones a
   * reel showed; only earlier TikTok videos' are left out.
   */
  async startTikTok({
    theme,
    now = new Date(),
  }: {
    theme?: VideoTheme;
    now?: Date;
  }): Promise<RenderStart> {
    const config = this.settings();
    const date = calendarDateInZone(now, config.timeZone);
    const chosen = theme ?? themeOn(date, config.schedule) ?? 'week';
    if (!this.r2Service.isConfigured()) {
      return { outcome: 'failed', error: 'R2 is not set up' };
    }
    try {
      await this.history.check();
    } catch (error) {
      return { outcome: 'failed', error: message(error) };
    }
    return this.startBackground('tiktok', chosen, date, config, now);
  }

  /** An admin approves a video's reel: it goes out at its time, or now. */
  async approve(videoId: string, now = new Date()): Promise<VideoView> {
    const video = await this.requireVideo(videoId);
    for (const publication of video.publications) {
      if (publication.status !== 'awaiting_approval') continue;
      await this.history.updatePublication(
        publication.id,
        ['awaiting_approval'],
        {
          status: 'ready',
          approved_at: now.toISOString(),
        },
      );
      this.log('log', 'publication-approved', {
        videoId,
        platform: publication.platform,
      });
    }
    return this.view(await this.requireVideo(videoId));
  }

  /** An admin posted the TikTok (or another manual) video by hand. */
  async confirm(
    videoId: string,
    platform: VideoPlatform,
    permalink: string | null,
    now = new Date(),
  ): Promise<VideoView> {
    const publication = await this.requirePublication(videoId, platform);
    const done = await this.history.updatePublication(
      publication.id,
      ['manual'],
      {
        status: 'published',
        permalink,
        published_at: now.toISOString(),
        error: null,
      },
    );
    if (done)
      this.log('log', 'publication-published', {
        videoId,
        platform,
        manual: true,
        permalink,
      });
    return this.afterChange(videoId, now);
  }

  /** An admin gives a publication up, or all of a video's. */
  async abandon(
    videoId: string,
    platform: VideoPlatform | undefined,
    now = new Date(),
  ): Promise<VideoView> {
    const video = await this.requireVideo(videoId);
    for (const publication of video.publications) {
      if (platform && publication.platform !== platform) continue;
      if (
        await this.publisher.abandon(publication, 'Abandoned by an admin', now)
      ) {
        this.log('log', 'publication-abandoned', {
          videoId,
          platform: publication.platform,
        });
      }
    }
    return this.afterChange(videoId, now);
  }

  /** An admin tries a failed or abandoned publication again, if its file is there. */
  async retry(videoId: string, platform: VideoPlatform): Promise<VideoView> {
    const video = await this.requireVideo(videoId);
    const publication = await this.requirePublication(videoId, platform);
    if (!video.videoObjectKey) {
      throw new Error('The video file is gone; render a new video instead');
    }
    await this.history.updatePublication(
      publication.id,
      ['failed', 'abandoned'],
      {
        status: publication.mode === 'manual' ? 'manual' : 'ready',
        attempts: 0,
        next_attempt_at: null,
        abandoned_at: null,
        container_id: null,
        error: null,
      },
    );
    return this.view(await this.requireVideo(videoId));
  }

  /**
   * The latest preview or TikTok video, rendering or done, or null. One
   * still 'rendering' long after every timeout ran out was cut off (the API
   * restarted).
   */
  async latestRender(
    kind: RenderKind,
    now = new Date(),
  ): Promise<RenderState | null> {
    const render = await this.redisService.get<RenderState>(
      LAST_RENDER_KEYS[kind],
    );
    if (render?.status !== 'rendering') return render;
    const { renderTimeoutMs } = this.settings();
    const budget =
      RENDER_PREPARE_TIMEOUT_MS + renderTimeoutMs + STALE_RENDER_MARGIN_MS;
    if (now.getTime() - Date.parse(render.startedAt) <= budget) return render;
    return {
      ...render,
      status: 'failed',
      stage: null,
      progress: null,
      error: 'The render stopped without an answer: the API may have restarted',
    };
  }

  /** The last month's videos, newest first. */
  async list(now = new Date()): Promise<VideoView[]> {
    const config = this.settings();
    const today = calendarDateInZone(now, config.timeZone);
    return (await this.history.videosSince(addCalendarDays(today, -30))).map(
      (v) => this.view(v),
    );
  }

  /** What the job would do now, and whether everything is set up. Changes nothing. */
  async plan(now = new Date()) {
    const { config, warnings } = socialVideoConfig();
    const today = calendarDateInZone(now, config.timeZone);
    const theme = themeOn(today, config.schedule);
    const plan = {
      settings: {
        enabled: config.enabled,
        dryRun: config.dryRun,
        instagram: config.instagram,
        requireApproval: config.requireApproval,
        instagramMusic: config.instagramMusic,
        schedule: Object.fromEntries(config.schedule.byWeekday),
        timeZone: config.timeZone,
        generateAt: config.generateAt,
        publishAt: config.publishAt,
        events: [config.minEvents, config.maxEvents],
        size: `${config.width}x${config.height}@${config.fps}`,
        renderConcurrency: config.renderConcurrency,
        renderTimeoutSeconds: config.renderTimeoutMs / 1000,
        maxRetries: config.maxRetries,
        retentionHours: config.retentionHours,
        assetsPrefix: config.assetsPrefix,
        tempPrefix: config.tempPrefix,
        templates: config.templates,
        trendingMusic:
          config.trendingMusic &&
          config.apify &&
          config.monthlyApiBudgetUsd > 0,
        remotionLicense: config.remotionLicenseKey
          ? 'company key set'
          : 'free license',
      },
      warnings,
      configured: {
        r2: this.r2Service.isConfigured(),
        instagram: this.graph.isConfigured(),
        history: true,
      },
      today: { date: today, theme },
      eligibleEvents: [] as {
        id: string;
        title: string;
        venue: string;
        startsAt: string;
      }[],
      assets: null as unknown,
      recent: [] as VideoView[],
      instagramMusic: config.instagramMusic
        ? await this.instagramMusic.status(now)
        : (null as InstagramMusicStatus | null),
      trendingSounds: (await this.trends.trending()).length,
      error: undefined as string | undefined,
    };
    try {
      await this.history.check();
    } catch (error) {
      plan.configured.history = false;
      plan.error = message(error);
    }
    const history = plan.configured.history
      ? await this.recentHistory(today, 'reel')
      : [];
    plan.recent = history.slice(0, 7).map((v) => this.view(v));
    if (theme) {
      const { events } = await this.generator.candidates(
        theme,
        today,
        config,
        history,
      );
      plan.eligibleEvents = events.map((e) => ({
        id: e.id,
        title: e.title,
        venue: e.venueName,
        startsAt: e.startsAt,
      }));
    }
    if (this.r2Service.isConfigured()) {
      const library = await this.assets
        .library(config.assetsPrefix)
        .catch(() => null);
      plan.assets = library
        ? {
            mascots: library.mascots.map(
              (m) => `${m.category}/${m.name}.${m.format}`,
            ),
            tracks: library.music.tracks.map(
              (t) =>
                `${t.id} (${t.license.name}: ${t.license.platforms.join(', ')})`,
            ),
            invalid: library.music.invalid,
          }
        : 'the assets folder could not be listed';
    }
    return plan;
  }

  /* Today's video, once its time has come and if no run has claimed it. */
  private async generateDue(
    now: Date,
    config: SocialVideoConfig,
  ): Promise<string | null> {
    const today = calendarDateInZone(now, config.timeZone);
    const theme = themeOn(today, config.schedule);
    if (!theme || clock(now, config.timeZone) < config.generateAt) return null;
    const key = videoKey(today);
    if (await this.history.videoByKey(key)) return null;
    const claimed = await this.history.claimVideo({
      videoKey: key,
      theme,
      videoDate: today,
      template: pickTemplate(theme, today, config.templates),
      now,
    });
    if (!claimed) return null;
    await this.render(claimed, now, config);
    return claimed.id;
  }

  /* A failed render whose wait is over, one per tick; an interrupted one
   * (the process stopped mid-render) counts as failed. */
  private async retryRender(
    now: Date,
    config: SocialVideoConfig,
  ): Promise<void> {
    const today = calendarDateInZone(now, config.timeZone);
    for (const video of await this.history.unfinishedRenders()) {
      // An admin makes a TikTok video again by hand: one the API restarted
      // under is given up, never retried as a reel.
      const tiktok = videoKind(video.videoKey) === 'tiktok';
      if (video.renderStatus === 'rendering') {
        const started = Date.parse(video.renderStartedAt ?? video.createdAt);
        if (
          now.getTime() - started >
          RENDER_PREPARE_TIMEOUT_MS +
            config.renderTimeoutMs +
            STALE_RENDER_MARGIN_MS
        ) {
          await this.history.updateVideo(
            video.id,
            tiktok
              ? { render_status: 'abandoned', render_error: 'Interrupted' }
              : {
                  render_status: 'failed',
                  render_error: 'Interrupted',
                  next_attempt_at: now.toISOString(),
                },
            { render: ['rendering'] },
          );
          this.log('warn', 'render-interrupted', { videoId: video.id });
        }
        continue;
      }
      if (tiktok) continue;
      if (
        video.nextAttemptAt &&
        Date.parse(video.nextAttemptAt) > now.getTime()
      )
        continue;
      if (
        video.renderAttempts >= config.maxRetries ||
        video.videoDate < today
      ) {
        await this.history.updateVideo(
          video.id,
          { render_status: 'abandoned', next_attempt_at: null },
          { render: ['failed'] },
        );
        this.log('warn', 'render-abandoned', {
          videoId: video.id,
          reason:
            video.videoDate < today ? 'its day is over' : 'retries used up',
        });
        continue;
      }
      const attempts = video.renderAttempts + 1;
      const claimed = await this.history.updateVideo(
        video.id,
        {
          render_status: 'rendering',
          render_attempts: attempts,
          render_started_at: now.toISOString(),
        },
        { render: ['failed'] },
      );
      if (claimed) {
        this.log('log', 'render-retrying', {
          videoId: video.id,
          attempt: attempts,
        });
        await this.render(
          { ...video, renderStatus: 'rendering', renderAttempts: attempts },
          now,
          config,
        );
        return;
      }
    }
  }

  /* Renders a claimed reel and records what came of it. A day whose theme
   * has too few events shows the week's instead, so a reel still goes out. */
  private async render(
    video: VideoRecord,
    now: Date,
    config: SocialVideoConfig,
  ): Promise<void> {
    try {
      const history = (
        await this.recentHistory(video.videoDate, 'reel')
      ).filter((v) => v.id !== video.id);
      const trending = await this.trends.trending();
      const generate = (theme: VideoTheme) =>
        this.generator.generate({
          theme,
          date: video.videoDate,
          config,
          history,
          videoId: video.id,
          dryRun: false,
          platform: 'instagram',
          trending,
          now,
        });
      let theme = video.theme;
      let result = await generate(theme);
      if (result.outcome === 'too-few-events' && theme !== FALLBACK_THEME) {
        this.log('log', 'theme-fallback', {
          videoId: video.id,
          from: theme,
          to: FALLBACK_THEME,
          eligible: result.eligible,
          picked: result.picked,
        });
        theme = FALLBACK_THEME;
        result = await generate(theme);
      }
      if (result.outcome === 'too-few-events') {
        await this.abandonTooFew(video.id, result, config);
        return;
      }
      const rendered = result.video;
      await this.recordRendered(video.id, theme, rendered, now);
      // A few minutes after SOCIAL_VIDEO_PUBLISH_AT, a different few each
      // day, like the posts and stories (instagram-publish-delay.ts).
      const delayMinutes = publishDelay('reel')(video.videoDate);
      const publishAfter = new Date(
        Math.max(
          rendered.window.publishAt.getTime() + delayMinutes * 60_000,
          now.getTime(),
        ),
      );
      if (config.instagram) {
        await this.history.addPublications(video.id, [
          {
            platform: 'instagram',
            mode: 'api',
            status: config.requireApproval ? 'awaiting_approval' : 'ready',
            caption: rendered.captions.instagram,
            publishAfter,
          },
        ]);
      }
      this.log('log', 'video-ready', {
        videoId: video.id,
        theme,
        date: video.videoDate,
        videoUrl: rendered.videoUrl,
        music: rendered.music.title ?? `none (${rendered.music.reason})`,
        instagram: config.instagram
          ? config.requireApproval
            ? 'awaiting approval'
            : 'ready'
          : 'off',
        publishAfter: publishAfter.toISOString(),
      });
    } catch (error) {
      const last = video.renderAttempts >= config.maxRetries;
      await this.history
        .updateVideo(
          video.id,
          {
            render_status: last ? 'abandoned' : 'failed',
            render_error: message(error),
            next_attempt_at: last
              ? null
              : new Date(
                  now.getTime() +
                    retryDelayMinutes(video.renderAttempts) * 60_000,
                ).toISOString(),
          },
          { render: ['rendering'] },
        )
        .catch((writeError: unknown) =>
          this.log('error', 'history-not-written', {
            videoId: video.id,
            error: message(writeError),
          }),
        );
      this.log('error', last ? 'render-abandoned' : 'render-failed', {
        videoId: video.id,
        attempt: video.renderAttempts,
        error: message(error),
      });
    }
  }

  /* A rendered video's row: what it shows and plays, and its files. */
  private async recordRendered(
    videoId: string,
    theme: VideoTheme,
    rendered: RenderedVideo,
    now: Date,
  ): Promise<void> {
    await this.history.updateVideo(
      videoId,
      {
        theme,
        render_status: 'rendered',
        rendered_at: now.toISOString(),
        render_ms: rendered.renderMs,
        render_error: null,
        next_attempt_at: null,
        template: rendered.template,
        script: rendered.script,
        event_ids: rendered.events.map((e) => e.id),
        events: rendered.events,
        mascots: rendered.mascots,
        music: rendered.music,
        video_object_key: rendered.videoObjectKey,
        cover_object_key: rendered.coverObjectKey,
        video_bytes: rendered.videoBytes,
        duration_seconds: rendered.durationSeconds,
      },
      { render: ['rendering'] },
    );
  }

  private async abandonTooFew(
    videoId: string,
    result: Extract<GenerateResult, { outcome: 'too-few-events' }>,
    config: SocialVideoConfig,
  ): Promise<void> {
    await this.history.updateVideo(
      videoId,
      {
        render_status: 'abandoned',
        render_error: `Too few events: ${result.picked} of at least ${config.minEvents} (${result.eligible} eligible)`,
      },
      { render: ['rendering'] },
    );
  }

  /* Each open publication one step; a reel's files go as soon as Instagram
   * has it (or it was given up), in the same tick. */
  private async advancePublications(
    now: Date,
    config: SocialVideoConfig,
  ): Promise<PublicationStep[]> {
    const steps: PublicationStep[] = [];
    const videos = new Map<string, VideoRecord | null>();
    for (const publication of await this.history.openPublications()) {
      if (!videos.has(publication.videoId)) {
        videos.set(
          publication.videoId,
          await this.history.video(publication.videoId),
        );
      }
      const video = videos.get(publication.videoId);
      if (!video) continue;
      try {
        const step = await this.publisher.advance(
          publication,
          video,
          config,
          now,
        );
        if (!step) continue;
        steps.push(step);
        if (step.to === 'published' || step.to === 'abandoned') {
          const latest = await this.history.video(video.id);
          if (latest) await this.cleanup.cleanupVideo(latest, config, now);
        }
      } catch (error) {
        this.log('error', 'publication-step-failed', {
          publicationId: publication.id,
          error: message(error),
        });
      }
    }
    return steps;
  }

  /* With SOCIAL_VIDEO_DRY_RUN, today's video is rendered once as a preview,
   * stored in R2 to look at, and nothing else happens. */
  private async previewTick(
    now: Date,
    config: SocialVideoConfig,
  ): Promise<TickResult> {
    const today = calendarDateInZone(now, config.timeZone);
    const theme = themeOn(today, config.schedule);
    if (!theme || clock(now, config.timeZone) < config.generateAt) {
      return { outcome: 'ran', generated: null };
    }
    const claimed = await this.redisService.setIfAbsent(
      `${PREVIEW_KEY}:${today}`,
      { at: now.toISOString() },
      2 * 24 * 60 * 60,
    );
    if (!claimed) return { outcome: 'ran', generated: null };
    const preview = await this.renderInBackground(
      newRender('preview', theme, today, now),
      config,
    );
    if (preview.status === 'rendered' && preview.video) {
      return { outcome: 'previewed', previewUrl: preview.video.videoUrl };
    }
    if (preview.status === 'failed') {
      return { outcome: 'failed', error: preview.error ?? undefined };
    }
    return { outcome: 'ran', generated: null };
  }

  /* Takes the lock and renders behind the answer, which says whether it
   * started. A TikTok video's row is claimed first, so the answer can say
   * why it couldn't be. The lock goes when the render ends. */
  private async startBackground(
    kind: RenderKind,
    theme: VideoTheme,
    date: string,
    config: SocialVideoConfig,
    now: Date,
  ): Promise<RenderStart> {
    const locked = await this.acquireLock(now, config);
    if (locked === null) {
      return { outcome: 'failed', error: "Redis didn't answer" };
    }
    if (!locked) return { outcome: 'in-progress' };
    let render = newRender(kind, theme, date, now);
    if (kind === 'tiktok') {
      let claimed: VideoRecord | null = null;
      try {
        claimed = await this.history.claimVideo({
          videoKey: tiktokVideoKey(date, now.getTime().toString(36)),
          theme,
          videoDate: date,
          template: pickTemplate(theme, date, config.templates),
          now,
        });
      } catch (error) {
        await this.redisService.del(LOCK_KEY);
        return { outcome: 'failed', error: message(error) };
      }
      if (!claimed) {
        await this.redisService.del(LOCK_KEY);
        return { outcome: 'in-progress' };
      }
      render = { ...render, videoId: claimed.id };
    }
    // Its first write, the state below, goes out before this answers.
    this.backgroundRun = this.renderInBackground(render, config)
      .then(() => undefined)
      .finally(() => this.redisService.del(LOCK_KEY));
    return { outcome: 'started', render };
  }

  /* Renders a preview or a TikTok video, keeping its state in Redis as it
   * goes: the stage and how far, then the video, too few events or the
   * error. A TikTok video is recorded too, with its manual publication.
   * Never throws. */
  private async renderInBackground(
    started: RenderState,
    config: SocialVideoConfig,
  ): Promise<RenderState> {
    const { kind, theme, date, videoId } = started;
    const now = new Date(started.startedAt);
    let current = started;
    // Writes go one after another, so a late progress write can't land on
    // top of the result.
    let writes = this.saveRender(current, config);
    const save = (next: RenderState) => {
      current = next;
      writes = writes.then(() => this.saveRender(next, config));
    };
    let step = '';
    const onProgress: RenderProgress = (stage, progress) => {
      const tenth = `${stage}:${Math.floor(progress * 10)}`;
      if (tenth === step) return;
      step = tenth;
      save({ ...current, stage, progress: Math.min(1, Math.max(0, progress)) });
    };
    const done = (changes: Partial<RenderState>): RenderState => ({
      ...current,
      stage: null,
      progress: null,
      finishedAt: new Date().toISOString(),
      ...changes,
    });
    try {
      const result = await this.generator.generate({
        theme,
        date,
        config,
        history: await this.recentHistory(
          date,
          kind === 'tiktok' ? 'tiktok' : 'reel',
        )
          .then((videos) => videos.filter((v) => v.id !== videoId))
          .catch(() => []),
        videoId,
        dryRun: kind === 'preview',
        platform: kind === 'tiktok' ? 'tiktok' : 'instagram',
        trending: await this.trends.trending(),
        now,
        onProgress,
      });
      if (result.outcome === 'too-few-events') {
        if (videoId) await this.abandonTooFew(videoId, result, config);
        save(
          done({
            status: 'too-few-events',
            eligible: result.eligible,
            picked: result.picked,
          }),
        );
      } else {
        const { video } = result;
        if (videoId) {
          await this.recordRendered(videoId, theme, video, now);
          await this.history.addPublications(videoId, [
            {
              platform: 'tiktok',
              mode: 'manual',
              status: 'manual',
              caption: video.captions.tiktok,
              publishAfter: now,
            },
          ]);
        }
        save(
          done({
            status: 'rendered',
            video: {
              title: video.script.title,
              subtitle: video.script.subtitle,
              durationSeconds: video.durationSeconds,
              videoUrl: video.videoUrl,
              coverUrl: video.coverUrl,
              events: video.events.map((e) => ({
                id: e.id,
                title: e.title,
                venue: e.venue,
                startsAt: e.startsAt,
              })),
              music: video.music,
              captions: video.captions,
            },
          }),
        );
        this.log('log', kind === 'tiktok' ? 'tiktok-ready' : 'preview-ready', {
          theme,
          date,
          videoId,
          videoUrl: video.videoUrl,
        });
      }
    } catch (error) {
      if (videoId) {
        await this.history
          .updateVideo(
            videoId,
            { render_status: 'abandoned', render_error: message(error) },
            { render: ['rendering'] },
          )
          .catch((writeError: unknown) =>
            this.log('error', 'history-not-written', {
              videoId,
              error: message(writeError),
            }),
          );
      }
      save(done({ status: 'failed', error: message(error) }));
      this.log('error', `${kind}-failed`, {
        theme,
        date,
        videoId,
        error: message(error),
      });
    }
    await writes;
    return current;
  }

  /* Kept as long as the render's files may be. */
  private saveRender(
    render: RenderState,
    config: SocialVideoConfig,
  ): Promise<void> {
    return this.redisService.set(
      LAST_RENDER_KEYS[render.kind],
      render,
      config.retentionHours * 3600,
    );
  }

  /* True when taken, false when another run holds it, null when Redis
   * didn't answer. It outlasts the longest render: Chrome's download, the
   * bundle and the render's own timeout. */
  private async acquireLock(
    now: Date,
    config: SocialVideoConfig,
  ): Promise<boolean | null> {
    const ttl =
      Math.ceil((RENDER_PREPARE_TIMEOUT_MS + config.renderTimeoutMs) / 1000) +
      20 * 60;
    const locked = await this.redisService.setIfAbsent(
      LOCK_KEY,
      { at: now.toISOString() },
      ttl,
    );
    if (locked === null) {
      this.log('warn', 'not-run', { error: "Redis didn't answer" });
    }
    return locked;
  }

  private async withLock<T>(
    now: Date,
    config: SocialVideoConfig,
    work: () => Promise<T>,
  ): Promise<T | TickResult> {
    const locked = await this.acquireLock(now, config);
    if (locked === null) {
      return { outcome: 'failed', error: "Redis didn't answer" };
    }
    if (!locked) return { outcome: 'in-progress' };
    try {
      return await work();
    } finally {
      await this.redisService.del(LOCK_KEY);
    }
  }

  private async notConfigured(now: Date, error: string): Promise<TickResult> {
    const day = now.toISOString().slice(0, 10);
    // Logged once a day, not every ten minutes.
    if (
      await this.redisService.setIfAbsent(
        `${NOT_CONFIGURED_KEY}:${day}`,
        true,
        26 * 3600,
      )
    ) {
      this.log('warn', 'not-configured', { error });
    }
    return { outcome: 'not-configured', error };
  }

  /* The last two weeks' videos of a kind: reels and TikTok videos keep
   * their own repeats, tracks and capybaras. */
  private async recentHistory(
    date: string,
    kind: VideoKind,
  ): Promise<VideoRecord[]> {
    return (
      await this.history.videosSince(addCalendarDays(date, -HISTORY_DAYS))
    ).filter((video) => videoKind(video.videoKey) === kind);
  }

  private async afterChange(videoId: string, now: Date): Promise<VideoView> {
    const video = await this.requireVideo(videoId);
    await this.cleanup.cleanupVideo(video, this.settings(), now);
    return this.view(await this.requireVideo(videoId));
  }

  private async requireVideo(videoId: string): Promise<VideoRecord> {
    const video = await this.history.video(videoId);
    if (!video) throw new VideoNotFoundError(videoId);
    return video;
  }

  private async requirePublication(
    videoId: string,
    platform: VideoPlatform,
  ): Promise<PublicationRecord> {
    const publication = (await this.requireVideo(videoId)).publications.find(
      (p) => p.platform === platform,
    );
    if (!publication) throw new VideoNotFoundError(`${videoId} on ${platform}`);
    return publication;
  }

  private view(video: VideoRecord): VideoView {
    const url = (key: string | null) =>
      key ? `${this.r2Service.publicBaseUrl}/${key}` : null;
    return {
      id: video.id,
      kind: videoKind(video.videoKey),
      date: video.videoDate,
      theme: video.theme,
      template: video.template,
      title: video.script.title,
      renderStatus: video.renderStatus,
      renderError: video.renderError,
      attempts: video.renderAttempts,
      durationSeconds: video.durationSeconds,
      videoUrl: url(video.videoObjectKey),
      coverUrl: url(video.coverObjectKey),
      cleanupStatus: video.cleanupStatus,
      events: video.events.map((e) => ({
        id: e.id,
        title: e.title,
        venue: e.venue,
        startsAt: e.startsAt,
      })),
      music: video.music,
      mascots: video.mascots,
      publications: video.publications.map((p) => ({
        id: p.id,
        platform: p.platform,
        mode: p.mode,
        status: p.status,
        caption: p.caption,
        publishAfter: p.publishAfter,
        permalink: p.permalink,
        attempts: p.attempts,
        error: p.error,
        nextAttemptAt: p.nextAttemptAt,
      })),
    };
  }

  /* The settings, read on every call so that a change on Railway applies
   * at the next tick; their warnings are logged when they change. */
  private settings(): SocialVideoConfig {
    const { config, warnings } = socialVideoConfig();
    const text = warnings.join('; ');
    if (text && text !== this.warned)
      this.logger.warn(
        `social-videos.settings ${JSON.stringify({ warnings })}`,
      );
    this.warned = text;
    return config;
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`social-videos.${event} ${JSON.stringify(fields)}`);
  }
}

/** No such video, or it never went to that platform. */
export class VideoNotFoundError extends Error {}

function newRender(
  kind: RenderKind,
  theme: VideoTheme,
  date: string,
  now: Date,
): RenderState {
  return {
    kind,
    status: 'rendering',
    videoId: null,
    theme,
    date,
    startedAt: now.toISOString(),
    finishedAt: null,
    stage: null,
    progress: null,
    eligible: null,
    picked: null,
    error: null,
    video: null,
  };
}

/* "HH:MM" on the zone's clock. */
function clock(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
