-- Migration: the promotion history by channel and week, so that an event
-- shown in one channel can still be shown in another, and a venue's
-- promotions in a week can be counted.
--
-- social_media_publications.channel: where the promotion went.
--   story     a daily or campaign story;
--   feed      a group's weekly carousel (Tuesday's culture post, ...) or a
--             New Year carousel;
--   overview  Monday's week post (the weekly overview from phase 4);
--   reel      a reel (phase 6 writes these; none yet).
-- social_media_publications.week_start: the Monday, Belgrade time, of the
-- week the promotion was made in.
--
-- The unique key was (event_id, platform): an event once on Instagram, in
-- any channel. It becomes (event_id, platform, channel, week_start): once
-- per channel and week. The API is stricter than the key and shows an event
-- once per channel; a run that may have gone out still blocks repeats, as
-- before. Existing rows get their channel from their format and run key,
-- and their week from created_at.
--
-- Order: deploy the API that knows these columns first. It works without
-- them, as before (once per platform), and uses them once this is applied.
-- The API before it claims with ON CONFLICT (event_id, platform), which
-- fails once the old key is gone. docs/instagram-content-lifecycle.md.
-- Safe to re-run.

BEGIN;

ALTER TABLE public.social_media_publications
  ADD COLUMN IF NOT EXISTS channel text,
  ADD COLUMN IF NOT EXISTS week_start date;

UPDATE public.social_media_publications
SET channel = CASE
    WHEN format = 'story' THEN 'story'
    WHEN run_key LIKE 'feed:%:week:%' THEN 'overview'
    ELSE 'feed'
  END
WHERE channel IS NULL;

UPDATE public.social_media_publications
SET week_start = date_trunc('week', created_at AT TIME ZONE 'Europe/Belgrade')::date
WHERE week_start IS NULL;

ALTER TABLE public.social_media_publications
  ALTER COLUMN channel SET NOT NULL,
  ALTER COLUMN week_start SET NOT NULL;

ALTER TABLE public.social_media_publications
  DROP CONSTRAINT IF EXISTS social_media_publications_channel_check;
ALTER TABLE public.social_media_publications
  ADD CONSTRAINT social_media_publications_channel_check
    CHECK (channel IN ('story', 'feed', 'overview', 'reel'));

-- A story is a story; the feed's channels are carousels, and reels reels.
ALTER TABLE public.social_media_publications
  DROP CONSTRAINT IF EXISTS social_media_publications_format_check;
ALTER TABLE public.social_media_publications
  ADD CONSTRAINT social_media_publications_format_check
    CHECK (format IN ('story', 'feed', 'reel'));
ALTER TABLE public.social_media_publications
  DROP CONSTRAINT IF EXISTS social_media_publications_channel_format_check;
ALTER TABLE public.social_media_publications
  ADD CONSTRAINT social_media_publications_channel_format_check
    CHECK (
      (channel = 'story' AND format = 'story')
      OR (channel IN ('feed', 'overview') AND format = 'feed')
      OR (channel = 'reel' AND format = 'reel')
    );

-- Weeks start on Monday.
ALTER TABLE public.social_media_publications
  DROP CONSTRAINT IF EXISTS social_media_publications_week_start_check;
ALTER TABLE public.social_media_publications
  ADD CONSTRAINT social_media_publications_week_start_check
    CHECK (extract(isodow FROM week_start) = 1);

ALTER TABLE public.social_media_publications
  DROP CONSTRAINT IF EXISTS social_media_publications_event_platform_key;
ALTER TABLE public.social_media_publications
  DROP CONSTRAINT IF EXISTS social_media_publications_event_channel_week_key;
-- Its index leads with event_id, so it serves the foreign key too.
ALTER TABLE public.social_media_publications
  ADD CONSTRAINT social_media_publications_event_channel_week_key
    UNIQUE (event_id, platform, channel, week_start);

-- The weekly venue limit counts the week's promotions.
CREATE INDEX IF NOT EXISTS social_media_publications_week_idx
  ON public.social_media_publications
  USING btree (platform, created_at);

COMMIT;

-- Check after applying:
-- SELECT conname FROM pg_constraint
-- WHERE conrelid = 'public.social_media_publications'::regclass
-- ORDER BY conname;                                  -- expect 12 rows
-- SELECT channel, format, count(*) FROM public.social_media_publications
-- GROUP BY 1, 2 ORDER BY 1, 2;
--
-- This week's promotions by venue (what the weekly limit counts):
-- SELECT e.venue_id, count(*) FROM public.social_media_publications p
-- JOIN public.events e ON e.id = p.event_id
-- WHERE p.week_start = date_trunc('week', now() AT TIME ZONE 'Europe/Belgrade')::date
--   AND p.channel IN ('story', 'feed', 'reel') AND p.run_key NOT LIKE '%:new-year:%'
-- GROUP BY 1 ORDER BY 2 DESC;
--
-- To undo (deploy the API before this one first; fails while an event has
-- two rows):
-- BEGIN;
-- ALTER TABLE public.social_media_publications
--   DROP CONSTRAINT IF EXISTS social_media_publications_event_channel_week_key,
--   DROP CONSTRAINT IF EXISTS social_media_publications_channel_format_check,
--   DROP CONSTRAINT IF EXISTS social_media_publications_week_start_check,
--   DROP CONSTRAINT IF EXISTS social_media_publications_channel_check,
--   DROP CONSTRAINT IF EXISTS social_media_publications_format_check;
-- ALTER TABLE public.social_media_publications
--   ADD CONSTRAINT social_media_publications_format_check
--     CHECK (format IN ('story', 'feed')),
--   ADD CONSTRAINT social_media_publications_event_platform_key
--     UNIQUE (event_id, platform);
-- DROP INDEX IF EXISTS public.social_media_publications_week_idx;
-- ALTER TABLE public.social_media_publications
--   DROP COLUMN IF EXISTS week_start, DROP COLUMN IF EXISTS channel;
-- COMMIT;
