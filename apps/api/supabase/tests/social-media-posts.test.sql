-- migrations: 20261230134017_social_media_posts.sql 20261230134017_social_media_posts.sql
--
-- social_media_posts, the ledger of what the API puts on Instagram: the
-- checks keep each lifecycle's expiry, keep evergreen and ephemeral posts
-- out of every removal, and let only media whose ID Instagram or a person
-- gave be deleted through the API; the guard trigger keeps a row's
-- identity, lifecycle and media ID, lets expires_at only move later and
-- keeps published and removed final. The migration runs twice above, to
-- show it can be re-run. Run with supabase/tests/run.sh; an ASSERT stops
-- at the first failure.

CREATE SCHEMA test;

-- Whether a statement fails with the given SQLSTATE (23514 a check, 23505 a
-- unique key, P0001 the guard trigger). Any other error stops the test.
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

-- A row as a publisher begins it: a weekly carousel by default.
CREATE FUNCTION test.post(
  p_lifecycle text DEFAULT 'weekly',
  p_expires_at timestamptz DEFAULT '2027-01-04 05:00+00',
  p_campaign text DEFAULT NULL,
  p_dedupe text DEFAULT NULL
) RETURNS uuid
LANGUAGE sql AS $$
  INSERT INTO public.social_media_posts
    (content_type, kind, campaign_id, media_format, lifecycle, content_date,
     run_key, dedupe_key, expires_at)
  VALUES ('weekly_post', 'week', p_campaign, 'carousel', p_lifecycle,
    '2026-12-28', 'feed:2026-12-28:week:test', p_dedupe, p_expires_at)
  RETURNING id;
$$;

-- The row, published with an ID Instagram's answer gave (or another source).
CREATE FUNCTION test.publish(
  p_id uuid,
  p_media text,
  p_source text DEFAULT 'publish_response'
) RETURNS void
LANGUAGE sql AS $$
  UPDATE public.social_media_posts
  SET publication_status = 'published', media_id = p_media,
    media_id_source = p_source, published_at = '2026-12-28 17:19+00',
    account_id = '17841480074391437'
  WHERE id = p_id;
$$;

-- Each lifecycle's expiry.
DO $$
BEGIN
  ASSERT test.fails($q$SELECT test.post('weekly', NULL)$q$, '23514'),
    'a weekly post needs an expiry';
  ASSERT test.fails($q$SELECT test.post('daily', NULL)$q$, '23514'),
    'a daily post needs an expiry';
  ASSERT test.fails($q$SELECT test.post('evergreen', now())$q$, '23514'),
    'an evergreen post has no expiry';
  ASSERT test.fails($q$SELECT test.post('ephemeral', now())$q$, '23514'),
    'a story has no expiry';
  ASSERT test.fails($q$SELECT test.post('seasonal', now())$q$, '23514'),
    'a seasonal post names its campaign';
  PERFORM test.post('weekly');
  PERFORM test.post('evergreen', NULL);
  PERFORM test.post('ephemeral', NULL);
  PERFORM test.post('seasonal', '2027-01-02 05:00+00', 'new-year-2026');
  RAISE NOTICE 'ok - each lifecycle has its expiry, and only weekly, daily and seasonal ones expire';
END $$;

-- Evergreen and ephemeral posts never enter a removal.
DO $$
DECLARE
  evergreen uuid := test.post('evergreen', NULL);
  story uuid := test.post('ephemeral', NULL);
  lasting uuid;
BEGIN
  PERFORM test.publish(evergreen, 'media-evergreen');
  PERFORM test.publish(story, 'media-story');
  FOREACH lasting IN ARRAY ARRAY[evergreen, story] LOOP
    ASSERT test.fails(format(
      $q$UPDATE public.social_media_posts SET removal_status = 'scheduled' WHERE id = %L$q$,
      lasting), '23514'), 'a lasting post is never scheduled for removal';
    ASSERT test.fails(format(
      $q$UPDATE public.social_media_posts SET removal_status = 'manual' WHERE id = %L$q$,
      lasting), '23514'), 'a lasting post never goes on the manual list';
    ASSERT test.fails(format(
      $q$UPDATE public.social_media_posts SET removal_status = 'removing',
         removal_claim_token = gen_random_uuid(), removal_claimed_at = now()
       WHERE id = %L$q$, lasting), '23514'), 'a lasting post is never deleted';
    ASSERT test.fails(format(
      $q$UPDATE public.social_media_posts SET removal_status = 'removed',
         removed_at = now(), removal_method = 'manual' WHERE id = %L$q$,
      lasting), '23514'), 'a lasting post is never marked removed';
    ASSERT test.fails(format(
      $q$UPDATE public.social_media_posts SET lifecycle = 'weekly',
         expires_at = now() WHERE id = %L$q$, lasting), 'P0001'),
      'a lasting post can''t be made weekly';
  END LOOP;
  RAISE NOTICE 'ok - evergreen and ephemeral posts stay out of every removal';
