-- Migration: the like limit can be switched off.
--
-- submit_guest_swipe_with_limit gets p_enforce_like_limit (default true, so
-- a call without it keeps the limit). With false, every like is allowed:
-- like_limit comes back null and limit_reached false. The API passes false
-- while LIKE_LIMIT_ENABLED is unset (common/like-limit.ts). Likes stay final
-- either way: a like still can't be changed to a pass. The rest of the body
-- is 20261025103255_guest_safety_controls.sql's.
--
-- The new parameter changes the signature, so the old function is dropped
-- and the grants restated (service role only, as in
-- 20261020072217_close_remaining_anon_write_paths.sql). Until this is
-- applied, the API calls the old function and the limit stays on.

BEGIN;

DROP FUNCTION IF EXISTS public.submit_guest_swipe_with_limit(
  text, text, uuid, boolean, numeric, integer, text, integer, integer, text[]
);

CREATE FUNCTION public.submit_guest_swipe_with_limit(
  p_swiper_user_id text,
  p_swiped_user_id text,
  p_event_id uuid,
  p_liked boolean,
  p_max_like_percentage numeric DEFAULT 0.2,
  p_min_like_limit integer DEFAULT 3,
  p_gender_filter text DEFAULT 'everyone',
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL,
  p_interest_filters text[] DEFAULT '{}'::text[],
  p_enforce_like_limit boolean DEFAULT true
)
RETURNS TABLE (
  allowed boolean,
  was_already_liked boolean,
  likes_used integer,
  like_limit integer,
  eligible_guest_count integer,
  limit_reached boolean
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing_liked boolean;
  v_likes_used_before integer;
  v_likes_used_after integer;
  v_eligible_count integer;
  v_raw_limit integer;
  v_effective_limit integer;
  v_interest_filters text[] := COALESCE(p_interest_filters, '{}'::text[]);
  v_gender_filter text :=
    CASE
      WHEN p_gender_filter IN ('male', 'female', 'other', 'everyone') THEN p_gender_filter
      ELSE 'everyone'
    END;
BEGIN
  -- Serialize decisions per user/event to avoid concurrent limit bypasses.
  PERFORM pg_advisory_xact_lock(hashtext(p_swiper_user_id), hashtext(p_event_id::text));

  SELECT gs.liked
  INTO v_existing_liked
  FROM public.guest_swipes gs
  WHERE gs.swiper_user_id = p_swiper_user_id
    AND gs.swiped_user_id = p_swiped_user_id
    AND gs.event_id = p_event_id
  FOR UPDATE;

  SELECT COUNT(*)::integer
  INTO v_likes_used_before
  FROM public.guest_swipes gs
  WHERE gs.swiper_user_id = p_swiper_user_id
    AND gs.event_id = p_event_id
    AND gs.liked = true;

  WITH matched_ids AS (
    SELECT
      CASE
        WHEN m.guest_id_1 = p_swiper_user_id THEN m.guest_id_2
        ELSE m.guest_id_1
      END AS user_id
    FROM public.matches m
    WHERE m.event_id = p_event_id
      AND (m.guest_id_1 = p_swiper_user_id OR m.guest_id_2 = p_swiper_user_id)
  ),
  eligible_guests AS (
    SELECT DISTINCT
      g.user_id,
      g.gender,
      g.birthday,
      COALESCE(g.interests, '{}'::text[]) AS interests
    FROM public.event_sessions es
    INNER JOIN public.guests g ON g.user_id = es.user_id
    WHERE es.event_id = p_event_id
      AND es.exited_at IS NULL
      AND es.user_id <> p_swiper_user_id
      AND NOT EXISTS (
        SELECT 1
        FROM matched_ids mi
        WHERE mi.user_id = es.user_id
      )
      -- A block either way hides each guest from the other.
      AND NOT EXISTS (
        SELECT 1
        FROM public.guest_blocks gb
        WHERE (gb.blocker_id = p_swiper_user_id AND gb.blocked_id = es.user_id)
           OR (gb.blocker_id = es.user_id AND gb.blocked_id = p_swiper_user_id)
      )
      -- The guest's visibility: everyone, or only guests they liked here.
      AND (
        g.visibility = 'everyone'
        OR (
          g.visibility = 'liked'
          AND EXISTS (
            SELECT 1
            FROM public.guest_swipes theirs
            WHERE theirs.swiper_user_id = es.user_id
              AND theirs.swiped_user_id = p_swiper_user_id
              AND theirs.event_id = p_event_id
              AND theirs.liked = true
          )
        )
      )
  )
  SELECT COUNT(*)::integer
  INTO v_eligible_count
  FROM eligible_guests eg
  WHERE (v_gender_filter = 'everyone' OR eg.gender::text = v_gender_filter)
    AND (
      p_age_min IS NULL
      OR EXTRACT(YEAR FROM age(timezone('utc', now())::date, eg.birthday::date))::integer >= p_age_min
    )
    AND (
      p_age_max IS NULL
      OR EXTRACT(YEAR FROM age(timezone('utc', now())::date, eg.birthday::date))::integer <= p_age_max
    )
    AND (
      COALESCE(array_length(v_interest_filters, 1), 0) = 0
      OR EXISTS (
        SELECT 1
        FROM unnest(v_interest_filters) AS selected_interest
        WHERE selected_interest = ANY(eg.interests)
      )
    );

  -- No limit: every like is allowed, and like_limit is null.
  IF NOT COALESCE(p_enforce_like_limit, true) THEN
    v_raw_limit := NULL;
  ELSIF v_eligible_count <= 0 THEN
    v_raw_limit := 0;
  ELSE
    v_raw_limit := LEAST(
      v_eligible_count,
      GREATEST(
        p_min_like_limit,
        FLOOR(v_eligible_count * p_max_like_percentage)::integer
      )
    );
  END IF;

  v_effective_limit := CASE
    WHEN v_raw_limit IS NULL THEN NULL
    ELSE GREATEST(v_raw_limit, v_likes_used_before)
  END;

  -- Likes are final: a pass would lower likes_used and free a slot for
  -- another like.
  IF NOT p_liked AND COALESCE(v_existing_liked, false) THEN
    RETURN QUERY
    SELECT
      false,
      true,
      v_likes_used_before,
      v_effective_limit,
      v_eligible_count,
      COALESCE(v_likes_used_before >= v_effective_limit, false);
    RETURN;
  END IF;

  IF p_liked AND COALESCE(v_existing_liked, false) = false THEN
    IF v_effective_limit IS NOT NULL
      AND v_likes_used_before >= v_effective_limit THEN
      RETURN QUERY
      SELECT
        false,
        false,
        v_likes_used_before,
        v_effective_limit,
        v_eligible_count,
        true;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.guest_swipes (
    swiper_user_id,
    swiped_user_id,
    event_id,
    liked
  )
  VALUES (
    p_swiper_user_id,
    p_swiped_user_id,
    p_event_id,
    p_liked
  )
  ON CONFLICT (swiper_user_id, swiped_user_id, event_id)
  DO UPDATE
  SET
    liked = EXCLUDED.liked,
    updated_at = timezone('utc', now());

  SELECT COUNT(*)::integer
  INTO v_likes_used_after
  FROM public.guest_swipes gs
  WHERE gs.swiper_user_id = p_swiper_user_id
    AND gs.event_id = p_event_id
    AND gs.liked = true;

  v_effective_limit := CASE
    WHEN v_raw_limit IS NULL THEN NULL
    ELSE GREATEST(v_raw_limit, v_likes_used_after)
  END;

  RETURN QUERY
  SELECT
    true,
    (COALESCE(v_existing_liked, false) AND p_liked),
    v_likes_used_after,
    v_effective_limit,
    v_eligible_count,
    COALESCE(v_likes_used_after >= v_effective_limit, false);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_guest_swipe_with_limit(
  text, text, uuid, boolean, numeric, integer, text, integer, integer, text[], boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_guest_swipe_with_limit(
  text, text, uuid, boolean, numeric, integer, text, integer, integer, text[], boolean
) TO service_role;

COMMIT;

-- Check after applying; expect one row: 11 | f | f | t
-- SELECT p.pronargs,
--        has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
--        has_function_privilege('service_role', p.oid, 'EXECUTE') AS sr_exec
-- FROM pg_proc p
-- WHERE p.proname = 'submit_guest_swipe_with_limit'
--   AND p.pronamespace = 'public'::regnamespace;
