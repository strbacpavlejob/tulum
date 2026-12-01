import { POST_TIME_ZONE } from '../instagram-posts/instagram-post-rules';
import { parseMusicSearches } from './instagram-music';
import type { AnimatedFormat } from './mascot-library';
import type { MusicProfile } from './music-library';
import {
  isVideoTheme,
  parseTimeOfDay,
  parseVideoSchedule,
  VideoSchedule,
} from './social-video-rules';
import type { VideoTemplate, VideoTheme } from './video-props';

/*
 * The videos' settings, from SOCIAL_VIDEO_* variables (docs/social-videos.md
 * lists them). The daily reel is on: the cron renders it and publishes it
 * through Instagram's API with Instagram's music, without waiting for
 * anyone, wherever R2 and Instagram's token are set up. TikTok videos are
 * made on the dashboard, never by the cron. What spends money (the trend
 * refresh) stays off until set. No I/O.
 */

export interface SocialVideoConfig {
  /** The daily job runs at all. */
  enabled: boolean;
  /** Renders to a preview file only: no history rows, no platform calls. */
  dryRun: boolean;
  /** The daily video is published as a reel. */
  instagram: boolean;
  /** A reel waits for an admin's approval; off unless set. */
  requireApproval: boolean;
  /** Reels get a track from Instagram's music library (the Audio API). */
  instagramMusic: boolean;
  /** The searches each style's Instagram music comes from. */
  instagramMusicSearches: Record<MusicProfile, readonly string[]>;
  schedule: VideoSchedule;
  /** Belgrade's, or SOCIAL_VIDEO_TIMEZONE's, clock. */
  timeZone: string;
  generateAt: string;
  publishAt: string;
  minEvents: number;
  maxEvents: number;
  width: number;
  height: number;
  fps: number;
  renderConcurrency: number;
  renderTimeoutMs: number;
  /** Tries per render and per publication. */
  maxRetries: number;
  /** Files of unfinished videos go after this long. */
  retentionHours: number;
  /** Where the permanent assets are, e.g. "social-media/assets/". */
  assetsPrefix: string;
  /** Where rendered videos wait, e.g. "social-media/temp/". */
  tempPrefix: string;
  templates: VideoTemplate[];
  /** Themes that may show events earlier videos showed. */
  reminderThemes: VideoTheme[];
  mascotFormat: AnimatedFormat;
  /** A reel also shows in the feed grid, not only in Reels. */
  shareToFeed: boolean;
  trendingMusic: boolean;
  apify: boolean;
  monthlyApiBudgetUsd: number;
  trendsActor: string | null;
  trendsInput: Record<string, unknown>;
  /** When the weekly trend refresh runs: weekday 0–6 and "HH:MM". */
  musicRefreshAt: { weekday: number; time: string };
  remotionLicenseKey: string | null;
  chromiumGl: 'swangle' | null;
  /** Renders faster with twice the memory; off by default. */
  parallelEncoding: boolean;
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function socialVideoConfig(env: NodeJS.ProcessEnv = process.env): {
  config: SocialVideoConfig;
  warnings: string[];
} {
  const warnings: string[] = [];
  const read = (name: string) => env[`SOCIAL_VIDEO_${name}`]?.trim();
  const flag = (name: string, fallback: boolean) => {
    const value = read(name)?.toLowerCase();
    if (value === undefined || value === '') return fallback;
    if (['true', '1', 'yes', 'on'].includes(value)) return true;
    if (['false', '0', 'no', 'off'].includes(value)) return false;
    warnings.push(`SOCIAL_VIDEO_${name}: "${value}" is not true or false`);
    return fallback;
  };
  const number = (name: string, fallback: number, min: number, max: number) => {
    const value = read(name);
    if (value === undefined || value === '') return fallback;
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max)
      return parsed;
    warnings.push(
      `SOCIAL_VIDEO_${name}: "${value}" is not between ${min} and ${max}`,
    );
    return fallback;
  };
  const integer = (name: string, fallback: number, min: number, max: number) =>
    Math.round(number(name, fallback, min, max));
  const time = (name: string, fallback: string) => {
    const value = read(name);
    const parsed = parseTimeOfDay(value, '');
    if (value && !parsed) {
      warnings.push(`SOCIAL_VIDEO_${name}: "${value}" is not HH:MM`);
    }
    return parsed || fallback;
  };
  const prefix = (name: string, fallback: string) => {
    const value = read(name) || fallback;
    return value.endsWith('/') ? value : `${value}/`;
  };

  const schedule = parseVideoSchedule(env.SOCIAL_VIDEO_SCHEDULE);
  if (schedule.invalid.length > 0) {
    warnings.push(
      `SOCIAL_VIDEO_SCHEDULE: left out ${schedule.invalid.join(', ')}`,
    );
  }

