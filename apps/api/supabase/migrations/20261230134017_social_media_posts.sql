-- Migration: a ledger of every media item Tulum's API puts on Instagram,
-- with what becomes of it, so that expired posts can be taken down and
-- lasting ones never are (docs/instagram-content-lifecycle.md).
--
-- social_media_posts: a row per media item the API publishes. A carousel's
-- row is its parent media; a story or a reel is its own. The carousels and
-- stories write their row ('publishing') before media_publish and record
-- Instagram's answer on it: 'published' with the media ID, 'failed'
-- (nothing went out) or 'unknown' (no clear answer, so the post may be up).
-- The reels write theirs once they are up. Rows come only from the API's
-- publishers (source 'publisher'): posts made by hand in the app, and posts
-- from before this table, are never in it, so nothing reading it can touch
-- them. Adding older posts would take its own migration and approval.
--
-- lifecycle is set when the row is made and never changes:
--   evergreen  stays up for good (venue features): never taken down;
--   weekly     belongs to a Belgrade week (Monday to Sunday) and expires the
--              Monday after it, at 06:00;
--   seasonal   belongs to a campaign (campaign_id, e.g. New Year) and
--              expires once it is over, plus a grace period;
--   daily      belongs to one night (the tonight reel) and expires the next
--              morning;
--   ephemeral  Instagram itself removes it after 24 hours (Stories): never
--              taken down by the API.
-- expires_at is null exactly for evergreen and ephemeral rows, and once set
-- can only move later.
--
-- media_id_source says how the media ID is known: publish_response
-- (Instagram's own answer to media_publish), recovered (found on the
-- account after an unclear answer: the container was published and exactly
-- one post matched it), or confirmed (by a person). Only a publish_response
-- or confirmed ID may be deleted through Instagram's API.
--
-- removal_status follows taking a post down (the cleanup job comes later):
--   none       not removable: evergreen, ephemeral, or not known to be up;
--   scheduled  up and removable, waiting for expires_at;
--   removing   a cleanup run claimed it, to delete through Instagram's API;
--   manual     due, on the list for a person to archive or delete in the app;
--   removed    gone from the account (removal_method says how);
--   kept       a person chose to keep it up.
--
-- The guard trigger keeps a row's identity and lifecycle as they were made,
-- keeps a known media ID, lets expires_at only move later, keeps
-- 'published' and 'removed' final, and refuses to delete a row whose post
-- is or may be on Instagram. events and venue are snapshots, without
-- foreign keys, so the ledger outlives the events and venues it showed.
--
-- The API works before this is applied: it logs that the ledger is missing
-- and publishes as before. RLS on with no policies, and only the service
-- role (the API) has grants, since Supabase gives new tables none from
-- 2026-10-30. Safe to re-run.

BEGIN;

