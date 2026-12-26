-- migrations: 20261111210742_paged_swipe_deck_and_guest_list.sql 20261226102916_swipe_deck_late_arrivals_last.sql
--
-- get_swipe_deck, the Matches deck: guests who check in after a viewer read
-- the deck come after it, so the app asking from end_cursor finds every one
-- of them, and paging on while guests arrive skips no one. The deck still
-- shows and counts the same guests, and its cursors keep the shape the API
-- takes. Run with supabase/tests/run.sh; an ASSERT stops at the first failure.

CREATE SCHEMA test;

CREATE FUNCTION test.reset() RETURNS void
LANGUAGE sql AS $$
  TRUNCATE public.event_sessions, public.guest_swipes, public.matches,
    public.guest_blocks, public.tickets, public.guests, public.users,
    public.events, public.venues;
  INSERT INTO public.venues (id) VALUES ('0d6f1c3a-5b2e-4c7d-8e9f-a0b1c2d3e4f5');
  INSERT INTO public.events (id, venue_id)
  VALUES ('6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b', '0d6f1c3a-5b2e-4c7d-8e9f-a0b1c2d3e4f5');
$$;

-- A guest with a ticket; checked in at p_at unless it is null.
CREATE FUNCTION test.guest(
  p_user text,
  p_at timestamptz,
  p_gender text DEFAULT 'female',
  p_visibility text DEFAULT 'everyone'
) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO public.users (id, first_name) VALUES (p_user, p_user);
  INSERT INTO public.guests (user_id, gender, birthday, visibility)
  VALUES (p_user, p_gender::public.gender_enum, '2000-01-01', p_visibility);
  INSERT INTO public.tickets (event_id, guest_id)
  VALUES ('6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b', p_user);
  INSERT INTO public.event_sessions (user_id, event_id, entered_at)
  SELECT p_user, '6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b', p_at
  WHERE p_at IS NOT NULL;
$$;

CREATE FUNCTION test.likes(p_swiper text, p_swiped text, p_at timestamptz) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO public.guest_swipes (swiper_user_id, swiped_user_id, event_id, liked, created_at, updated_at)
  VALUES (p_swiper, p_swiped, '6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b', true, p_at, p_at);
$$;

-- A page of the viewer's deck, as the app asks for it: ages 18 to 60.
CREATE FUNCTION test.deck(
  p_viewer text,
  p_cursor text,
  p_limit integer,
  p_gender text DEFAULT 'everyone'
) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT public.get_swipe_deck(
    p_viewer, '6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b', p_gender, 18, 60, '{}', p_cursor, p_limit
  );
$$;

-- The guests in a page, in its order.
CREATE FUNCTION test.ids(p_page jsonb) RETURNS text[]
LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(p.profile->>'user_id' ORDER BY p.n), '{}')
  FROM jsonb_array_elements(p_page->'profiles') WITH ORDINALITY AS p(profile, n);
$$;

-- A cursor the API accepts (DECK_CURSOR in src/guests/swipe-deck.service.ts).
CREATE FUNCTION test.cursor_ok(p_cursor text) RETURNS boolean
LANGUAGE sql AS $$
  SELECT p_cursor ~ '^\d{12}[0-9a-f]{32}$';
$$;

-- Two guests at an event, then ten more over the next five minutes. From the
-- end of the deck each of the first two read, all ten follow.
DO $$
DECLARE
  newcomers text[] := ARRAY(
    SELECT format('user_n%s', lpad(i::text, 2, '0')) FROM generate_series(0, 9) AS i
  );
  ana_first jsonb;
  bojan_first jsonb;
  later jsonb;
BEGIN
  PERFORM test.reset();
  PERFORM test.guest('user_ana', '2026-12-26 22:01:00+00');
  PERFORM test.guest('user_bojan', '2026-12-26 22:02:00+00');
  ana_first := test.deck('user_ana', NULL, 25);
  bojan_first := test.deck('user_bojan', NULL, 25);
  ASSERT test.ids(ana_first) = ARRAY['user_bojan'], format('Ana first sees Bojan, got %s', test.ids(ana_first));
  ASSERT test.ids(bojan_first) = ARRAY['user_ana'], format('Bojan first sees Ana, got %s', test.ids(bojan_first));
  ASSERT test.cursor_ok(ana_first->>'end_cursor') AND test.cursor_ok(bojan_first->>'end_cursor'),
    'the end cursors have the shape the API takes';

  FOR i IN 1..10 LOOP
    PERFORM test.guest(newcomers[i], timestamptz '2026-12-26 22:03:00+00' + (i - 1) * interval '30 seconds');
  END LOOP;

  later := test.deck('user_ana', ana_first->>'end_cursor', 25);
  ASSERT test.ids(later) = newcomers,
    format('all ten follow the end of Ana''s deck, in the order they came; got %s', test.ids(later));
  ASSERT (later->>'eligible_guest_count')::integer = 11, 'Ana counts Bojan and the ten';
  ASSERT test.cursor_ok(later->>'end_cursor'), 'the new end cursor has the shape the API takes';
  later := test.deck('user_bojan', bojan_first->>'end_cursor', 25);
  ASSERT test.ids(later) = newcomers,
    format('all ten follow the end of Bojan''s deck, in the order they came; got %s', test.ids(later));
  RAISE NOTICE 'ok - ten guests who check in after two read the deck all follow its end';
