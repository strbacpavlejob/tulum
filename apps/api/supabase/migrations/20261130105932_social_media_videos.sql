-- Migration: the daily short videos (Instagram Reels, TikTok) and where each
-- went, kept apart from social_media_publications.
--
-- social_media_publications lets an event be promoted once on Instagram, in
-- a story or a feed post (its unique key is event and platform). Videos have
-- their own budget: a reel may show an event a story showed. So they get two
-- tables of their own, in the same style.
--
-- social_media_videos: a row per video. video_key makes the day's scheduled
-- video unique (video:2026-12-01; a manual one adds its run), so two runs
-- can't render the same day. render_status follows the render (pending,
-- rendering, rendered, failed, abandoned), cleanup_status the temporary MP4
-- and cover in R2 (retained, pending, cleaned_up, failed). The object keys
-- are cleared once the files are deleted; the row stays as the history,
-- with the events, capybaras and music the video used.
--
-- social_media_video_publications: a row per video and platform, so a
-- failure on one platform never holds up the other. status follows the
-- publication: awaiting_approval, ready, publishing, processing (Instagram
-- is processing the container), published, failed (tried again later),
-- unknown (Instagram gave no clear answer; reconciled before any retry),
-- manual (TikTok: waiting for an admin to post it in the app) and
-- abandoned. The API moves a row from one status to the next with
-- compare-and-set updates, so two workers can't publish it twice.
--
-- Rows of a video go with it (ON DELETE CASCADE). event_ids has no foreign
-- key (arrays can't); events also holds titles and venues, so the history
-- reads well after old events are deleted.
--
-- The API works before this is applied: the videos log not-configured and
-- render nothing, and dry runs still work. Like
-- 20261126213507_social_media_publications.sql: RLS on with no policies, and
-- only the service role (the API) has grants, since Supabase gives new
-- tables none from 2026-10-30. Safe to re-run.

BEGIN;

CREATE TABLE IF NOT EXISTS public.social_media_videos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  video_key text NOT NULL,
  theme text NOT NULL,
  -- The Belgrade date the video is for.
  video_date date NOT NULL,
  template text NOT NULL,
  -- The intro's title, its subtitle and the outro's call to action.
  script jsonb NOT NULL DEFAULT '{}'::jsonb,
  event_ids uuid[] NOT NULL DEFAULT '{}',
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  mascots jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- The track, its license and credit, or why there is none.
  music jsonb,
  render_status text NOT NULL DEFAULT 'pending',
  render_attempts integer NOT NULL DEFAULT 0,
  render_error text,
  render_started_at timestamptz,
  rendered_at timestamptz,
  render_ms integer,
  -- When a failed render is tried again.
  next_attempt_at timestamptz,
  video_object_key text,
  cover_object_key text,
  video_bytes bigint,
  duration_seconds numeric(6, 2),
  cleanup_status text NOT NULL DEFAULT 'retained',
  cleanup_attempts integer NOT NULL DEFAULT 0,
  cleanup_error text,
  assets_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_media_videos_pkey PRIMARY KEY (id),
  CONSTRAINT social_media_videos_video_key_key UNIQUE (video_key),
  CONSTRAINT social_media_videos_video_key_length_check
    CHECK (char_length(video_key) <= 100),
  CONSTRAINT social_media_videos_theme_check
    CHECK (theme IN ('week', 'culture', 'food', 'bars', 'clubs', 'tonight')),
  CONSTRAINT social_media_videos_template_check
    CHECK (template IN ('night', 'pop')),
  CONSTRAINT social_media_videos_render_status_check
    CHECK (render_status IN
      ('pending', 'rendering', 'rendered', 'failed', 'abandoned')),
  CONSTRAINT social_media_videos_cleanup_status_check
    CHECK (cleanup_status IN ('retained', 'pending', 'cleaned_up', 'failed')),
  CONSTRAINT social_media_videos_rendered_check
    CHECK (render_status <> 'rendered' OR rendered_at IS NOT NULL),
  CONSTRAINT social_media_videos_cleaned_up_check
    CHECK (
      cleanup_status <> 'cleaned_up'
      OR (video_object_key IS NULL AND cover_object_key IS NULL
          AND assets_deleted_at IS NOT NULL)
    ),
  CONSTRAINT social_media_videos_attempts_check
    CHECK (render_attempts >= 0 AND cleanup_attempts >= 0),
  CONSTRAINT social_media_videos_error_length_check
    CHECK (char_length(render_error) <= 1000
      AND char_length(cleanup_error) <= 1000)
);

