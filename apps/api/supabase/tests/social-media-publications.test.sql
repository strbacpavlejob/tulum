-- migrations: 20261126213507_social_media_publications.sql test-fixtures:publications-before-channels 20261230203512_social_media_publications_channels.sql 20261230203512_social_media_publications_channels.sql
--
-- The promotion history by channel and week: existing rows get their
-- channel from their format and run key and their week from created_at; an
-- event can then be promoted once per channel and week, a story is a story
-- and a carousel a feed or overview promotion, and weeks start on Monday.
-- The migration runs twice above, to show it can be re-run. Run with
-- supabase/tests/run.sh; an ASSERT stops at the first failure.

CREATE SCHEMA test;

-- Whether a statement fails with the given SQLSTATE (23514 a check, 23505 a
-- unique key). Any other error stops the test.
CREATE FUNCTION test.fails(p_sql text, p_state text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE = p_state THEN
    RETURN true;
  END IF;
  RAISE;
END $$;

-- The rows from before the migration got their channel and week.
DO $$
BEGIN
  ASSERT (SELECT channel FROM public.social_media_publications
    WHERE run_key = 'story:2026-12-27T17:00:a') = 'story';
  ASSERT (SELECT channel FROM public.social_media_publications
    WHERE run_key = 'feed:2026-12-28:week:b') = 'overview';
  ASSERT (SELECT channel FROM public.social_media_publications
    WHERE run_key = 'feed:2026-12-29:culture:c') = 'feed';
  ASSERT (SELECT channel FROM public.social_media_publications
    WHERE run_key = 'feed:new-year:2026-12-31-a:d') = 'feed';
  -- Sunday 23:30 in Belgrade is still the week of Monday the 21st; 00:30 on
  -- Monday the 28th (23:30 UTC on the 27th) is the next week.
  ASSERT (SELECT week_start FROM public.social_media_publications
    WHERE run_key = 'story:2026-12-27T17:00:a') = '2026-12-21';
  ASSERT (SELECT week_start FROM public.social_media_publications
    WHERE run_key = 'feed:2026-12-28:week:b') = '2026-12-28';
END $$;

-- Once per channel and week.
DO $$
DECLARE
  v_event uuid := (SELECT event_id FROM public.social_media_publications
    WHERE run_key = 'feed:2026-12-28:week:b');
BEGIN
  -- The overview's event in a story and in its group's post, the same week.
  INSERT INTO public.social_media_publications
    (event_id, platform, format, channel, week_start, run_key)
  VALUES (v_event, 'instagram', 'story', 'story', '2026-12-28', 'story:x'),
    (v_event, 'instagram', 'feed', 'feed', '2026-12-28', 'feed:x');
  -- A second story that week is refused; the next week's is not.
  ASSERT test.fails(format(
    $q$INSERT INTO public.social_media_publications
      (event_id, platform, format, channel, week_start, run_key)
    VALUES (%L, 'instagram', 'story', 'story', '2026-12-28', 'story:y')$q$,
    v_event), '23505');
  INSERT INTO public.social_media_publications
    (event_id, platform, format, channel, week_start, run_key)
  VALUES (v_event, 'instagram', 'story', 'story', '2027-01-04', 'story:z');
END $$;

-- The checks.
DO $$
DECLARE
  v_event uuid := (SELECT id FROM public.events LIMIT 1);
  v_insert text := $q$INSERT INTO public.social_media_publications
    (event_id, platform, format, channel, week_start, run_key)
    VALUES (%L, 'instagram', %L, %L, %L, 'check:x')$q$;
BEGIN
  -- A channel needs its format.
  ASSERT test.fails(format(v_insert, v_event, 'feed', 'story', '2027-01-11'), '23514');
  ASSERT test.fails(format(v_insert, v_event, 'story', 'overview', '2027-01-11'), '23514');
  ASSERT test.fails(format(v_insert, v_event, 'feed', 'reel', '2027-01-11'), '23514');
  ASSERT test.fails(format(v_insert, v_event, 'feed', 'radio', '2027-01-11'), '23514');
  -- A week starts on Monday: 12 January 2027 is a Tuesday.
  ASSERT test.fails(format(v_insert, v_event, 'feed', 'feed', '2027-01-12'), '23514');
  -- Both are required.
  ASSERT test.fails(format(
    $q$INSERT INTO public.social_media_publications
      (event_id, platform, format, week_start, run_key)
    VALUES (%L, 'instagram', 'feed', '2027-01-11', 'check:y')$q$,
    v_event), '23502');
  ASSERT test.fails(format(
    $q$INSERT INTO public.social_media_publications
      (event_id, platform, format, channel, run_key)
    VALUES (%L, 'instagram', 'feed', 'feed', 'check:z')$q$,
    v_event), '23502');
  -- A reel row, as phase 6 will write.
  EXECUTE format(v_insert, v_event, 'reel', 'reel', '2027-01-11');
END $$;

-- The old key is gone, the new one and the week index are there.
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_publications_event_platform_key');
  ASSERT (SELECT count(*) FROM pg_constraint
    WHERE conrelid = 'public.social_media_publications'::regclass) = 12;
  ASSERT to_regclass('public.social_media_publications_week_idx') IS NOT NULL;
END $$;
