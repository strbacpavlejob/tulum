import { Injectable } from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';
import type { MusicPlatform } from './music-library';
import type { VideoTemplate, VideoTheme } from './video-props';

/*
 * The videos and where each went
 * (migrations/20261130105932_social_media_videos.sql). Every change of
 * status is a compare-and-set update: it names the statuses the row may be
 * in, and reports whether it changed it, so two runs can't both take a step.
 */

const VIDEOS = 'social_media_videos';
const PUBLICATIONS = 'social_media_video_publications';

/* The columns take 1,000 characters. */
const MAX_ERROR_LENGTH = 500;

export type RenderStatus =
  | 'pending'
  | 'rendering'
  | 'rendered'
  | 'failed'
  | 'abandoned';

export type CleanupStatus = 'retained' | 'pending' | 'cleaned_up' | 'failed';

export type PublicationStatus =
  | 'awaiting_approval'
  | 'ready'
  | 'publishing'
  | 'processing'
  | 'published'
  | 'failed'
  | 'unknown'
  | 'manual'
  | 'abandoned';

export type VideoPlatform = MusicPlatform;

/** What a video showed, kept after its events are deleted. */
export interface VideoEventSnapshot {
  id: string;
  title: string;
  venueId: string;
  venue: string;
  venueType: string;
  startsAt: string;
}

export interface VideoMusicRecord {
  /** instagram: Instagram adds its track when it publishes the reel (the
   * file is silent); library and default: the file carries the track. */
  source: 'instagram' | 'library' | 'default' | 'none';
  trackId?: string;
  title?: string;
  artist?: string;
  license?: string;
  /** The credit the captions carry, when the license asks for one. */
  credit?: string | null;
  bpm?: number | null;
  /** Why there is no track. */
  reason?: string;
  /** For the manual TikTok post: what to pick in the app. */
  tiktokHint?: string;
  instagram?: InstagramMusicRecord;
}

/** The track from Instagram's library a reel goes out with. */
export interface InstagramMusicRecord {
  audioId: string;
  coverUrl: string | null;
  /** Lasts about a day and a half from pickedAt. */
  previewUrl: string | null;
  durationSeconds: number | null;
  /** The search that found it, or "trending". */
  query: string;
  trending: boolean;
  pickedAt: string;
  /** Why Instagram refused it; the reel then went out without it. */
  dropped?: string;
  /** What Instagram says the published reel plays: MUSIC or ORIGINAL_SOUND. */
  publishedAudio?: string | null;
}

export interface VideoMascotRecord {
  scene: string;
  key: string | null;
  format: string;
}

export interface PublicationRecord {
  id: string;
  videoId: string;
  platform: VideoPlatform;
  mode: 'api' | 'manual';
  status: PublicationStatus;
  caption: string | null;
  publishAfter: string;
  containerId: string | null;
  mediaId: string | null;
  permalink: string | null;
  attempts: number;
  nextAttemptAt: string | null;
  attemptStartedAt: string | null;
  error: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  abandonedAt: string | null;
  createdAt: string;
}

export interface VideoRecord {
  id: string;
  videoKey: string;
  theme: VideoTheme;
  videoDate: string;
  template: VideoTemplate;
  script: { title?: string; subtitle?: string; cta?: string };
  eventIds: string[];
  events: VideoEventSnapshot[];
  mascots: VideoMascotRecord[];
  music: VideoMusicRecord | null;
  renderStatus: RenderStatus;
  renderAttempts: number;
  renderError: string | null;
  renderStartedAt: string | null;
  renderedAt: string | null;
  renderMs: number | null;
  nextAttemptAt: string | null;
  videoObjectKey: string | null;
  coverObjectKey: string | null;
  videoBytes: number | null;
  durationSeconds: number | null;
  cleanupStatus: CleanupStatus;
  cleanupAttempts: number;
  cleanupError: string | null;
  assetsDeletedAt: string | null;
  createdAt: string;
  publications: PublicationRecord[];
}

/** The tables aren't there yet: the migration isn't applied. */
export class SocialVideoHistoryMissingError extends Error {
  constructor() {
    super(
      'social_media_videos is missing: apply migrations/20261130105932_social_media_videos.sql',
    );
  }
}

/** Column values for an update, by column name. */
export type VideoChanges = Record<string, unknown>;

const VIDEO_COLUMNS = `*, ${PUBLICATIONS}(*)`;

