-- Migration: venue capacity categories, and the feature flag that lets
-- discovery leave out the events of venues below a size.
--
-- venues gets a capacity category and the research behind it:
--   capacity_category      XS under 50 people, S 50-149, M 150-299,
--                          L 300-599, XL 600-999, XXL 1,000 and more,
--                          UNKNOWN when the evidence is too thin. Every venue
--                          starts at UNKNOWN. The API compares categories by
--                          their order in code (venue-capacity/venue-capacity.ts),
--                          never by their text or this column's sort order.
--   capacity_estimate_min  the estimated range, in people
--   capacity_estimate_max
--   capacity_verified      a capacity the venue or an official document states
--   capacity_confidence    HIGH, MEDIUM, LOW or UNKNOWN
--   capacity_status        unresearched, estimated, needs_review or manual.
--                          Research never changes a manual row: an admin set
--                          it on the dashboard.
--   capacity_evidence      what each source said, a jsonb array
--   capacity_sources       the sources' links
--   capacity_notes         the reasoning, in a sentence or two
--   capacity_analyzed_at   when research or an admin last classified it
-- venues.capacity, the host's number for spots left, is another thing and
-- stays as it is (the importers set it to 100 for every venue).
--
-- feature_flags: settings the API reads per request (cached for 30 s) and
-- admins change on the dashboard without an app build. venue_capacity_filter
-- starts off. Turning it on with includeUnknownCapacity false before the
-- venues are researched hides the events of every venue still at UNKNOWN.
--
-- The API works before this is applied: the filter reads as off and the
-- dashboard's Capacity page says the migration is missing. The scrapers'
-- upserts name their columns, so a new imported venue gets the defaults and
-- a re-imported one keeps its classification. feature_flags follows
-- 20261020070215_private_tables_service_role_only.sql: RLS on with no
-- policies, and only the service role (the API) has grants, granted here
-- because Supabase gives new tables none since 2026-10-30. Safe to re-run.

BEGIN;

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS capacity_category text NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN IF NOT EXISTS capacity_estimate_min integer,
  ADD COLUMN IF NOT EXISTS capacity_estimate_max integer,
  ADD COLUMN IF NOT EXISTS capacity_verified integer,
  ADD COLUMN IF NOT EXISTS capacity_confidence text NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN IF NOT EXISTS capacity_status text NOT NULL DEFAULT 'unresearched',
  ADD COLUMN IF NOT EXISTS capacity_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS capacity_sources text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS capacity_notes text,
  ADD COLUMN IF NOT EXISTS capacity_analyzed_at timestamptz;

ALTER TABLE public.venues
  DROP CONSTRAINT IF EXISTS venues_capacity_category_check,
  DROP CONSTRAINT IF EXISTS venues_capacity_confidence_check,
  DROP CONSTRAINT IF EXISTS venues_capacity_status_check,
  DROP CONSTRAINT IF EXISTS venues_capacity_estimate_check,
  DROP CONSTRAINT IF EXISTS venues_capacity_verified_check,
  DROP CONSTRAINT IF EXISTS venues_capacity_evidence_check,
  DROP CONSTRAINT IF EXISTS venues_capacity_notes_length_check;
ALTER TABLE public.venues
  ADD CONSTRAINT venues_capacity_category_check
    CHECK (capacity_category IN ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'UNKNOWN')),
  ADD CONSTRAINT venues_capacity_confidence_check
    CHECK (capacity_confidence IN ('HIGH', 'MEDIUM', 'LOW', 'UNKNOWN')),
  ADD CONSTRAINT venues_capacity_status_check
    CHECK (capacity_status IN ('unresearched', 'estimated', 'needs_review', 'manual')),
  ADD CONSTRAINT venues_capacity_estimate_check
    CHECK (
      (capacity_estimate_min IS NULL OR capacity_estimate_min > 0)
      AND (capacity_estimate_max IS NULL OR capacity_estimate_max > 0)
      AND (
        capacity_estimate_min IS NULL
        OR capacity_estimate_max IS NULL
        OR capacity_estimate_max >= capacity_estimate_min
      )
    ),
  ADD CONSTRAINT venues_capacity_verified_check
    CHECK (capacity_verified IS NULL OR capacity_verified > 0),
  ADD CONSTRAINT venues_capacity_evidence_check
    CHECK (jsonb_typeof(capacity_evidence) = 'array'),
  ADD CONSTRAINT venues_capacity_notes_length_check
    CHECK (char_length(capacity_notes) <= 2000);

CREATE TABLE IF NOT EXISTS public.feature_flags (
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- The admin who saved it last (a Clerk user id); null when set by SQL.
  updated_by text,
  CONSTRAINT feature_flags_pkey PRIMARY KEY (key),
  CONSTRAINT feature_flags_key_length_check CHECK (char_length(key) <= 100)
);

-- Off, at L once turned on: the size the large-event strategy starts with.
INSERT INTO public.feature_flags (key, value)
VALUES (
  'venue_capacity_filter',
  '{"enabled": false, "minimumCapacity": "L", "includeUnknownCapacity": false}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.feature_flags FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.feature_flags TO service_role;

COMMIT;

-- Check after applying:
-- SELECT column_name, data_type, column_default FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'venues'
--   AND column_name LIKE 'capacity\_%' ORDER BY column_name;  -- expect 10 rows
-- SELECT capacity_category, capacity_status, count(*) FROM public.venues
-- GROUP BY 1, 2;                                  -- expect UNKNOWN / unresearched
-- SELECT key, value FROM public.feature_flags;    -- expect the filter, off
--
-- Turn the filter on (or use the dashboard's Capacity page):
-- UPDATE public.feature_flags
-- SET value = '{"enabled": true, "minimumCapacity": "L", "includeUnknownCapacity": false}',
--     updated_at = now()
-- WHERE key = 'venue_capacity_filter';
--
-- To undo:
-- DROP TABLE IF EXISTS public.feature_flags;
-- ALTER TABLE public.venues
--   DROP COLUMN IF EXISTS capacity_analyzed_at,
--   DROP COLUMN IF EXISTS capacity_notes,
--   DROP COLUMN IF EXISTS capacity_sources,
--   DROP COLUMN IF EXISTS capacity_evidence,
--   DROP COLUMN IF EXISTS capacity_status,
--   DROP COLUMN IF EXISTS capacity_confidence,
--   DROP COLUMN IF EXISTS capacity_verified,
--   DROP COLUMN IF EXISTS capacity_estimate_max,
--   DROP COLUMN IF EXISTS capacity_estimate_min,
--   DROP COLUMN IF EXISTS capacity_category;