  let timeZone = read('TIMEZONE') || POST_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
  } catch {
    warnings.push(`SOCIAL_VIDEO_TIMEZONE: "${timeZone}" is not a time zone`);
    timeZone = POST_TIME_ZONE;
  }

  const minEvents = integer('MIN_EVENTS', 3, 1, 10);
  const maxEvents = Math.max(minEvents, integer('MAX_EVENTS', 5, 1, 10));
  const width = integer('WIDTH', 1080, 540, 1920);
  const height = integer('HEIGHT', 1920, 960, 3840);

  const templates = (read('TEMPLATES') || 'night,pop')
    .split(',')
    .map((t) => t.trim())
    .filter((t): t is VideoTemplate => t === 'night' || t === 'pop');
  const reminderThemes = (read('REMINDER_THEMES') ?? 'tonight')
    .split(',')
    .map((t) => t.trim())
    .filter(isVideoTheme);

  const assetsPrefix = prefix('ASSETS_PREFIX', 'social-media/assets/');
  let tempPrefix = prefix('TEMP_PREFIX', 'social-media/temp/');
  if (
    tempPrefix.startsWith(assetsPrefix) ||
    assetsPrefix.startsWith(tempPrefix)
  ) {
    // Cleaning the temporary folder must never reach the permanent assets.
    warnings.push(
      'SOCIAL_VIDEO_TEMP_PREFIX overlaps the assets; using the default',
    );
    tempPrefix = 'social-media/temp/';
  }

  let trendsInput: Record<string, unknown> = { country: 'RS', limit: 20 };
  const rawInput = read('TRENDS_APIFY_INPUT');
  if (rawInput) {
    try {
      const parsed: unknown = JSON.parse(rawInput);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        trendsInput = parsed as Record<string, unknown>;
      } else throw new Error('not an object');
    } catch {
      warnings.push('SOCIAL_VIDEO_TRENDS_APIFY_INPUT is not a JSON object');
    }
  }

  const musicSearches = parseMusicSearches(read('INSTAGRAM_MUSIC_SEARCHES'));
  if (musicSearches.warning) {
    warnings.push(
      `SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES ${musicSearches.warning}`,
    );
  }

  const refresh = /^(\w{3})\s+(\d{1,2}:\d{2})$/.exec(
    (read('MUSIC_REFRESH_AT') || 'mon 07:00').toLowerCase(),
  );
  const refreshDay = refresh ? WEEKDAYS.indexOf(refresh[1]) : -1;
  if (!refresh || refreshDay === -1) {
    warnings.push('SOCIAL_VIDEO_MUSIC_REFRESH_AT is not like "mon 07:00"');
  }

  return {
    config: {
      enabled: flag('ENABLED', true),
      dryRun: flag('DRY_RUN', false),
      instagram: flag('INSTAGRAM_ENABLED', true),
      requireApproval: flag('REQUIRE_APPROVAL', false),
      instagramMusic: flag('INSTAGRAM_MUSIC', true),
      instagramMusicSearches: musicSearches.searches,
      schedule,
      timeZone,
      generateAt: time('GENERATE_AT', '09:00'),
      publishAt: time('PUBLISH_AT', '12:00'),
      minEvents,
      maxEvents,
      width,
      height,
      fps: integer('FPS', 30, 24, 60),
      renderConcurrency: integer('RENDER_CONCURRENCY', 1, 1, 8),
      renderTimeoutMs: integer('RENDER_TIMEOUT_SECONDS', 600, 60, 3600) * 1000,
      maxRetries: integer('MAX_RETRIES', 3, 1, 10),
      retentionHours: integer('TEMP_RETENTION_HOURS', 72, 1, 720),
      assetsPrefix,
      tempPrefix,
      templates: templates.length > 0 ? templates : ['night'],
      reminderThemes,
      mascotFormat: read('MASCOT_FORMAT') === 'gif' ? 'gif' : 'webm',
      shareToFeed: flag('SHARE_TO_FEED', true),
      trendingMusic: flag('TRENDING_MUSIC_ENABLED', false),
      apify: flag('APIFY_ENABLED', false),
      monthlyApiBudgetUsd: number('MONTHLY_API_BUDGET_USD', 0, 0, 100),
      trendsActor: read('TRENDS_APIFY_ACTOR') || null,
      trendsInput,
      musicRefreshAt:
        refresh && refreshDay !== -1
          ? { weekday: refreshDay, time: parseTimeOfDay(refresh[2], '07:00') }
          : { weekday: 1, time: '07:00' },
      remotionLicenseKey: read('REMOTION_LICENSE_KEY') || null,
      chromiumGl: read('CHROMIUM_GL') === 'swangle' ? 'swangle' : null,
      parallelEncoding: flag('PARALLEL_ENCODING', false),
    },
    warnings,
  };
}