CREATE TABLE IF NOT EXISTS public.social_media_posts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  platform text NOT NULL DEFAULT 'instagram',
  source text NOT NULL DEFAULT 'publisher',
  -- The Instagram account the media is on, once Instagram has answered.
  account_id text,
  -- weekly_post, campaign_post, story, campaign_story, reel, ...
  content_type text NOT NULL,
  -- The post's kind or the reel's theme: week, bars, tonight, new-year, ...
  kind text,
  -- A seasonal row's campaign, e.g. new-year-2026.
  campaign_id text,
  media_format text NOT NULL,
  lifecycle text NOT NULL,
  -- The Belgrade date the content is for: the post's day, the reel's date.
  content_date date NOT NULL,
  -- The run that published it, as in social_media_publications, e.g.
  -- feed:2026-12-28:week:mjb1x2k.
  run_key text NOT NULL,
  -- Content that may go out only once names itself here: a second row with
  -- the same key is refused while the first is up, or may be.
  dedupe_key text,
  caption text,
  -- A carousel's items (slides).
  item_count integer,
  -- What it showed: [{"id", "title", "venueId", "venue", "startsAt", ...}].
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- A venue feature's venue.
  venue jsonb,
  -- A reel's video (social_media_videos.id).
  video_id uuid,
  publication_status text NOT NULL DEFAULT 'publishing',
  -- The container media_publish was called with.
  container_id text,
  media_id text,
  media_id_source text,
  permalink text,
  publish_started_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  publication_error text,
  -- What recovering an unclear publication found: the container's status,
  -- the account's posts that could be it, and why none was taken.
  recovery jsonb,
  recovery_attempts integer NOT NULL DEFAULT 0,
  recovery_checked_at timestamptz,
  expires_at timestamptz,
  removal_status text NOT NULL DEFAULT 'none',
  removal_method text,
  removal_attempts integer NOT NULL DEFAULT 0,
  next_removal_at timestamptz,
  removal_claim_token uuid,
  removal_claimed_at timestamptz,
  removal_error text,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_media_posts_pkey PRIMARY KEY (id),
  CONSTRAINT social_media_posts_platform_check
    CHECK (platform IN ('instagram')),
  CONSTRAINT social_media_posts_source_check
    CHECK (source IN ('publisher')),
  CONSTRAINT social_media_posts_content_type_check
    CHECK (content_type ~ '^[a-z][a-z_]{0,39}$'),
  CONSTRAINT social_media_posts_kind_check
    CHECK (kind ~ '^[a-z][a-z0-9-]{0,39}$'),
  CONSTRAINT social_media_posts_campaign_id_check
    CHECK (campaign_id ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  CONSTRAINT social_media_posts_media_format_check
    CHECK (media_format IN ('carousel', 'image', 'story', 'reel')),
  CONSTRAINT social_media_posts_lifecycle_check
    CHECK (lifecycle IN
      ('evergreen', 'weekly', 'seasonal', 'daily', 'ephemeral')),
  -- Weekly, seasonal and daily content expires; evergreen and ephemeral
  -- content doesn't.
  CONSTRAINT social_media_posts_expiry_check
    CHECK ((expires_at IS NULL) = (lifecycle IN ('evergreen', 'ephemeral'))),
  -- Evergreen and ephemeral media are never taken down.
  CONSTRAINT social_media_posts_lasting_check
    CHECK (lifecycle NOT IN ('evergreen', 'ephemeral')
      OR removal_status = 'none'),
  CONSTRAINT social_media_posts_seasonal_check
    CHECK (lifecycle <> 'seasonal' OR campaign_id IS NOT NULL),
  CONSTRAINT social_media_posts_publication_status_check
    CHECK (publication_status IN
      ('publishing', 'published', 'failed', 'unknown')),
  CONSTRAINT social_media_posts_media_id_source_check
    CHECK (media_id_source IN ('publish_response', 'recovered', 'confirmed')),
  CONSTRAINT social_media_posts_media_id_check
    CHECK ((media_id IS NULL) = (media_id_source IS NULL)),
  CONSTRAINT social_media_posts_published_check
    CHECK (publication_status <> 'published'
      OR (media_id IS NOT NULL AND published_at IS NOT NULL)),
  CONSTRAINT social_media_posts_removal_status_check
    CHECK (removal_status IN
      ('none', 'scheduled', 'removing', 'manual', 'removed', 'kept')),
  -- Only a post known to be up can be taken down, or kept.
  CONSTRAINT social_media_posts_removable_check
    CHECK (removal_status = 'none' OR publication_status = 'published'),
  -- Instagram's API only deletes media whose ID Instagram or a person gave.
  CONSTRAINT social_media_posts_removing_check
    CHECK (removal_status <> 'removing'
      OR (media_id_source IN ('publish_response', 'confirmed')
        AND removal_claim_token IS NOT NULL
        AND removal_claimed_at IS NOT NULL)),
  CONSTRAINT social_media_posts_removed_check
    CHECK (removal_status <> 'removed'
      OR (removed_at IS NOT NULL AND removal_method IS NOT NULL)),
  CONSTRAINT social_media_posts_removal_method_check
    CHECK (removal_method IN ('api', 'manual', 'already_gone')),
  CONSTRAINT social_media_posts_api_removal_check
    CHECK (removal_method <> 'api'
      OR media_id_source IN ('publish_response', 'confirmed')),
  CONSTRAINT social_media_posts_item_count_check
    CHECK (item_count BETWEEN 1 AND 20),
  CONSTRAINT social_media_posts_events_check
    CHECK (jsonb_typeof(events) = 'array'),
  CONSTRAINT social_media_posts_attempts_check
    CHECK (recovery_attempts >= 0 AND removal_attempts >= 0),
  CONSTRAINT social_media_posts_length_check
    CHECK (char_length(account_id) <= 64
      AND char_length(run_key) <= 120
      AND char_length(dedupe_key) <= 200
      AND char_length(caption) <= 2200
      AND char_length(container_id) <= 64
      AND char_length(media_id) <= 64
      AND char_length(permalink) <= 300
      AND char_length(publication_error) <= 1000
      AND char_length(removal_error) <= 1000)
);

-- One row per media item.
CREATE UNIQUE INDEX IF NOT EXISTS social_media_posts_media_key
  ON public.social_media_posts USING btree (platform, media_id)
  WHERE media_id IS NOT NULL;

-- Content that goes out once: one row while it is up, or may be.
CREATE UNIQUE INDEX IF NOT EXISTS social_media_posts_dedupe_key
  ON public.social_media_posts USING btree (platform, dedupe_key)
  WHERE dedupe_key IS NOT NULL
    AND publication_status IN ('publishing', 'published', 'unknown');

