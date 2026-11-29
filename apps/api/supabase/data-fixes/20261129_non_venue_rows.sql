-- One-off data fix, applied by hand (not a migration): delete organizers and other Instagram accounts
-- that were imported as venues.
-- Project: tulum-demo (zebnwuzwezfzinvletji). Written 2026-11-29 from read-only lookups, after the owner
-- agreed to delete these 13 accounts; nothing has run it on Supabase. Tested on a throwaway
-- postgres:17-alpine loaded with the live definitions and the 29 November rows.
--
-- Why: the Instagram import of April-September 2026 stored every account it read as a venue, among them
-- party series, promoters and a city guide. Their bios point at the places where they play (Vinyl, Mama
-- Shelter, Open Air Corner, Gastrošor, Srbolek, 20/44). All but one sit at 0,0, off the coast of Africa;
-- one has no name at all.
--
-- What it deletes, 15 venue rows, their 15 venue_contacts rows and their 8 events:
--   GUŽVA® (guzva011, 2 events; its posts are at @vinyl.belgrade), HajdeDa Events® (hajdeda.bg, at Mama
--   Shelter), Skijam. (skijam.sc, at Mama Shelter), СУБОТАРЕЊЕ ☀️ SUBOTARENJE (subotarenje.bg, a matinee
--   at Umami, Gastrošor), Niko Nikom Ne Jebe Mater Morning Session (nnnjm_morningsession, at Srbolek),
--   Now in Belgrade (now.in.belgrade, a city guide), CoffeeParty.rs (coffeeparty.rs, 1 event), ФОМО
--   (fomo__fomo, 1 event) and its second row fomo__fomo, Jurka™ (jurkabelgrade, a festival at Open Air
--   Corner), BLNDR (blndr.bg, shows at Open Air Corner) and its second row blndr.bg, Inner Groove
--   (inner_groove_belgrade, 1 event, at 20/44), Da Ti Šapnem (da.ti.sapnem, a one-off at the corner of
--   Savska and Sarajevska), and the venue without a name (gajba011, 3 events, matinees and a night at
--   @tavan.belgrade).
--   The 8 events are all drafts, hidden from the app: April-May 2026 posts that the old extractor dated
--   2027-2029 (BUG-041). Nothing references them: no ticket, session, swipe, match, chat, engagement,
--   Instagram publication, guest report or guest's first event.
--
-- What references venues.id: only events.venue_id (ON DELETE CASCADE), so the events are deleted first,
-- explicitly; venues.contact_id -> venue_contacts.id is ON DELETE SET NULL, so the contacts are deleted
-- after the venues, as VenuesService.deleteVenueContact does. Each of these rows has its own contact.
--
-- They can't come back: the Instagram import no longer creates venues, and the Instagram posts scrape
-- (source 3, left out of the scheduled scrapes) reads the handles of guest_list venues only.
--
-- Not deleted here: EventZeka's PUB QUIZ HOUSE, Hotbeats Ofc, Sinkopa Drum n Bass, Belgrade Kitchen
-- Party and Esthetic Joys Embassy / EJE. EventZeka reads its whole venue directory on every run, so it
-- would import a deleted one again; they need an ignore list in the EventZeka scraper first.
--
-- 20261129_venue_duplicates.sql shares no row with this file (it no longer merges BLNDR's and ФОМО's two
-- rows), so the two can run in either order.
--
-- Checks: every row must still have its name and scraper 'instagram', and every event on these rows
-- must still be an unreferenced draft; otherwise it raises an error and changes nothing. Every table in
-- public is counted before and after: venues must lose exactly 15 rows, venue_contacts 15 and events
-- the ones deleted, and every other table must keep its count. Run twice, the second run stops at the
-- first check.
--
-- Expected: the notices "deleted 8 events", "deleted 15 venues" and "deleted 15 venue contacts".
--
-- Before you run it, save the output of step 1: it is what step 4 needs to undo the fix.

-- ── 1. Backup: every row the fix deletes, as one JSON value ────────────────────────────────────────

