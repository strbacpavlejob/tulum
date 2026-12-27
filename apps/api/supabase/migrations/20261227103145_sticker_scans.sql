-- Migration: every time a sticker's or poster's QR code opens the web app.
--
-- guests.first_source only counts the scans that end in a sign-up, once per
-- guest. sticker_scans keeps each landing with a ?src= tag, signed in or not,
-- so the stickers at stops and faculties can be compared by how often they
-- are scanned.
--
-- source: the tag, e.g. s-etf from mobile.tulum-app.com/?src=s-etf.
-- path: the page the code opened (/, /v/<venue>, /e/<event>).
-- user_id: the guest, when they were already signed in. A deleted account
--   leaves its scans anonymous (ON DELETE SET NULL).
-- visitor_id: a random id the browser keeps, so repeat scans by one phone
--   can be told from scans by many. Not linked to anything else.
-- platform: where the app ran, e.g. web-android-instagram.
--
-- The API answers before this is applied: it logs that the scan wasn't kept.
-- RLS on with no policies, and only the service role (the API) has grants,
-- since Supabase gives new tables none from 2026-10-30. Safe to re-run.

BEGIN;

CREATE TABLE IF NOT EXISTS public.sticker_scans (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  source text NOT NULL,
  path text,
  user_id text,
  visitor_id text,
  platform text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sticker_scans_pkey PRIMARY KEY (id),
  CONSTRAINT sticker_scans_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES public.users (id) ON DELETE SET NULL,
  CONSTRAINT sticker_scans_source_check
    CHECK (source ~ '^[A-Za-z0-9_-]{1,32}$'),
  CONSTRAINT sticker_scans_path_check
    CHECK (path IS NULL OR char_length(path) <= 200),
  CONSTRAINT sticker_scans_visitor_id_check
    CHECK (visitor_id IS NULL OR visitor_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  CONSTRAINT sticker_scans_platform_check
    CHECK (platform IS NULL OR platform ~ '^[a-z0-9-]{1,64}$')
);

CREATE INDEX IF NOT EXISTS sticker_scans_source_created_at_idx
  ON public.sticker_scans (source, created_at);
CREATE INDEX IF NOT EXISTS sticker_scans_user_id_idx
  ON public.sticker_scans (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.sticker_scans ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.sticker_scans FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sticker_scans
  TO service_role;

COMMIT;

-- Check after applying:
-- SELECT count(*) FROM public.sticker_scans;              -- expect 0, no error
--
-- Scans per sticker:
-- SELECT source, count(*) AS scans, count(DISTINCT visitor_id) AS phones,
--        count(DISTINCT user_id) AS signed_in_guests, max(created_at) AS last
-- FROM public.sticker_scans GROUP BY source ORDER BY scans DESC;
--
-- To undo:
-- DROP TABLE IF EXISTS public.sticker_scans;
