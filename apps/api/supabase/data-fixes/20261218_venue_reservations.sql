-- One-off data fix, applied by hand (not a migration): imported venues take reservations by venue type.
-- Project: tulum-demo (zebnwuzwezfzinvletji). Written 2026-12-18 from read-only lookups; nothing has run it.
--
-- Why: venues.requires_reservation defaults to true (migrations/20260527_venue_requires_reservation.sql)
-- and the importers never set it, so all 650 venues had it on, and 554 of the 560 upcoming events
-- offered the venue's contacts for a reservation, cafés and event venues included. Clubs, restaurants
-- and taverns take reservations; bars, cafés and event venues mostly don't, and a host can still
-- switch it on for one venue on the dashboard. The importers now set it by type when they create a
-- venue (venueTypeTakesReservations in src/supabase/scraped-rows.ts).
--
-- Only imported venues (scraper set) change. The 20 venues made in the dashboard (scraper null) keep
-- what was set there.
--
-- Afterwards (630 imported venues): on for 180 (club 64, restaurant 100, tavern 16), off for 450
-- (bar 211, event_venue 206, cafe 33).
--
-- Expected: UPDATE 450. Running the file twice changes nothing more.

BEGIN;

UPDATE public.venues
SET requires_reservation = (venue_type IN ('club', 'restaurant', 'tavern')),
    updated_at = now()
WHERE scraper IS NOT NULL
  AND requires_reservation IS DISTINCT FROM (venue_type IN ('club', 'restaurant', 'tavern'));

COMMIT;