SELECT json_build_object(
  'venues', (SELECT json_agg(v ORDER BY v.id) FROM public.venues v WHERE v.id IN (
    '686cf27c-ef16-4f3a-992b-d6e357d76a5d', '40134188-09f7-478f-834c-085f8b76a64a',
    '9cb4ec43-1033-4821-a329-64b3cf1f13ea', '823e8a97-9e10-4d6a-833d-9a6e5ecbaf74',
    '6154d595-024f-4967-bae7-c570ab5a0f39', '81106649-6490-4596-9976-04d85cd25b64',
    '40124cf8-e64c-4975-9377-dc7c2a86d4db', '881ff049-e5fc-43fb-abcc-994754681d3c',
    '528b74d4-5f47-4a02-9ebb-1d926d39e09e', 'eb58e9a9-6829-4a9a-88d2-b73163283af0',
    '7639b090-f61c-416c-922f-0499ffff821a', 'e66f4202-a941-43e6-882d-e6bb60ab185d',
    '00a39533-7b96-4ab3-8c24-2c2af64b6b3a', '0f4fd170-8539-40ed-b266-43d6317888f0',
    'ebf1161b-a2cd-4844-9e97-65615fe8a8d4')),
  'venue_contacts', (SELECT json_agg(c ORDER BY c.id) FROM public.venue_contacts c WHERE c.id IN (
    SELECT v.contact_id FROM public.venues v WHERE v.id IN (
      '686cf27c-ef16-4f3a-992b-d6e357d76a5d', '40134188-09f7-478f-834c-085f8b76a64a',
      '9cb4ec43-1033-4821-a329-64b3cf1f13ea', '823e8a97-9e10-4d6a-833d-9a6e5ecbaf74',
      '6154d595-024f-4967-bae7-c570ab5a0f39', '81106649-6490-4596-9976-04d85cd25b64',
      '40124cf8-e64c-4975-9377-dc7c2a86d4db', '881ff049-e5fc-43fb-abcc-994754681d3c',
      '528b74d4-5f47-4a02-9ebb-1d926d39e09e', 'eb58e9a9-6829-4a9a-88d2-b73163283af0',
      '7639b090-f61c-416c-922f-0499ffff821a', 'e66f4202-a941-43e6-882d-e6bb60ab185d',
      '00a39533-7b96-4ab3-8c24-2c2af64b6b3a', '0f4fd170-8539-40ed-b266-43d6317888f0',
      'ebf1161b-a2cd-4844-9e97-65615fe8a8d4'))),
  'events', (SELECT json_agg(e ORDER BY e.id) FROM public.events e WHERE e.venue_id IN (
    '686cf27c-ef16-4f3a-992b-d6e357d76a5d', '40134188-09f7-478f-834c-085f8b76a64a',
    '9cb4ec43-1033-4821-a329-64b3cf1f13ea', '823e8a97-9e10-4d6a-833d-9a6e5ecbaf74',
    '6154d595-024f-4967-bae7-c570ab5a0f39', '81106649-6490-4596-9976-04d85cd25b64',
    '40124cf8-e64c-4975-9377-dc7c2a86d4db', '881ff049-e5fc-43fb-abcc-994754681d3c',
    '528b74d4-5f47-4a02-9ebb-1d926d39e09e', 'eb58e9a9-6829-4a9a-88d2-b73163283af0',
    '7639b090-f61c-416c-922f-0499ffff821a', 'e66f4202-a941-43e6-882d-e6bb60ab185d',
    '00a39533-7b96-4ab3-8c24-2c2af64b6b3a', '0f4fd170-8539-40ed-b266-43d6317888f0',
    'ebf1161b-a2cd-4844-9e97-65615fe8a8d4'))
) AS backup;

-- ── 2. The delete ───────────────────────────────────────────────────────────────────────────────

BEGIN;

-- The 15 rows, each with the name it had on 29 November.
CREATE TEMP TABLE non_venue_rows (
  id uuid PRIMARY KEY,
  name text NOT NULL
) ON COMMIT DROP;

INSERT INTO non_venue_rows (id, name) VALUES
  ('686cf27c-ef16-4f3a-992b-d6e357d76a5d', 'GUŽVA®'),
  ('40134188-09f7-478f-834c-085f8b76a64a', 'HajdeDa Events®'),
  ('9cb4ec43-1033-4821-a329-64b3cf1f13ea', 'Skijam.'),
  ('823e8a97-9e10-4d6a-833d-9a6e5ecbaf74', 'СУБОТАРЕЊЕ ☀️ SUBOTARENJE'),
  ('6154d595-024f-4967-bae7-c570ab5a0f39', 'Niko Nikom Ne Jebe Mater Morning Session'),
  ('81106649-6490-4596-9976-04d85cd25b64', 'Now in Belgrade'),
  ('40124cf8-e64c-4975-9377-dc7c2a86d4db', 'CoffeeParty.rs'),
  ('881ff049-e5fc-43fb-abcc-994754681d3c', 'ФОМО'),
  ('528b74d4-5f47-4a02-9ebb-1d926d39e09e', 'fomo__fomo'),
  ('eb58e9a9-6829-4a9a-88d2-b73163283af0', 'Jurka™'),
  ('7639b090-f61c-416c-922f-0499ffff821a', 'BLNDR'),
  ('e66f4202-a941-43e6-882d-e6bb60ab185d', 'blndr.bg'),
  ('00a39533-7b96-4ab3-8c24-2c2af64b6b3a', 'Inner Groove'),
  ('0f4fd170-8539-40ed-b266-43d6317888f0', 'Da Ti Šapnem'),
  -- gajba011, stored without a name.
  ('ebf1161b-a2cd-4844-9e97-65615fe8a8d4', '');

DO $$
DECLARE
  n bigint;
  expected bigint;
  deleted_events bigint;
  problems text;
  tbl text;
  counts_before jsonb := '{}';
  counts_after jsonb := '{}';
  contacts uuid[];