END $$;

-- A published post has its media; only a post that is up can be removed.
DO $$
DECLARE
  post uuid := test.post();
BEGIN
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET publication_status = 'published',
       published_at = now() WHERE id = %L$q$, post), '23514'),
    'published needs a media ID';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET media_id = 'm' WHERE id = %L$q$,
    post), '23514'), 'a media ID says where it came from';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET removal_status = 'scheduled' WHERE id = %L$q$,
    post), '23514'), 'a post still publishing isn''t scheduled for removal';
  PERFORM test.publish(post, 'media-week');
  UPDATE public.social_media_posts SET removal_status = 'scheduled' WHERE id = post;
  RAISE NOTICE 'ok - a published post has its media, and only one that is up is scheduled for removal';
END $$;

-- Only an ID from Instagram's answer or a person may be deleted through
-- the API; a recovered one goes on the manual list.
DO $$
DECLARE
  recovered uuid := test.post();
  answered uuid := test.post();
BEGIN
  PERFORM test.publish(recovered, 'media-recovered', 'recovered');
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET removal_status = 'removing',
       removal_claim_token = gen_random_uuid(), removal_claimed_at = now()
     WHERE id = %L$q$, recovered), '23514'),
    'a recovered ID is never claimed for the API';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET removal_status = 'removed',
       removed_at = now(), removal_method = 'api' WHERE id = %L$q$,
    recovered), '23514'), 'a recovered ID is never removed through the API';
  UPDATE public.social_media_posts SET removal_status = 'manual' WHERE id = recovered;
  UPDATE public.social_media_posts
  SET removal_status = 'removed', removed_at = now(), removal_method = 'manual'
  WHERE id = recovered;

  PERFORM test.publish(answered, 'media-answered');
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET removal_status = 'removing' WHERE id = %L$q$,
    answered), '23514'), 'a removal claim has its token and time';
  UPDATE public.social_media_posts
  SET removal_status = 'removing', removal_claim_token = gen_random_uuid(),
    removal_claimed_at = now()
  WHERE id = answered;
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET removal_status = 'removed' WHERE id = %L$q$,
    answered), '23514'), 'removed says when and how';
  UPDATE public.social_media_posts
  SET removal_status = 'removed', removed_at = now(), removal_method = 'api'
  WHERE id = answered;
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET removal_status = 'scheduled' WHERE id = %L$q$,
    answered), 'P0001'), 'removed is final';
  RAISE NOTICE 'ok - only IDs from Instagram or a person are deleted through the API';
END $$;

-- The guard keeps what a row is, its media ID and its expiry.
DO $$
DECLARE
  post uuid := test.post();
  stale uuid;
BEGIN
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET lifecycle = 'daily' WHERE id = %L$q$,
    post), 'P0001'), 'the lifecycle never changes';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET content_type = 'story' WHERE id = %L$q$,
    post), 'P0001'), 'the content type never changes';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET run_key = 'other' WHERE id = %L$q$,
    post), 'P0001'), 'the run never changes';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET expires_at = expires_at - interval '1 minute' WHERE id = %L$q$,
    post), 'P0001'), 'expires_at never moves earlier';
  UPDATE public.social_media_posts
  SET expires_at = expires_at + interval '1 day' WHERE id = post;

  INSERT INTO public.social_media_posts
    (content_type, media_format, lifecycle, content_date, run_key, updated_at)
  VALUES ('story', 'story', 'ephemeral', '2026-12-28', 'story:test', '2000-01-01')
  RETURNING id INTO stale;
  UPDATE public.social_media_posts SET publication_status = 'failed' WHERE id = stale;
  ASSERT (SELECT updated_at = now() FROM public.social_media_posts WHERE id = stale),
    'an update moves updated_at';
  PERFORM test.publish(post, 'media-kept');
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET media_id = 'other' WHERE id = %L$q$,
    post), 'P0001'), 'a media ID from Instagram''s answer stays';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET media_id_source = 'recovered' WHERE id = %L$q$,
    post), 'P0001'), 'and so does its source';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET account_id = 'other' WHERE id = %L$q$,
    post), 'P0001'), 'the account is set once';
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET publication_status = 'unknown' WHERE id = %L$q$,
    post), 'P0001'), 'published is final';
  RAISE NOTICE 'ok - a row keeps what it is, its media ID and its expiry';
END $$;

-- A person may confirm another post than the recovered one.
DO $$
DECLARE
  post uuid := test.post();
