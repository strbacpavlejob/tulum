-- Migration: guests who check in later come after the deck a viewer has read.
--
-- get_swipe_deck (20261111210742) orders the Matches deck by the 10-minute
-- wave a guest checked in, then by a shuffle fixed per viewer, and the app
-- asks from the end of the deck it has read (end_cursor) for guests who check
-- in later. But a guest who checks in during the same wave as the last guest
-- read lands somewhere inside that wave, often before end_cursor, and then
-- the viewer never sees them. In replays on this function, with two guests at
-- an event and ten more checking in over the next five minutes, the first two
-- were shown between none and four of the ten. Paging through the wave still
-- filling skips guests the same way.
--
-- The deck now orders guests by when they arrived for the viewer:
-- - Guests who checked in up to a minute before the viewer did keep the wave
--   and the shuffle, so early arrivals still aren't on top of every deck.
-- - Everyone after them follows in the order they checked in (to the
--   hundredth of a second, then the shuffle), after everything read before
--   they came. The minute covers check-ins still being saved when the
--   viewer's deck was first read.
-- - A guest who shows themselves only to guests they liked arrives for the
--   viewer when they like the viewer, if that is later.
-- A viewer without a check-in gets the order as before.
--
-- The cursor keeps its shape, 12 digits then 32 hex. A wave is about
-- 2,996,000 these days and a time in hundredths of a second about
-- 179,800,000,000, so every later guest sorts after every earlier one. A
-- cursor from the old order still pages on; guests already sent may come
-- again, and the app drops them. Same signature and return value, so the API
-- needs no change; the service_role-only grants are restated. Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_swipe_deck(
  p_viewer_id text,
  p_event_id uuid,
  p_gender_filter text DEFAULT 'everyone',
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL,
  p_interest_filters text[] DEFAULT '{}'::text[],
  p_cursor text DEFAULT NULL,
  p_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH params AS (
    SELECT
      CASE
        WHEN p_gender_filter IN ('male', 'female', 'other', 'everyone') THEN p_gender_filter
        ELSE 'everyone'
      END AS gender_filter,
      COALESCE(p_interest_filters, '{}'::text[]) AS interest_filters,
      LEAST(GREATEST(COALESCE(p_limit, 25), 0), 50) AS page_size,
      timezone('utc', now())::date AS today
  ),
  -- When the viewer checked in; null without a check-in.
  viewer AS (
    SELECT min(es.entered_at) AS entered_at
    FROM public.event_sessions es
    WHERE es.event_id = p_event_id
      AND es.user_id = p_viewer_id
      AND es.exited_at IS NULL
  ),
  matched_ids AS (
    SELECT
      CASE
        WHEN m.guest_id_1 = p_viewer_id THEN m.guest_id_2
        ELSE m.guest_id_1
      END AS user_id
    FROM public.matches m
    WHERE m.event_id = p_event_id
      AND (m.guest_id_1 = p_viewer_id OR m.guest_id_2 = p_viewer_id)
  ),
  checked_in AS (
    -- One row per guest, whatever duplicate sessions exist.
    SELECT es.user_id, min(es.entered_at) AS entered_at
    FROM public.event_sessions es
    WHERE es.event_id = p_event_id
      AND es.exited_at IS NULL
      AND es.user_id <> p_viewer_id
    GROUP BY es.user_id
  ),
  shown AS (
    SELECT
      g.user_id,
      g.gender,
      g.birthday,
      COALESCE(g.interests, '{}'::text[]) AS interests,
      COALESCE(g.picture_urls, '{}'::text[]) AS picture_urls,
      g.bio,
      CASE
        WHEN v.entered_at IS NULL
          OR arrival.at <= v.entered_at - interval '1 minute'
        THEN lpad(floor(extract(epoch FROM arrival.at) / 600)::bigint::text, 12, '0')
        ELSE lpad(floor(extract(epoch FROM arrival.at) * 100)::bigint::text, 12, '0')
      END || md5(p_viewer_id || '/' || g.user_id) AS sort_key
    FROM checked_in ci
    INNER JOIN public.guests g ON g.user_id = ci.user_id
    CROSS JOIN viewer v
    -- The guest's like of the viewer here, if any (one row at most).
    LEFT JOIN public.guest_swipes theirs
      ON theirs.swiper_user_id = ci.user_id
      AND theirs.swiped_user_id = p_viewer_id
      AND theirs.event_id = p_event_id
      AND theirs.liked = true
    -- When the guest arrived for the viewer.
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN g.visibility = 'liked' THEN GREATEST(ci.entered_at, theirs.updated_at)
        ELSE ci.entered_at
      END AS at
    ) arrival
    WHERE NOT EXISTS (
        SELECT 1
        FROM matched_ids mi
        WHERE mi.user_id = ci.user_id
      )
      -- A block either way hides each guest from the other.
      AND NOT EXISTS (
        SELECT 1
        FROM public.guest_blocks gb
        WHERE (gb.blocker_id = p_viewer_id AND gb.blocked_id = ci.user_id)
           OR (gb.blocker_id = ci.user_id AND gb.blocked_id = p_viewer_id)
      )
      -- The guest's visibility: everyone, or only guests they liked here.
      AND (
        g.visibility = 'everyone'
        OR (g.visibility = 'liked' AND theirs.swiper_user_id IS NOT NULL)
      )
  ),
  eligible AS (
    SELECT
      s.*,
      EXTRACT(YEAR FROM age(pr.today, s.birthday::date))::integer AS age
    FROM shown s
    CROSS JOIN params pr
    WHERE (pr.gender_filter = 'everyone' OR s.gender::text = pr.gender_filter)
      AND (
        p_age_min IS NULL
        OR EXTRACT(YEAR FROM age(pr.today, s.birthday::date))::integer >= p_age_min
      )
      AND (
        p_age_max IS NULL
        OR EXTRACT(YEAR FROM age(pr.today, s.birthday::date))::integer <= p_age_max
      )
      AND (
        COALESCE(array_length(pr.interest_filters, 1), 0) = 0
        OR EXISTS (
          SELECT 1
          FROM unnest(pr.interest_filters) AS selected_interest
          WHERE selected_interest = ANY(s.interests)
        )
      )
  ),
  -- One row more than the page, to tell whether another page follows.
  page AS (
    SELECT e.*, row_number() OVER (ORDER BY e.sort_key) AS rn
    FROM eligible e
    WHERE p_cursor IS NULL OR e.sort_key > p_cursor
    ORDER BY e.sort_key
    LIMIT (SELECT pr.page_size + 1 FROM params pr)
  )
  SELECT jsonb_build_object(
    'eligible_guest_count', (SELECT count(*) FROM eligible),
    'present_guest_count', (SELECT count(*) FROM shown),
    'likes_used', (
      SELECT count(*)
      FROM public.guest_swipes mine
      WHERE mine.swiper_user_id = p_viewer_id
        AND mine.event_id = p_event_id
        AND mine.liked = true
    ),
    'profiles', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', p.user_id,
          'first_name', u.first_name,
          'last_name', u.last_name,
          'avatar_url', u.avatar_url,
          'gender', p.gender,
          'picture_urls', to_jsonb(p.picture_urls),
          'age', p.age,
          'interests', to_jsonb(p.interests),
          'bio', p.bio,
          'liked_by_me', EXISTS (
            SELECT 1
            FROM public.guest_swipes mine
            WHERE mine.swiper_user_id = p_viewer_id
              AND mine.swiped_user_id = p.user_id
              AND mine.event_id = p_event_id
              AND mine.liked = true
          )
        )
        ORDER BY p.sort_key
      )
      FROM page p
      CROSS JOIN params pr
      LEFT JOIN public.users u ON u.id = p.user_id
      WHERE p.rn <= pr.page_size
    ), '[]'::jsonb),
    'next_cursor', (
      SELECT CASE
        WHEN pr.page_size > 0 AND EXISTS (SELECT 1 FROM page p WHERE p.rn > pr.page_size)
        THEN (SELECT max(p.sort_key) FROM page p WHERE p.rn <= pr.page_size)
      END
      FROM params pr
    ),
    'end_cursor', (
      SELECT max(p.sort_key)
      FROM page p
      CROSS JOIN params pr
      WHERE p.rn <= pr.page_size
    )
  )
$$;

REVOKE ALL ON FUNCTION public.get_swipe_deck(text, uuid, text, integer, integer, text[], text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_swipe_deck(text, uuid, text, integer, integer, text[], text, integer)
  TO service_role;

COMMIT;

-- Check after applying. Expect true, true, false, false:
-- SELECT position('viewer AS' IN p.prosrc) > 0 AS late_arrivals_last,
--        has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role,
--        has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated
-- FROM pg_proc p
-- JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.proname = 'get_swipe_deck';