@Injectable()
export class SocialVideoHistoryService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  /** Throws SocialVideoHistoryMissingError when the tables aren't there. */
  async check(): Promise<void> {
    const { error } = await this.db
      .from(VIDEOS)
      .select('id', { count: 'exact', head: true })
      .limit(1);
    if (error) throw historyError(error, 'read the videos');
  }

  /**
   * Adds a video in render_status 'rendering', or returns null when a video
   * with its key exists: the unique key makes the claim atomic.
   */
  async claimVideo(video: {
    videoKey: string;
    theme: VideoTheme;
    videoDate: string;
    template: VideoTemplate;
    now: Date;
  }): Promise<VideoRecord | null> {
    const { data, error } = await this.db
      .from(VIDEOS)
      .upsert(
        {
          video_key: video.videoKey,
          theme: video.theme,
          video_date: video.videoDate,
          template: video.template,
          render_status: 'rendering',
          render_attempts: 1,
          render_started_at: video.now.toISOString(),
        },
        { onConflict: 'video_key', ignoreDuplicates: true },
      )
      .select(VIDEO_COLUMNS);
    if (error) throw historyError(error, 'add the video');
    const [row] = (data ?? []) as unknown as VideoRow[];
    return row ? toVideo(row) : null;
  }

  async videoByKey(videoKey: string): Promise<VideoRecord | null> {
    const { data, error } = await this.db
      .from(VIDEOS)
      .select(VIDEO_COLUMNS)
      .eq('video_key', videoKey)
      .maybeSingle<VideoRow>();
    if (error) throw historyError(error, 'read the video');
    return data ? toVideo(data) : null;
  }

  async video(id: string): Promise<VideoRecord | null> {
    const { data, error } = await this.db
      .from(VIDEOS)
      .select(VIDEO_COLUMNS)
      .eq('id', id)
      .maybeSingle<VideoRow>();
    if (error) throw historyError(error, 'read the video');
    return data ? toVideo(data) : null;
  }

  /** Videos for dates from `sinceDate` (YYYY-MM-DD), newest first. */
  async videosSince(sinceDate: string, limit = 60): Promise<VideoRecord[]> {
    const { data, error } = await this.db
      .from(VIDEOS)
      .select(VIDEO_COLUMNS)
      .gte('video_date', sinceDate)
      .order('video_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw historyError(error, 'read the recent videos');
    return ((data ?? []) as unknown as VideoRow[]).map(toVideo);
  }

  /** Videos whose temporary files are still in R2. */
  async videosWithFiles(): Promise<VideoRecord[]> {
    const { data, error } = await this.db
      .from(VIDEOS)
      .select(VIDEO_COLUMNS)
      .or('video_object_key.not.is.null,cover_object_key.not.is.null')
      .order('created_at', { ascending: true })
      .limit(200);
    if (error) throw historyError(error, 'read the videos with files');
    return ((data ?? []) as unknown as VideoRow[]).map(toVideo);
  }

  /** Videos whose render failed or stopped and may be tried again. */
  async unfinishedRenders(): Promise<VideoRecord[]> {
    const { data, error } = await this.db
      .from(VIDEOS)
      .select(VIDEO_COLUMNS)
      .in('render_status', ['rendering', 'failed'])
      .order('created_at', { ascending: true })
      .limit(20);
    if (error) throw historyError(error, 'read the unfinished renders');
    return ((data ?? []) as unknown as VideoRow[]).map(toVideo);
  }

  /** Publications that still need a step: not published or abandoned. */
  async openPublications(): Promise<PublicationRecord[]> {
    const { data, error } = await this.db
      .from(PUBLICATIONS)
      .select('*')
      .not('status', 'in', '("published","abandoned")')
      .order('created_at', { ascending: true })
      .limit(50);
    if (error) throw historyError(error, 'read the open publications');
    return ((data ?? []) as unknown as PublicationRow[]).map(toPublication);
  }

  /**
   * Updates a video if its render and cleanup statuses are among the given
   * ones; true when it did.
   */
  async updateVideo(
    id: string,
    changes: VideoChanges,
    expect: { render?: RenderStatus[]; cleanup?: CleanupStatus[] } = {},
  ): Promise<boolean> {
    let query = this.db
      .from(VIDEOS)
      .update({ ...trimErrors(changes), updated_at: new Date().toISOString() })
      .eq('id', id);
    if (expect.render) query = query.in('render_status', expect.render);
    if (expect.cleanup) query = query.in('cleanup_status', expect.cleanup);
    const { data, error } = await query.select('id');
    if (error) throw historyError(error, 'update the video');
    return (data ?? []).length > 0;
  }

  /** Adds a video's publications; a platform it has already is left. */
  async addPublications(
    videoId: string,
    publications: {
      platform: VideoPlatform;
      mode: 'api' | 'manual';
      status: PublicationStatus;
      caption: string;
      publishAfter: Date;
    }[],
  ): Promise<void> {
    if (publications.length === 0) return;
    const { error } = await this.db.from(PUBLICATIONS).upsert(
      publications.map((p) => ({
        video_id: videoId,
        platform: p.platform,
        mode: p.mode,
        status: p.status,
        caption: p.caption,
        publish_after: p.publishAfter.toISOString(),
      })),
      { onConflict: 'video_id,platform', ignoreDuplicates: true },
    );
    if (error) throw historyError(error, 'add the publications');
  }

  /**
   * Updates a publication if its status is one of `from`; true when it did.
   */
  async updatePublication(
    id: string,
    from: PublicationStatus[],
    changes: VideoChanges,
  ): Promise<boolean> {
    const { data, error } = await this.db
      .from(PUBLICATIONS)
      .update({ ...trimErrors(changes), updated_at: new Date().toISOString() })
      .eq('id', id)
      .in('status', from)
      .select('id');
    if (error) throw historyError(error, 'update the publication');
    return (data ?? []).length > 0;
  }
}

