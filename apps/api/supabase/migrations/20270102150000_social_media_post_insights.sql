-- Migration: what Instagram's insights say about each post on Tulum's
-- account, read by the API two and seven days after the post went up, so
-- that posts can be compared by reach, shares, saves and follows rather
-- than by likes alone (docs/instagram-posts.md#insights).
--
-- social_media_post_insights: a row per media item and capture.
--   capture   day2  read 50 hours after the post went up, once Instagram's
--                   numbers have settled (they lag up to 48 hours);
--             day7  read a week after, and the only read of a post that
--                   was already a week old when first seen (Instagram
--                   keeps a post's insights for two years).
--   media_product_type  FEED (a carousel or an image) or REELS, as
--             Instagram lists the post. Stories aren't read: their insights
--             last 24 hours.
--   metrics   Instagram's answer, metric name to number: views, reach,
--             saved, shares, likes, comments, total_interactions, and
--             follows and profile_visits for a feed post or
--             ig_reels_avg_watch_time (milliseconds) and reels_skip_rate
--             for a reel. A metric Instagram didn't give is left out, and
--             the object is empty when the post had too few viewers for
--             Instagram to show any.
-- Every post on the account is read, whether the API or a person made it:
-- the table only describes posts, and nothing acts on it. Rows come from
-- the API's insights job and are never changed: each capture is read once.

BEGIN;

CREATE TABLE IF NOT EXISTS public.social_media_post_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL DEFAULT 'instagram',
  media_id text NOT NULL,
  media_product_type text NOT NULL,
  media_type text,
  permalink text,
  published_at timestamptz NOT NULL,
  capture text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT social_media_post_insights_platform_check
    CHECK (platform = 'instagram'),
  CONSTRAINT social_media_post_insights_media_id_check
    CHECK (media_id ~ '^[0-9]{1,32}$'),
  CONSTRAINT social_media_post_insights_product_check
    CHECK (media_product_type IN ('FEED', 'REELS')),
  CONSTRAINT social_media_post_insights_capture_check
    CHECK (capture IN ('day2', 'day7')),
  CONSTRAINT social_media_post_insights_metrics_check
    CHECK (jsonb_typeof(metrics) = 'object'),
  CONSTRAINT social_media_post_insights_media_capture_key
    UNIQUE (platform, media_id, capture)
);

CREATE INDEX IF NOT EXISTS social_media_post_insights_published_idx
  ON public.social_media_post_insights (platform, published_at DESC);

ALTER TABLE public.social_media_post_insights ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.social_media_post_insights FROM anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.social_media_post_insights TO service_role;

COMMIT;

-- Check after applying:
-- SELECT count(*) FROM pg_constraint
-- WHERE conrelid = 'public.social_media_post_insights'::regclass;  -- expect 7
-- SELECT privilege_type FROM information_schema.role_table_grants
-- WHERE table_name = 'social_media_post_insights' AND grantee = 'service_role';
--   -- expect INSERT and SELECT