-- The cleanup looks for removable posts that are due.
CREATE INDEX IF NOT EXISTS social_media_posts_due_idx
  ON public.social_media_posts USING btree (expires_at)
  WHERE removal_status IN ('scheduled', 'removing', 'manual');

-- The recovery looks for publications without a clear outcome.
CREATE INDEX IF NOT EXISTS social_media_posts_open_idx
  ON public.social_media_posts USING btree (publish_started_at)
  WHERE publication_status IN ('publishing', 'unknown');

-- The admin list, newest first.
CREATE INDEX IF NOT EXISTS social_media_posts_created_at_idx
  ON public.social_media_posts USING btree (created_at DESC);

CREATE OR REPLACE FUNCTION public.social_media_posts_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.publication_status IN ('published', 'unknown') THEN
      RAISE EXCEPTION
        'social_media_posts %: a post that is or may be on Instagram stays in the ledger',
        OLD.id;
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.id <> OLD.id
    OR NEW.platform <> OLD.platform
    OR NEW.source <> OLD.source
    OR NEW.content_type <> OLD.content_type
    OR NEW.kind IS DISTINCT FROM OLD.kind
    OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
    OR NEW.media_format <> OLD.media_format
    OR NEW.lifecycle <> OLD.lifecycle
    OR NEW.content_date <> OLD.content_date
    OR NEW.run_key <> OLD.run_key
    OR NEW.dedupe_key IS DISTINCT FROM OLD.dedupe_key
    OR NEW.publish_started_at <> OLD.publish_started_at
    OR NEW.created_at <> OLD.created_at
  THEN
    RAISE EXCEPTION
      'social_media_posts %: what a post is, and its lifecycle, are set when it is made',
      OLD.id;
  END IF;

  IF OLD.account_id IS NOT NULL
    AND NEW.account_id IS DISTINCT FROM OLD.account_id
  THEN
    RAISE EXCEPTION 'social_media_posts %: account_id is set once', OLD.id;
  END IF;

  -- A known media ID stays; a recovered one may be replaced by the one a
  -- person confirms.
  IF OLD.media_id IS NOT NULL
    AND NEW.media_id IS DISTINCT FROM OLD.media_id
    AND NOT (OLD.media_id_source = 'recovered'
      AND NEW.media_id_source = 'confirmed')
  THEN
    RAISE EXCEPTION 'social_media_posts %: media_id is set once', OLD.id;
  END IF;
  IF OLD.media_id_source IN ('publish_response', 'confirmed')
    AND NEW.media_id_source IS DISTINCT FROM OLD.media_id_source
  THEN
    RAISE EXCEPTION
      'social_media_posts %: a media ID from Instagram or a person stays so',
      OLD.id;
  END IF;

  IF OLD.expires_at IS NOT NULL
    AND (NEW.expires_at IS NULL OR NEW.expires_at < OLD.expires_at)
  THEN
    RAISE EXCEPTION
      'social_media_posts %: expires_at can only move later', OLD.id;
  END IF;

  IF OLD.publication_status = 'published'
    AND NEW.publication_status <> 'published'
  THEN
    RAISE EXCEPTION 'social_media_posts %: published is final', OLD.id;
  END IF;
  IF OLD.removal_status = 'removed' AND NEW.removal_status <> 'removed' THEN
    RAISE EXCEPTION 'social_media_posts %: removed is final', OLD.id;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.social_media_posts_guard()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER social_media_posts_guard
  BEFORE UPDATE OR DELETE ON public.social_media_posts
  FOR EACH ROW EXECUTE FUNCTION public.social_media_posts_guard();

ALTER TABLE public.social_media_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.social_media_posts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.social_media_posts TO service_role;

COMMIT;

-- Check after applying:
-- SELECT count(*) FROM pg_constraint
-- WHERE conrelid = 'public.social_media_posts'::regclass;  -- expect 25 (PG 17)
-- SELECT tgname FROM pg_trigger
-- WHERE tgrelid = 'public.social_media_posts'::regclass
--   AND NOT tgisinternal;                     -- expect social_media_posts_guard
-- SELECT grantee, privilege_type FROM information_schema.role_table_grants
-- WHERE table_schema = 'public' AND table_name = 'social_media_posts';
--                    -- expect service_role SELECT, INSERT, UPDATE, DELETE
--
-- What the API published, newest first:
-- SELECT created_at, content_type, kind, lifecycle, publication_status,
--        media_id_source, permalink, expires_at, removal_status
-- FROM public.social_media_posts ORDER BY created_at DESC LIMIT 50;
--
-- To undo (the ledger's rows go with it):
-- DROP TABLE IF EXISTS public.social_media_posts;
-- DROP FUNCTION IF EXISTS public.social_media_posts_guard();
