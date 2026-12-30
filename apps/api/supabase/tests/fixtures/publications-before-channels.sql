-- Rows as the history had them before 20261230203512 (no channel or week):
-- a story, Monday's week post, a group's post and a New Year carousel, at
-- times on either side of a Belgrade week's end.
WITH venue AS (
  INSERT INTO public.venues DEFAULT VALUES RETURNING id
), events AS (
  INSERT INTO public.events (venue_id)
  SELECT id FROM venue, generate_series(1, 4)
  RETURNING id
), numbered AS (
  SELECT id, row_number() OVER (ORDER BY id) AS n FROM events
)
INSERT INTO public.social_media_publications
  (event_id, platform, format, status, run_key, created_at, media_id, published_at)
SELECT id, 'instagram', r.format, 'published', r.run_key, r.created_at,
  'media-' || n, r.created_at
FROM numbered
JOIN (VALUES
  (1, 'story', 'story:2026-12-27T17:00:a', timestamptz '2026-12-27 22:30+00'),
  (2, 'feed', 'feed:2026-12-28:week:b', timestamptz '2026-12-27 23:30+00'),
  (3, 'feed', 'feed:2026-12-29:culture:c', timestamptz '2026-12-29 17:05+00'),
  (4, 'feed', 'feed:new-year:2026-12-31-a:d', timestamptz '2026-12-31 12:00+00')
) AS r (n, format, run_key, created_at) USING (n);