END $$;

-- Six guests here before Ana; Ana reads a page of three, four more check in,
-- and Ana pages on to the end: every guest exactly once.
DO $$
DECLARE
  page jsonb;
  next_page text;
  seen text[];
  everyone text[];
BEGIN
  PERFORM test.reset();
  FOR i IN 0..5 LOOP
    PERFORM test.guest(format('user_b%s', i), timestamptz '2026-12-26 21:58:00+00' + i * interval '1 minute');
  END LOOP;
  PERFORM test.guest('user_ana', '2026-12-26 22:05:00+00');
  page := test.deck('user_ana', NULL, 3);
  seen := test.ids(page);
  next_page := page->>'next_cursor';
  ASSERT cardinality(seen) = 3 AND next_page IS NOT NULL, 'the first page has three and more follow';

  FOR i IN 0..3 LOOP
    PERFORM test.guest(format('user_d%s', i), timestamptz '2026-12-26 22:06:00+00' + i * interval '1 minute');
  END LOOP;

  LOOP
    ASSERT test.cursor_ok(next_page), format('cursor %s has the shape the API takes', next_page);
    page := test.deck('user_ana', next_page, 3);
    seen := seen || test.ids(page);
    next_page := page->>'next_cursor';
    EXIT WHEN next_page IS NULL;
  END LOOP;

  everyone := ARRAY(
    SELECT es.user_id FROM public.event_sessions es WHERE es.user_id <> 'user_ana' ORDER BY 1
  );
  ASSERT cardinality(seen) = cardinality(everyone)
    AND ARRAY(SELECT s FROM unnest(seen) AS s ORDER BY 1) = everyone,
    format('paging finds each of the ten once, got %s', seen);
  RAISE NOTICE 'ok - paging on while guests check in finds each of them once';
END $$;

-- The order: guests here up to a minute before the viewer keep the shuffle
-- within their 10-minute wave; the rest follow in the order they came. A
-- viewer who hasn't checked in gets the wave and the shuffle for everyone.
DO $$
DECLARE
  early text[] := ARRAY['user_e1', 'user_e2', 'user_e3', 'user_e4'];
  mid text[] := ARRAY['user_m1', 'user_m2', 'user_m3'];
  late text[] := ARRAY['user_l1', 'user_l2', 'user_l3'];
  expected text[];
  got text[];
BEGIN
  PERFORM test.reset();
  FOR i IN 1..4 LOOP
    PERFORM test.guest(early[i], timestamptz '2026-12-26 21:50:00+00' + i * interval '1 minute');
  END LOOP;
  FOR i IN 1..3 LOOP
    PERFORM test.guest(mid[i], timestamptz '2026-12-26 22:00:00+00' + i * interval '1 minute');
  END LOOP;
  -- Within the minute before Ana: in arrival order, with the guests after Ana.
  PERFORM test.guest('user_j', '2026-12-26 22:09:30+00');
  PERFORM test.guest('user_ana', '2026-12-26 22:10:00+00');
  FOR i IN 1..3 LOOP
    PERFORM test.guest(late[i], timestamptz '2026-12-26 22:10:00+00' + i * interval '1 minute');
  END LOOP;

  expected := ARRAY(SELECT u FROM unnest(early) AS u ORDER BY md5('user_ana/' || u))
    || ARRAY(SELECT u FROM unnest(mid) AS u ORDER BY md5('user_ana/' || u))
    || ARRAY['user_j']
    || late;
  got := test.ids(test.deck('user_ana', NULL, 50));
  ASSERT got = expected, format('Ana''s deck is %s, expected %s', got, expected);

  PERFORM test.guest('user_zora', NULL);
  expected := ARRAY(
    SELECT es.user_id
    FROM public.event_sessions es
    ORDER BY floor(extract(epoch FROM es.entered_at) / 600), md5('user_zora/' || es.user_id)
  );
  got := test.ids(test.deck('user_zora', NULL, 50));
  ASSERT got = expected, format('Zora''s deck is %s, expected %s', got, expected);
  RAISE NOTICE 'ok - guests here before the viewer stay shuffled, later ones follow in the order they came';