interface PublicationRow {
  id: string;
  video_id: string;
  platform: VideoPlatform;
  mode: 'api' | 'manual';
  status: PublicationStatus;
  caption: string | null;
  publish_after: string;
  container_id: string | null;
  media_id: string | null;
  permalink: string | null;
  attempts: number;
  next_attempt_at: string | null;
  attempt_started_at: string | null;
  error: string | null;
  approved_at: string | null;
  published_at: string | null;
  abandoned_at: string | null;
  created_at: string;
}

interface VideoRow {
  id: string;
  video_key: string;
  theme: VideoTheme;
  video_date: string;
  template: VideoTemplate;
  script: VideoRecord['script'] | null;
  event_ids: string[] | null;
  events: VideoEventSnapshot[] | null;
  mascots: VideoMascotRecord[] | null;
  music: VideoMusicRecord | null;
  render_status: RenderStatus;
  render_attempts: number;
  render_error: string | null;
  render_started_at: string | null;
  rendered_at: string | null;
  render_ms: number | null;
  next_attempt_at: string | null;
  video_object_key: string | null;
  cover_object_key: string | null;
  video_bytes: number | string | null;
  duration_seconds: number | string | null;
  cleanup_status: CleanupStatus;
  cleanup_attempts: number;
  cleanup_error: string | null;
  assets_deleted_at: string | null;
  created_at: string;
  social_media_video_publications?: PublicationRow[] | null;
}

function toPublication(row: PublicationRow): PublicationRecord {
  return {
    id: row.id,
    videoId: row.video_id,
    platform: row.platform,
    mode: row.mode,
    status: row.status,
    caption: row.caption,
    publishAfter: row.publish_after,
    containerId: row.container_id,
    mediaId: row.media_id,
    permalink: row.permalink,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
    attemptStartedAt: row.attempt_started_at,
    error: row.error,
    approvedAt: row.approved_at,
    publishedAt: row.published_at,
    abandonedAt: row.abandoned_at,
    createdAt: row.created_at,
  };
}

function toVideo(row: VideoRow): VideoRecord {
  const numberOrNull = (value: number | string | null) =>
    value === null ? null : Number(value);
  return {
    id: row.id,
    videoKey: row.video_key,
    theme: row.theme,
    videoDate: row.video_date,
    template: row.template,
    script: row.script ?? {},
    eventIds: row.event_ids ?? [],
    events: row.events ?? [],
    mascots: row.mascots ?? [],
    music: row.music,
    renderStatus: row.render_status,
    renderAttempts: row.render_attempts,
    renderError: row.render_error,
    renderStartedAt: row.render_started_at,
    renderedAt: row.rendered_at,
    renderMs: row.render_ms,
    nextAttemptAt: row.next_attempt_at,
    videoObjectKey: row.video_object_key,
    coverObjectKey: row.cover_object_key,
    videoBytes: numberOrNull(row.video_bytes),
    durationSeconds: numberOrNull(row.duration_seconds),
    cleanupStatus: row.cleanup_status,
    cleanupAttempts: row.cleanup_attempts,
    cleanupError: row.cleanup_error,
    assetsDeletedAt: row.assets_deleted_at,
    createdAt: row.created_at,
    publications: (row.social_media_video_publications ?? []).map(
      toPublication,
    ),
  };
}

function trimErrors(changes: VideoChanges): VideoChanges {
  const trimmed = { ...changes };
  for (const column of ['error', 'render_error', 'cleanup_error']) {
    const value = trimmed[column];
    if (typeof value === 'string') {
      trimmed[column] = value.slice(0, MAX_ERROR_LENGTH);
    }
  }
  return trimmed;
}

function historyError(
  error: { code?: string; message: string },
  what: string,
): Error {
  return isMissingTableOrColumn(error)
    ? new SocialVideoHistoryMissingError()
    : new Error(`Couldn't ${what} in ${VIDEOS}: ${error.message}`);
}