CREATE TABLE IF NOT EXISTS public.social_media_video_publications (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL,
  platform text NOT NULL,
  -- api: the API publishes it; manual: an admin posts it and confirms.
  mode text NOT NULL,
  status text NOT NULL,
  caption text,
  -- Not published before this (the schedule's publishing time).
  publish_after timestamptz NOT NULL,
  -- Instagram's container while it is processed.
  container_id text,
  media_id text,
  permalink text,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  -- When the current attempt started, to find the post when reconciling.
  attempt_started_at timestamptz,
  error text,
  approved_at timestamptz,
  published_at timestamptz,
  abandoned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_media_video_publications_pkey PRIMARY KEY (id),
  CONSTRAINT social_media_video_publications_video_id_fkey
    FOREIGN KEY (video_id)
    REFERENCES public.social_media_videos (id) ON DELETE CASCADE,
  -- Its index leads with video_id, so it serves the foreign key too.
  CONSTRAINT social_media_video_publications_video_platform_key
    UNIQUE (video_id, platform),
  CONSTRAINT social_media_video_publications_platform_check
    CHECK (platform IN ('instagram', 'tiktok')),
  CONSTRAINT social_media_video_publications_mode_check
    CHECK (mode IN ('api', 'manual')),
  CONSTRAINT social_media_video_publications_status_check
    CHECK (status IN ('awaiting_approval', 'ready', 'publishing',
      'processing', 'published', 'failed', 'unknown', 'manual', 'abandoned')),
  CONSTRAINT social_media_video_publications_published_check
    CHECK (status <> 'published' OR published_at IS NOT NULL),
  CONSTRAINT social_media_video_publications_abandoned_check
    CHECK (status <> 'abandoned' OR abandoned_at IS NOT NULL),
  CONSTRAINT social_media_video_publications_attempts_check
    CHECK (attempts >= 0),
  CONSTRAINT social_media_video_publications_caption_length_check
    CHECK (char_length(caption) <= 2200),
  CONSTRAINT social_media_video_publications_error_length_check
    CHECK (char_length(error) <= 1000)
);

-- The job reads the last two weeks' videos, to avoid repeats.
CREATE INDEX IF NOT EXISTS social_media_videos_date_idx
  ON public.social_media_videos USING btree (video_date DESC);

-- The heartbeat looks for publications that still need something.
CREATE INDEX IF NOT EXISTS social_media_video_publications_open_idx
  ON public.social_media_video_publications USING btree (status)
  WHERE status NOT IN ('published', 'abandoned');

ALTER TABLE public.social_media_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_media_video_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.social_media_videos FROM anon, authenticated;
REVOKE ALL ON TABLE public.social_media_video_publications
  FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.social_media_videos TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.social_media_video_publications TO service_role;

COMMIT;

-- Check after applying:
-- SELECT conrelid::regclass, count(*) FROM pg_constraint
-- WHERE conrelid IN ('public.social_media_videos'::regclass,
--                    'public.social_media_video_publications'::regclass)
-- GROUP BY 1;                         -- expect 11 constraints each (PG 17)
-- SELECT table_name, grantee, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE table_schema = 'public' AND table_name LIKE 'social_media_video%';
--                 -- expect service_role SELECT, INSERT, UPDATE, DELETE each
--
-- The last videos and where they went:
-- SELECT v.video_date, v.theme, v.render_status, v.cleanup_status,
--        p.platform, p.status, p.permalink
-- FROM public.social_media_videos v
-- LEFT JOIN public.social_media_video_publications p ON p.video_id = v.id
-- ORDER BY v.video_date DESC LIMIT 30;
--
-- To undo:
-- DROP TABLE IF EXISTS public.social_media_video_publications;
-- DROP TABLE IF EXISTS public.social_media_videos;