BEGIN
  -- Hold the rows, so a scrape can't add an event to one while this runs.
  PERFORM 1 FROM public.venues v WHERE v.id IN (SELECT id FROM non_venue_rows) FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM public.venues v JOIN non_venue_rows r ON r.id = v.id) THEN
    RAISE EXCEPTION 'nothing to do: none of the 15 rows exists any more';
  END IF;

  -- Every row as it was on 29 November.
  SELECT string_agg(format('%s is not the Instagram row "%s"', r.id, r.name), '; ') INTO problems
    FROM non_venue_rows r LEFT JOIN public.venues v ON v.id = r.id
   WHERE v.name IS DISTINCT FROM r.name OR v.scraper IS DISTINCT FROM 'instagram';
  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'changed since 29 November, nothing done: %', problems;
  END IF;

  -- Their events must all be drafts that nothing points at.
  SELECT string_agg(format('"%s" (%s)', e.title, e.status), '; ') INTO problems
    FROM public.events e
   WHERE e.venue_id IN (SELECT id FROM non_venue_rows) AND e.status <> 'draft';
  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'an event on these rows is not a draft, nothing done: %', problems;
  END IF;

  SELECT string_agg(ref, '; ') INTO problems FROM (
    SELECT 'tickets' AS ref FROM public.tickets x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'event_sessions' FROM public.event_sessions x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'guest_swipes' FROM public.guest_swipes x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'matches' FROM public.matches x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'chats' FROM public.chats x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'event_engagements' FROM public.event_engagements x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'social_media_publications' FROM public.social_media_publications x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'guest_reports' FROM public.guest_reports x
     WHERE x.event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
    UNION SELECT 'guests.first_event_id' FROM public.guests x
     WHERE x.first_event_id IN (SELECT e.id FROM public.events e JOIN non_venue_rows r ON r.id = e.venue_id)
  ) refs;
  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'rows in % point at events on these rows, nothing done', problems;
  END IF;

  SELECT array_agg(v.contact_id) INTO contacts
    FROM public.venues v
   WHERE v.id IN (SELECT id FROM non_venue_rows) AND v.contact_id IS NOT NULL;

  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO n;
    counts_before := counts_before || jsonb_build_object(tbl, n);
  END LOOP;

  -- 1. Their events.
  DELETE FROM public.events e
   WHERE e.venue_id IN (SELECT id FROM non_venue_rows) AND e.status = 'draft';
  GET DIAGNOSTICS deleted_events = ROW_COUNT;

  -- 2. The rows.
  DELETE FROM public.venues v
   USING non_venue_rows r
   WHERE v.id = r.id AND v.name = r.name AND v.scraper = 'instagram'
     AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.venue_id = v.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 15 THEN RAISE EXCEPTION 'deleted % rows, expected 15; nothing done', n; END IF;

  -- 3. Their contacts.
  DELETE FROM public.venue_contacts c
   WHERE c.id = ANY (contacts)
     AND NOT EXISTS (SELECT 1 FROM public.venues v WHERE v.contact_id = c.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 15 THEN RAISE EXCEPTION 'deleted % contacts, expected 15; nothing done', n; END IF;

  -- Only venues, venue_contacts and events changed size, by exactly that much.
  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO n;
    counts_after := counts_after || jsonb_build_object(tbl, n);
    expected := coalesce((counts_before ->> tbl)::bigint, 0)
                - CASE tbl WHEN 'venues' THEN 15 WHEN 'venue_contacts' THEN 15
                           WHEN 'events' THEN deleted_events ELSE 0 END;
    IF n <> expected THEN
      RAISE EXCEPTION 'table % has % rows, expected %; nothing done', tbl, n, expected;
    END IF;
  END LOOP;

  RAISE NOTICE 'deleted % events', deleted_events;
  RAISE NOTICE 'deleted 15 venues';
  RAISE NOTICE 'deleted 15 venue contacts';
  RAISE NOTICE 'row counts after: %', counts_after;
END $$;

-- Expect no rows: none of the 15 is left. If the block above raised an error, this fails too and
-- nothing is changed.
SELECT v.id, v.name FROM public.venues v WHERE v.id IN (SELECT id FROM non_venue_rows);

COMMIT;

-- ── 3. Undo, if needed ──────────────────────────────────────────────────────────────────────────
-- Puts back what step 1 saved: the contacts, then the venues, then their events. Put the JSON step 1
-- printed in place of the placeholder; as written it fails.
--
-- BEGIN;
-- CREATE TEMP TABLE non_venue_backup ON COMMIT DROP AS
-- SELECT '<paste the backup JSON here>'::json AS b;
-- INSERT INTO public.venue_contacts
-- SELECT * FROM json_populate_recordset(null::public.venue_contacts,
--                                       (SELECT b -> 'venue_contacts' FROM non_venue_backup));
-- INSERT INTO public.venues
-- SELECT * FROM json_populate_recordset(null::public.venues,
--                                       (SELECT b -> 'venues' FROM non_venue_backup));
-- INSERT INTO public.events
-- SELECT * FROM json_populate_recordset(null::public.events,
--                                       (SELECT b -> 'events' FROM non_venue_backup));
-- COMMIT;