BEGIN
  PERFORM test.publish(post, 'media-guess', 'recovered');
  UPDATE public.social_media_posts
  SET media_id = 'media-confirmed', media_id_source = 'confirmed' WHERE id = post;
  ASSERT test.fails(format(
    $q$UPDATE public.social_media_posts SET media_id = 'media-guess',
       media_id_source = 'recovered' WHERE id = %L$q$, post), 'P0001'),
    'a confirmed ID stays';
  RAISE NOTICE 'ok - a recovered ID gives way to the one a person confirms';
END $$;

-- Posts that are, or may be, up stay in the ledger.
DO $$
DECLARE
  published uuid := test.post();
  unknown uuid := test.post();
  failed uuid := test.post();
  publishing uuid := test.post();
BEGIN
  PERFORM test.publish(published, 'media-delete-me');
  UPDATE public.social_media_posts SET publication_status = 'unknown' WHERE id = unknown;
  UPDATE public.social_media_posts SET publication_status = 'failed' WHERE id = failed;
  ASSERT test.fails(format(
    $q$DELETE FROM public.social_media_posts WHERE id = %L$q$, published), 'P0001'),
    'a published row stays';
  ASSERT test.fails(format(
    $q$DELETE FROM public.social_media_posts WHERE id = %L$q$, unknown), 'P0001'),
    'an unknown row stays';
  DELETE FROM public.social_media_posts WHERE id IN (failed, publishing);
  ASSERT (SELECT count(*) FROM public.social_media_posts WHERE id IN (failed, publishing)) = 0,
    'failed and unfinished rows can go';
  RAISE NOTICE 'ok - rows of posts that are or may be up are never deleted';
END $$;

-- One row per media item; content that goes out once, once.
DO $$
DECLARE
  original uuid := test.post('evergreen', NULL, NULL, 'venue:kptm.bar');
  again uuid;
BEGIN
  PERFORM test.publish(test.post(), 'media-twice');
  ASSERT test.fails(
    $q$SELECT test.publish(test.post(), 'media-twice')$q$, '23505'),
    'a media item has one row';
  ASSERT test.fails(
    $q$SELECT test.post('evergreen', NULL, NULL, 'venue:kptm.bar')$q$, '23505'),
    'a second venue feature waits while the first may go out';
  UPDATE public.social_media_posts SET publication_status = 'failed' WHERE id = original;
  again := test.post('evergreen', NULL, NULL, 'venue:kptm.bar');
  PERFORM test.publish(again, 'media-venue');
  ASSERT test.fails(
    $q$SELECT test.post('evergreen', NULL, NULL, 'venue:kptm.bar')$q$, '23505'),
    'a published venue feature keeps its key';
  RAISE NOTICE 'ok - one row per media item, and a dedupe key holds while its post is up';
END $$;

-- Only the service role reaches the table, and the guard runs for it.
DO $$
DECLARE
  post uuid;
BEGIN
  ASSERT (SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.social_media_posts'::regclass), 'RLS is on';
  ASSERT NOT has_table_privilege('anon', 'public.social_media_posts', 'SELECT'),
    'anon can''t read it';
  ASSERT NOT has_table_privilege('authenticated', 'public.social_media_posts', 'SELECT'),
    'authenticated can''t read it';
  ASSERT has_table_privilege('service_role', 'public.social_media_posts', 'SELECT')
    AND has_table_privilege('service_role', 'public.social_media_posts', 'INSERT')
    AND has_table_privilege('service_role', 'public.social_media_posts', 'UPDATE')
    AND has_table_privilege('service_role', 'public.social_media_posts', 'DELETE'),
    'the service role can read and write it';
  ASSERT NOT has_function_privilege('anon', 'public.social_media_posts_guard()', 'EXECUTE'),
    'anon can''t call the guard';
  ASSERT (SELECT count(*) FROM pg_constraint
    WHERE conrelid = 'public.social_media_posts'::regclass) = 25,
    format('25 constraints, got %s', (SELECT count(*) FROM pg_constraint
      WHERE conrelid = 'public.social_media_posts'::regclass));

  SET LOCAL ROLE service_role;
  INSERT INTO public.social_media_posts
    (content_type, media_format, lifecycle, content_date, run_key, expires_at)
  VALUES ('weekly_post', 'carousel', 'weekly', '2026-12-28', 'feed:role', now())
  RETURNING id INTO post;
  BEGIN
    UPDATE public.social_media_posts SET lifecycle = 'evergreen', expires_at = NULL
    WHERE id = post;
    ASSERT false, 'the guard runs for the service role';
  EXCEPTION WHEN raise_exception THEN
    NULL;
  END;
  RESET ROLE;
  RAISE NOTICE 'ok - only the service role has grants, and the guard holds for it';
END $$;
