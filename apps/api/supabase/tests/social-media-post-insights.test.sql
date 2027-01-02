-- migrations: 20270102150000_social_media_post_insights.sql 20270102150000_social_media_post_insights.sql
--
-- social_media_post_insights, Instagram's insights per post: a capture is
-- read once (the key), only day2 and day7 exist, only feed posts and reels,
-- metrics is an object, and the API's role can add and read rows but not
-- change or delete them. The migration runs twice above, to show it can be
-- re-run. Run with supabase/tests/run.sh; an ASSERT stops at the first
-- failure.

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

-- A capture as the insights job writes it: a carousel's day2 by default.
CREATE FUNCTION test.capture_sql(
  p_media_id text DEFAULT '18088561820541087',
  p_capture text DEFAULT 'day2',
  p_product text DEFAULT 'FEED',
  p_metrics text DEFAULT '{"reach": 61, "shares": 2, "follows": 1}'
) RETURNS text
LANGUAGE sql AS $$
  SELECT format(
    'INSERT INTO public.social_media_post_insights
       (media_id, media_product_type, media_type, permalink, published_at, capture, metrics)
     VALUES (%L, %L, ''CAROUSEL_ALBUM'', ''https://www.instagram.com/p/abc/'',
       ''2026-12-30 19:16+00'', %L, %L::jsonb)',
    p_media_id, p_product, p_capture, p_metrics)
$$;

DO $$
BEGIN
  EXECUTE test.capture_sql();
  ASSERT (SELECT count(*) FROM public.social_media_post_insights) = 1,
    'a day2 capture is stored';
  ASSERT (SELECT (metrics->>'reach')::int FROM public.social_media_post_insights) = 61,
    'its metrics are kept';

  EXECUTE test.capture_sql(p_capture => 'day7');
  EXECUTE test.capture_sql(p_media_id => '18150925558575205', p_product => 'REELS',
    p_metrics => '{"reach": 48, "ig_reels_avg_watch_time": 6400}');
  EXECUTE test.capture_sql(p_media_id => '17914516842307084', p_metrics => '{}');
  ASSERT (SELECT count(*) FROM public.social_media_post_insights) = 4,
    'day7, a reel and an empty answer are stored';

  ASSERT test.fails(test.capture_sql(), '23505'),
    'a capture is stored once';
  EXECUTE test.capture_sql() || ' ON CONFLICT (platform, media_id, capture) DO NOTHING';
  ASSERT (SELECT count(*) FROM public.social_media_post_insights) = 4,
    'the job''s insert that skips a stored capture adds nothing';

  ASSERT test.fails(test.capture_sql(p_media_id => '1', p_capture => 'day3'), '23514'),
    'only day2 and day7 captures';
  ASSERT test.fails(test.capture_sql(p_media_id => '2', p_product => 'STORY'), '23514'),
    'stories are not read';
  ASSERT test.fails(test.capture_sql(p_media_id => '3', p_metrics => '[1, 2]'), '23514'),
    'metrics is an object';
  ASSERT test.fails(test.capture_sql(p_media_id => 'abc'), '23514'),
    'a media ID is digits';
  ASSERT test.fails(
    'INSERT INTO public.social_media_post_insights
       (platform, media_id, media_product_type, published_at, capture)
     VALUES (''tiktok'', ''4'', ''FEED'', now(), ''day2'')', '23514'),
    'Instagram only';

  ASSERT has_table_privilege('service_role', 'public.social_media_post_insights', 'INSERT')
    AND has_table_privilege('service_role', 'public.social_media_post_insights', 'SELECT'),
    'the API adds and reads rows';
  ASSERT NOT has_table_privilege('service_role', 'public.social_media_post_insights', 'UPDATE')
    AND NOT has_table_privilege('service_role', 'public.social_media_post_insights', 'DELETE'),
    'the API never changes or deletes a capture';
  ASSERT NOT has_table_privilege('anon', 'public.social_media_post_insights', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.social_media_post_insights', 'SELECT'),
    'the apps can''t read them';
  ASSERT (SELECT relrowsecurity FROM pg_class
          WHERE oid = 'public.social_media_post_insights'::regclass),
    'row level security is on';
END $$;