END $$;

-- Bojan is shown only to guests Bojan liked. Once Bojan likes Ana, after Ana
-- read the deck, Bojan follows its end.
DO $$
DECLARE
  first_page jsonb;
  later jsonb;
BEGIN
  PERFORM test.reset();
  PERFORM test.guest('user_bojan', '2026-12-26 22:00:30+00', 'male', 'liked');
  PERFORM test.guest('user_dunja', '2026-12-26 22:01:00+00');
  PERFORM test.guest('user_ana', '2026-12-26 22:03:00+00');
  first_page := test.deck('user_ana', NULL, 25);
  ASSERT test.ids(first_page) = ARRAY['user_dunja'], format('Ana sees only Dunja, got %s', test.ids(first_page));

  PERFORM test.likes('user_bojan', 'user_ana', '2026-12-26 22:16:00+00');
  later := test.deck('user_ana', first_page->>'end_cursor', 25);
  ASSERT test.ids(later) = ARRAY['user_bojan'],
    format('Bojan follows the end of Ana''s deck after liking Ana, got %s', test.ids(later));
  RAISE NOTICE 'ok - a guest shown only to guests they liked follows the deck read once they like the viewer';
END $$;

-- Who the deck shows and counts: not hidden guests, guests shown only to
-- guests they liked who haven't liked the viewer, blocked or matched guests;
-- the filters narrow the deck but not present_guest_count; a guest the viewer
-- liked stays, marked. A page of none gives the counts alone.
DO $$
DECLARE
  page jsonb;
BEGIN
  PERFORM test.reset();
  PERFORM test.guest('user_ana', '2026-12-26 22:00:00+00');
  PERFORM test.guest('user_ceca', '2026-12-26 22:01:00+00');
  PERFORM test.guest('user_marko', '2026-12-26 22:02:00+00', 'male');
  PERFORM test.guest('user_vera', '2026-12-26 22:03:00+00');
  PERFORM test.guest('user_hana', '2026-12-26 22:04:00+00', 'female', 'hidden');
  PERFORM test.guest('user_lila', '2026-12-26 22:05:00+00', 'female', 'liked');
  PERFORM test.guest('user_boris', '2026-12-26 22:06:00+00', 'male');
  PERFORM test.guest('user_mia', '2026-12-26 22:07:00+00');
  INSERT INTO public.guest_blocks (blocker_id, blocked_id) VALUES ('user_boris', 'user_ana');
  PERFORM test.likes('user_ana', 'user_vera', '2026-12-26 22:08:00+00');
  PERFORM test.likes('user_ana', 'user_mia', '2026-12-26 22:08:00+00');
  PERFORM test.likes('user_mia', 'user_ana', '2026-12-26 22:09:00+00');
  INSERT INTO public.matches (guest_id_1, guest_id_2, event_id)
  VALUES ('user_ana', 'user_mia', '6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b');

  page := test.deck('user_ana', NULL, 25, 'female');
  ASSERT ARRAY(SELECT u FROM unnest(test.ids(page)) AS u ORDER BY 1) = ARRAY['user_ceca', 'user_vera'],
    format('Ana sees Ceca and Vera, got %s', test.ids(page));
  ASSERT (
    SELECT bool_and((p->>'liked_by_me')::boolean = (p->>'user_id' = 'user_vera'))
    FROM jsonb_array_elements(page->'profiles') AS p
  ), 'only Vera is marked as liked by Ana';
  ASSERT (page->>'eligible_guest_count')::integer = 2, 'two women Ana may swipe on';
  ASSERT (page->>'present_guest_count')::integer = 3, 'three guests shown before the filters';
  ASSERT (page->>'likes_used')::integer = 2, 'Ana used two likes';
  ASSERT page->>'next_cursor' IS NULL, 'one page';

  page := test.deck('user_ana', NULL, 0, 'female');
  ASSERT page->'profiles' = '[]'::jsonb AND page->>'end_cursor' IS NULL
    AND (page->>'eligible_guest_count')::integer = 2,
    'a page of none gives the counts alone';
  RAISE NOTICE 'ok - the deck shows and counts the same guests as before';
END $$;
