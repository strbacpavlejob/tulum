-- Migration: how many followers each venue's Instagram account has, so that
-- the Instagram posts, stories and reels can put the venues with the most
-- followers first.
--
-- venue_contacts.instagram_followers: the account's followers when they were
-- last read, from Apify's Instagram profile scraper. Null while unknown (no
-- account, or not read yet), which the API counts as none.
-- venue_contacts.instagram_followers_updated_at: when they were read.
--
-- data-fixes/20261202_instagram_followers.sql fills them in for the first
-- time; a job may refresh them later. The API reads the columns when they
-- are there and ranks every venue alike until then. The table's grants cover
-- new columns. Safe to re-run.

BEGIN;

ALTER TABLE public.venue_contacts
  ADD COLUMN IF NOT EXISTS instagram_followers integer,
  ADD COLUMN IF NOT EXISTS instagram_followers_updated_at timestamptz;

ALTER TABLE public.venue_contacts
  DROP CONSTRAINT IF EXISTS venue_contacts_instagram_followers_check;
ALTER TABLE public.venue_contacts
  ADD CONSTRAINT venue_contacts_instagram_followers_check
    CHECK (instagram_followers IS NULL OR instagram_followers >= 0);

COMMIT;

-- Check after applying:
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'venue_contacts'
--   AND column_name LIKE 'instagram_followers%';      -- expect 2 rows
--
-- To undo:
-- ALTER TABLE public.venue_contacts
--   DROP COLUMN IF EXISTS instagram_followers_updated_at,
--   DROP COLUMN IF EXISTS instagram_followers;
