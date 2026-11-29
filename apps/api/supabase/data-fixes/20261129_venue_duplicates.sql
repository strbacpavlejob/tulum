-- One-off data fix, applied by hand (not a migration): merge venue rows that are one place.
-- Project: tulum-demo (zebnwuzwezfzinvletji). Written 2026-11-29 from read-only lookups; nothing has run
-- it on Supabase. Tested on a throwaway postgres:17-alpine loaded with the live definitions and all of
-- the 29 November rows (venues, venue_contacts, events and every table that references events).
--
-- Why: the four scrapers stored some places more than once: the Instagram import once by display name
-- and again by handle ("Kuglaš" and "kuglasbg"), and GoOut, Guest List and EventZeka each under the name
-- they use ("Hype" and "HYPE", "Sloboda" and "Sloboda Disco Club"). Events then go to one copy or the
-- other, and the copies at 0,0 or abroad ("blndr.bg" in Israel, "20_44.nightclub" in Ecuador) put pins
-- far from Belgrade.
--
-- What it does: 24 rows in 22 groups are merged into one row each. For every group it moves the events
-- of the other rows to the kept row, gives the kept row what only another copy had (a real point or
-- address, a phone, the Instagram handle EventZeka knows it by, a picture, the name Guest List uses),
-- deletes the other rows, and then deletes their venue_contacts rows that no venue uses any more.
--
-- What references venues.id (read from the catalog on 29 November):
--   events.venue_id  events_venue_id_fkey  ON DELETE CASCADE. Nothing else: no other foreign key, no
--   trigger on venues, events or venue_contacts, and no other column holds these venue ids (every text,
--   uuid, JSON and array column in public was searched for them). Deleting a venue would delete its
--   events, and with them their tickets, event_sessions, guest_swipes, matches, chats, event_engagements
--   and social_media_publications (all ON DELETE CASCADE on event_id; guests.first_event_id and
--   guest_reports.event_id are SET NULL). So the events move first, keeping their ids, and a row is
--   deleted only when no event points at it.
--   venues.contact_id -> venue_contacts.id is ON DELETE SET NULL. A dropped row's contact is deleted
--   when no venue uses it, as VenuesService.deleteVenueContact does.
--   Pictures stored under venue-images/scraped/<id>/ keep working: no R2 object is removed.
--
-- How the kept row was chosen. The scrapers find a stored venue again by the same Instagram handle or
-- phone, by the same name within 1 km, by the same name without words like "club" or "bar" within
-- 300 m, or by a score of position, name and address (DuplicateCheckerService). GoOut and Guest List
-- send no handle, so they find a venue by its name; EventZeka reads its whole venue directory on every
-- run and finds a venue by name or by the handle on the venue's page. A copy deleted here must still be
-- found that way on its scraper's next run, or that run imports it again. So the kept row has the name
-- GoOut or Guest List use, and the handle EventZeka uses. The Instagram import no longer creates
-- venues, so its copies can't come back. The Instagram posts scrape reads the handles of guest_list
-- venues only, and this fix changes none of them. A check run on the merged rows with the API's
-- DuplicateCheckerService matched every deleted copy of GoOut, Guest List and EventZeka to its kept row
-- but one: Guest List's "Boutique 3". Guest List makes venues only from event pages and has never had an
-- event there; if it lists one, the event comes in with a new "Boutique 3" row.
--
-- Not merged here:
--   - Lasta: GoOut's "Lasta - Gradski klub" and Guest List's "Lasta Club" both listed an event this
--     week. No single name matches both, so a merged row would split again on the next run (Guest
--     List's "Lasta Splav" is merged into "Lasta Club"). They need a venue alias that the duplicate
--     checker reads.
--   - Places EventZeka lists on two pages, or as a separate page beside GoOut's row: "Lako → now APEX
--     LAB" and "APEX LAB Beograd", "Chillton" and "Chillton Bašta", "New Tekstil" and "New Tekstil
--     house", "Pinecone Bar & Theater" and "House of Pinecone", "Stand Up Ben Akiba" (GoOut's
--     "Ben Akiba"), "BARAKA BAŠTA" (GoOut's "Baraka klub"). EventZeka would import a deleted page again
--     unless the kept row took that page's handle instead of its own: an old account, a garden's, a
--     programme's or an events account. These need the same alias, or an EventZeka ignore list.
--   - Freestyler's four rows become two, not one: the summer splav (GoOut, Bulevar vojvode Mišića bb)
--     and the winter stage in Beton hala are 2.2 km apart, and check-in needs a guest within 300 m of
--     the venue's point. Both keep the handle freestylerbelgrade_official.
--   - Look alike but are different places: The Bristol with Elizabeth and Beatrice (the hotel, its bar
--     and its restaurant), the Gastrošor, Cetinjska 15 and Karađorđeva 44 venues, Zappa Bar / Barka /
--     Baza, Funk and Soul pub / Gastro ("sister" pubs), Money / New Money, and the branches of
--     Shootiranje, Konoba Akustik, Kafeterija, Pretop, Le Petit Bistro and Homa.
--   - Not clear, left for the owner: Ljubavnica Bar / Ljubica Beograd (same point), Dear Darling... /
--     Petra 45 (both Kralja Petra 45), D59B / RADIO.D59B, Bee Center Silosi / Silosi, Kafana Druga Kuća /
--     Kafana Druga Kuca Gaucosi, Kaldrma Bar / Gastro Bar Kaldrma, KC Elektropionir / Anti Shop
--     Elektropionir, Remiks Night Club / Hype (both Karađorđeva 46), Brankow Club / The Bank (both
--     Crnogorska 12), Backdoor 5 / Passengers Bar (Simina 5), After / Vibe / Backstage (Makedonska 4).
--   - Organizers and other rows that aren't venues (GUŽVA®, HajdeDa Events®, PUB QUIZ HOUSE, the venue
--     without a name, ...): not changed by this file. BLNDR and ФОМО are among them; their two copies
--     are merged here all the same.
--
-- 20261129_venue_types.sql retyped 10 of the rows deleted here: Freestyler Belgrade Nightclub,
-- NACIONALNA KLASA, Tradicija Restaurant & Events, Tradicija, klub20_44, Lasta Splav, Money Belgrade
-- RnB Night Club, moneyclubbelgrade, Gradska Kafana and Leto (and 10 of the kept rows). It has been
-- applied (on 29 November all of its 173 rows had their new type), so the order of the two files
-- doesn't matter; run again afterwards, it updates nothing.
--
-- Checks: every row must still have the name it had on 29 November, and every value this file
-- replaces must still be the one read then; otherwise it raises an error and changes nothing. Every
-- table in public is counted before and after: venues must lose exactly 24 rows and venue_contacts 14,
-- and every other table, events included, must keep its count. Run twice, the second run stops at the
-- first check.
--
-- Expected: the notices "moved N events" (3 on 29 November: Guest List's past events at Freestyler
-- Winterstage and The Bank, which a scrape's cleanup may delete before this runs), "deleted 24 venues"
-- and "deleted 14 venue contacts".
--
-- Before you run it, save the output of step 1: it is what step 4 needs to undo the fix.

-- ── 1. Backup: every row the fix changes or deletes, as one JSON value ─────────────────────────────

SELECT json_build_object(
  'venues', (SELECT json_agg(v ORDER BY v.id) FROM public.venues v WHERE v.id IN (
    '33e6a75e-1786-446c-82af-d789b69d4904', 'ebee6b14-edb5-4442-89b4-e2623ce0ef28',
    '8684b4e7-9ef5-4b87-8e2b-51ce0dd7c04d', '128cc9ff-c858-4227-bfad-6ccce624cbb7',
    'fad07057-9ccd-43d2-be44-f2b2d1e8d890', '4c1b075a-7c65-4256-8a33-34d0d8c1c17b',
    '7639b090-f61c-416c-922f-0499ffff821a', 'e66f4202-a941-43e6-882d-e6bb60ab185d',
    '881ff049-e5fc-43fb-abcc-994754681d3c', '528b74d4-5f47-4a02-9ebb-1d926d39e09e',
    '480219aa-d386-45c1-bd60-8b87dd938d5b', 'b6ef0edf-977d-4fed-954f-d8dff9dc0b44',
    '14112d9f-bdbf-4e46-8452-cb499489bbbf', '7d92793f-22f1-4850-9e70-3227f53dd472',
    '726b1907-6491-4260-896c-3d46c76fc45d', 'e09f7b53-c2da-438a-915f-62452654be71',
    'bcbb3f9c-2e81-439f-8718-0b737f6badf2', 'adb5fcd8-75fa-40d4-b30e-a199d2902fc2',
    '3fe88778-c595-4d92-862b-8fe9928216d0', '61d77915-3a97-4db9-bcb3-b4ec5ee72743',
    '60ac0414-0597-4719-8f19-3e75a073e4b3', '5fa597c5-1d5d-4762-a68b-c17460b9fa65',
    'db6b7d72-0c25-4ba8-a354-8b9b6b9028b5', '0d0b6c09-3f64-40a8-b236-944c123da317',
    '6604fcb6-b4f6-48b7-9026-6d1a6e48be76', '49a57a2d-e4d7-4604-ad7e-10ca1b81b73c',
    'b5fd5b07-2b86-488e-859d-13674c763ffe', '15ad31c3-6e45-4a1f-a153-58c612a9bad5',
    '5f89f39d-0a5b-4bec-82e0-45f30e72ac40', '1f93de96-fb9c-46ee-9c4a-5364495b2eb2',
    'dfccc248-0732-4879-8e55-ff8d124f685b', '2919f79c-29d0-453c-a090-ce8c500a52c3',
    'eddee745-d250-4cc5-91b7-44a0385f5b65', 'a5278a16-b8eb-4072-8db8-923f3bda61ed',
    'e007c5e3-c1bd-4863-967c-c945fe69840c', '55067f56-2a46-4750-91b7-598300538b48',
    'c9dcfe7f-c7ae-4907-b383-50d0d1251413', '1e381992-8aa0-4e2b-a0cc-55309bb4a187',
    '2c7a7ae5-eac0-4f1c-a99e-86bc6c8c5e6b', 'd6c88c3d-c0bd-4daa-a7ba-5f41a7f05934',
    '14f2151c-efcf-4ec2-b615-1bb5cf0ab399', '5de61595-c3e6-4f1e-98c5-75733de9bd54',
    '4dccea45-0402-4c6f-8133-c19465d7aec7', '14faa4a8-1e98-491b-be5a-5be5bafb6839',
    '1f88486d-6318-45a4-9666-7616636f6740', 'c34f0200-01ea-43d0-9a2b-9f2e53f608c0')),
  'venue_contacts', (SELECT json_agg(c ORDER BY c.id) FROM public.venue_contacts c WHERE c.id IN (
    'df4f10e6-48e7-4bfd-813e-64bf7b9806a7', 'ef36d52a-35ac-4fc8-8063-4474e9d1d370',
    'b3ac03f3-b7bc-4421-ac56-4efca125a184', '0e504b51-28c4-48e4-88e9-237a41a4480a',
    '4cda4ed4-a280-40f4-a894-4319d1eb6a8f', '5c56f146-a6dc-46a7-8ac0-c7110dce0eef',
    '8c9b236a-3dac-4f76-94d2-8955fef2c82f', 'd73dea62-0872-4813-a4c7-d931e9b292f3',
    '03e73a49-7af8-4682-a992-c4fe32ea788e', '28286785-5b33-44ed-9f9f-e2a0a3f291c1',
    '484ddddf-f4c3-4f2f-9307-322ba6f80fad', 'eccd3dcc-3544-49f1-b8eb-5f3e74f2e488',
    '82bc19b1-c82f-4e8a-8b29-ab38caa37391', '8e45e712-0044-4b34-a1c9-786e7413c4b8')),
  'events', (SELECT json_agg(json_build_object('id', e.id, 'venue_id', e.venue_id,
                                               'updated_at', e.updated_at) ORDER BY e.id)
             FROM public.events e WHERE e.venue_id IN (
    'ebee6b14-edb5-4442-89b4-e2623ce0ef28', '128cc9ff-c858-4227-bfad-6ccce624cbb7',
    '4c1b075a-7c65-4256-8a33-34d0d8c1c17b', 'e66f4202-a941-43e6-882d-e6bb60ab185d',
    '528b74d4-5f47-4a02-9ebb-1d926d39e09e', 'b6ef0edf-977d-4fed-954f-d8dff9dc0b44',
    '7d92793f-22f1-4850-9e70-3227f53dd472', 'e09f7b53-c2da-438a-915f-62452654be71',
    'adb5fcd8-75fa-40d4-b30e-a199d2902fc2', '61d77915-3a97-4db9-bcb3-b4ec5ee72743',
    '5fa597c5-1d5d-4762-a68b-c17460b9fa65', 'db6b7d72-0c25-4ba8-a354-8b9b6b9028b5',
    '6604fcb6-b4f6-48b7-9026-6d1a6e48be76', 'b5fd5b07-2b86-488e-859d-13674c763ffe',
    '5f89f39d-0a5b-4bec-82e0-45f30e72ac40', 'dfccc248-0732-4879-8e55-ff8d124f685b',
    '2919f79c-29d0-453c-a090-ce8c500a52c3', 'a5278a16-b8eb-4072-8db8-923f3bda61ed',
    '55067f56-2a46-4750-91b7-598300538b48', '1e381992-8aa0-4e2b-a0cc-55309bb4a187',
    'd6c88c3d-c0bd-4daa-a7ba-5f41a7f05934', '5de61595-c3e6-4f1e-98c5-75733de9bd54',
    '14faa4a8-1e98-491b-be5a-5be5bafb6839', 'c34f0200-01ea-43d0-9a2b-9f2e53f608c0'))
) AS backup;

-- ── 2. The merge ────────────────────────────────────────────────────────────────────────────────

BEGIN;

-- One row per deleted copy: the kept row and the copy, each with the name it had on 29 November.
CREATE TEMP TABLE venue_merge (
  keep_id uuid NOT NULL,
  keep_name text NOT NULL,
  drop_id uuid PRIMARY KEY,
  drop_name text NOT NULL
) ON COMMIT DROP;

INSERT INTO venue_merge (keep_id, keep_name, drop_id, drop_name) VALUES
  -- Freestyler, the summer splav: GoOut's row. Instagram's second row has the same handle and a summer
  -- bio, at an address that isn't Freestyler's.
  ('33e6a75e-1786-446c-82af-d789b69d4904', 'Freestyler',
   'ebee6b14-edb5-4442-89b4-e2623ce0ef28', 'Freestyler Belgrade Nightclub'),
  -- Freestyler Winterstage, Beton hala: Instagram's "Freestyler Nightclub" (Bulevar Vojvode Bojovića
  -- 30, bio "#winterstage", the handle) takes Guest List's name and its event. Guest List's row has
  -- no handle; giving it one would add the account to the Instagram posts scrape.
  ('8684b4e7-9ef5-4b87-8e2b-51ce0dd7c04d', 'Freestyler Nightclub',
   '128cc9ff-c858-4227-bfad-6ccce624cbb7', 'Freestyler Winterstage'),
  -- Same Instagram account (angrymonkbelgrade); the kept row has the phone and takes the address.
  ('fad07057-9ccd-43d2-be44-f2b2d1e8d890', 'Angry Monk',
   '4c1b075a-7c65-4256-8a33-34d0d8c1c17b', 'Angry Monk Belgrade'),
  -- Same account (blndr.bg), an organizer at Open Air Corner; the copy was placed in Israel.
  ('7639b090-f61c-416c-922f-0499ffff821a', 'BLNDR',
   'e66f4202-a941-43e6-882d-e6bb60ab185d', 'blndr.bg'),
  -- Same account (fomo__fomo), an organizer; the copy was placed in Spain.
  ('881ff049-e5fc-43fb-abcc-994754681d3c', 'ФОМО',
   '528b74d4-5f47-4a02-9ebb-1d926d39e09e', 'fomo__fomo'),
  -- Same account (jasta_bar); the kept row has the 3 events and the address.
  ('480219aa-d386-45c1-bd60-8b87dd938d5b', 'JAŠTA',
   'b6ef0edf-977d-4fed-954f-d8dff9dc0b44', 'jasta_bar'),
  -- Same account (kuglasbg), same point; the kept row has the address and the bio.
  ('14112d9f-bdbf-4e46-8452-cb499489bbbf', 'Kuglaš',
   '7d92793f-22f1-4850-9e70-3227f53dd472', 'kuglasbg'),
  -- Same account (nacionalna_klasa_beograd). Guest List's row (Ušće 11) is kept: its handle is one the
  -- Instagram posts scrape reads. Instagram's row was placed at "Novi Beograd"; its contact has the
  -- phone and replaces the kept row's contact, with the same handle.
  ('726b1907-6491-4260-896c-3d46c76fc45d', 'Nacionalna Klasa',
   'e09f7b53-c2da-438a-915f-62452654be71', 'NACIONALNA KLASA'),
  -- Same account (rock.beer_pub), same point.
  ('bcbb3f9c-2e81-439f-8718-0b737f6badf2', 'Rock & Beer',
   'adb5fcd8-75fa-40d4-b30e-a199d2902fc2', 'rock.beer_pub'),
  -- Same account (shako.bg); the copy was placed in Nigeria.
  ('3fe88778-c595-4d92-862b-8fe9928216d0', 'Shakó Lounge Bar | Belgrade',
   '61d77915-3a97-4db9-bcb3-b4ec5ee72743', 'shako.bg'),
  -- Tradicija, Tadeuša Košćuška 63: the Instagram row with the phone is kept and takes Guest List's
  -- name "Tradicija"; the second Instagram row has the same account.
  ('60ac0414-0597-4719-8f19-3e75a073e4b3', 'Tradicija Nacionalni Restoran',
   '5fa597c5-1d5d-4762-a68b-c17460b9fa65', 'Tradicija Restaurant & Events'),
  ('60ac0414-0597-4719-8f19-3e75a073e4b3', 'Tradicija Nacionalni Restoran',
   'db6b7d72-0c25-4ba8-a354-8b9b6b9028b5', 'Tradicija'),
  -- Same account (zendwich_bar). The kept row has the name, address and bio, and takes the copy's
  -- OpenStreetMap point (chosen in 20261024_instagram_venue_coordinates.sql) and its contact with the
  -- phone.
  ('0d0b6c09-3f64-40a8-b236-944c123da317', 'Zendwich',
   '6604fcb6-b4f6-48b7-9026-6d1a6e48be76', 'zendwich_bar'),
  -- 20/44: the kept row has the events (EventZeka finds it by its handle 20_44.nightclub) but was
  -- placed in Ecuador; it takes klub20_44's OpenStreetMap point.
  ('49a57a2d-e4d7-4604-ad7e-10ca1b81b73c', '20_44.nightclub',
   'b5fd5b07-2b86-488e-859d-13674c763ffe', 'klub20_44'),
  -- Lasta, Beton hala: Guest List's two rows. "Lasta Club" has this week's event and takes the
  -- copy's picture. GoOut's "Lasta - Gradski klub" stays (see above).
  ('15ad31c3-6e45-4a1f-a153-58c612a9bad5', 'Lasta Club',
   '5f89f39d-0a5b-4bec-82e0-45f30e72ac40', 'Lasta Splav'),
  -- Money, Beton hala: the old Guest List row keeps its name and takes the contact (the_money_belgrade,
  -- with the phone) of Instagram's row at the same address. moneyclubbelgrade was at 0,0.
  ('1f93de96-fb9c-46ee-9c4a-5364495b2eb2', 'Money',
   'dfccc248-0732-4879-8e55-ff8d124f685b', 'Money Belgrade RnB Night Club'),
  ('1f93de96-fb9c-46ee-9c4a-5364495b2eb2', 'Money',
   '2919f79c-29d0-453c-a090-ce8c500a52c3', 'moneyclubbelgrade'),
  -- Sloboda, Zemunski kej bb, same point: the old Guest List row keeps its name and takes EventZeka's
  -- contact (slobodadiscoclub), which EventZeka finds it by.
  ('eddee745-d250-4cc5-91b7-44a0385f5b65', 'Sloboda',
   'a5278a16-b8eb-4072-8db8-923f3bda61ed', 'Sloboda Disco Club'),
  -- Hype, Karađorđeva 46: GoOut's row has the events; Guest List finds it by the same name.
  ('e007c5e3-c1bd-4863-967c-c945fe69840c', 'Hype',
   '55067f56-2a46-4750-91b7-598300538b48', 'HYPE'),
  -- Gradska kafana, 60 m apart: GoOut's row has the events; Guest List finds it by the same name.
  ('c9dcfe7f-c7ae-4907-b383-50d0d1251413', 'Gradska kafana',
   '1e381992-8aa0-4e2b-a0cc-55309bb4a187', 'Gradska Kafana'),
  -- The Bank, Crnogorska 12: GoOut's row (with the handle and phone) takes Guest List's name and
  -- events; GoOut still finds "The Bank klub" in it.
  ('2c7a7ae5-eac0-4f1c-a99e-86bc6c8c5e6b', 'The Bank klub',
   'd6c88c3d-c0bd-4daa-a7ba-5f41a7f05934', 'The Bank'),
  -- BAM, Jevrejska 24: GoOut's row keeps its name and event and takes EventZeka's contact
  -- (jazzclubbam) in place of bamklub011; both are BAM's own accounts.
  ('14f2151c-efcf-4ec2-b615-1bb5cf0ab399', 'BAM Belgrade',
   '5de61595-c3e6-4f1e-98c5-75733de9bd54', 'Jazz Club BAM Belgrade'),
  -- Splav Leto: Instagram's row (handle, phone) was at 0,0; it takes Guest List's name, point and
  -- address.
  ('4dccea45-0402-4c6f-8133-c19465d7aec7', 'Splav Leto',
   '14faa4a8-1e98-491b-be5a-5be5bafb6839', 'Leto'),
  -- Boutique Trojka ("trojka" is "three"), Bulevar Milutina Milankovića 1ž, 290 m from Guest List's
  -- "Boutique 3" at "1z"; the same New Belgrade restaurant in both descriptions.
  ('1f88486d-6318-45a4-9666-7616636f6740', 'Boutique Trojka',
   'c34f0200-01ea-43d0-9a2b-9f2e53f608c0', 'Boutique 3');

DO $$
DECLARE
  n bigint;
  expected bigint;
  moved bigint;
  problems text;
  tbl text;
  counts_before jsonb := '{}';
  counts_after jsonb := '{}';
  -- Contacts of the deleted rows, and the kept rows' contacts this file replaces.
  old_contacts uuid[];
BEGIN
  -- Hold the rows, so a scrape can't add an event to a copy while this runs.
  PERFORM 1 FROM public.venues v
   WHERE v.id IN (SELECT keep_id FROM venue_merge UNION SELECT drop_id FROM venue_merge)
     FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM public.venues v JOIN venue_merge m ON m.drop_id = v.id) THEN
    RAISE EXCEPTION 'nothing to do: none of the 24 copies exists any more';
  END IF;

  -- Every row as it was on 29 November.
  SELECT string_agg(problem, '; ') INTO problems FROM (
    SELECT DISTINCT format('kept row %s is not "%s"', m.keep_id, m.keep_name) AS problem
      FROM venue_merge m LEFT JOIN public.venues v ON v.id = m.keep_id
     WHERE v.name IS DISTINCT FROM m.keep_name
    UNION ALL
    SELECT format('copy %s is not "%s"', m.drop_id, m.drop_name)
      FROM venue_merge m LEFT JOIN public.venues v ON v.id = m.drop_id
     WHERE v.name IS DISTINCT FROM m.drop_name
  ) p;
  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'changed since 29 November, nothing done: %', problems;
  END IF;

  -- An event can't move to a row that has one with the same title and start
  -- (events_title_venue_start_unique).
  SELECT string_agg(format('"%s" at %s', d.title, d.start_date_time), '; ') INTO problems
    FROM public.events d
    JOIN venue_merge m ON m.drop_id = d.venue_id
   WHERE EXISTS (SELECT 1 FROM public.events o
                  WHERE o.id <> d.id AND o.title = d.title
                    AND o.start_date_time = d.start_date_time
                    AND (o.venue_id = m.keep_id
                         OR o.venue_id IN (SELECT drop_id FROM venue_merge
                                            WHERE keep_id = m.keep_id)));
  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'the same event is at two rows of one place, nothing done: %', problems;
  END IF;

  SELECT array_agg(v.contact_id) INTO old_contacts
    FROM public.venues v
   WHERE v.contact_id IS NOT NULL
     AND (v.id IN (SELECT drop_id FROM venue_merge)
          OR v.id IN ('726b1907-6491-4260-896c-3d46c76fc45d', '0d0b6c09-3f64-40a8-b236-944c123da317',
                      '14f2151c-efcf-4ec2-b615-1bb5cf0ab399'));

  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO n;
    counts_before := counts_before || jsonb_build_object(tbl, n);
  END LOOP;

  -- 1. The events move to the kept row.
  UPDATE public.events e
     SET venue_id = m.keep_id, updated_at = now()
    FROM venue_merge m
   WHERE e.venue_id = m.drop_id;
  GET DIAGNOSTICS moved = ROW_COUNT;

  -- 2. What the kept rows take from their copies. Each UPDATE matches the value read on 29 November.

  -- Angry Monk: the address (its own name was stored as the address).
  UPDATE public.venues SET address = 'Uzun Mirkova 11', updated_at = now()
   WHERE id = 'fad07057-9ccd-43d2-be44-f2b2d1e8d890' AND address = 'Angry Monk';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Angry Monk: the address has changed, nothing done'; END IF;

  -- Zendwich: zendwich_bar's point and contact (with the phone).
  UPDATE public.venues
     SET latitude = 44.8179445, longitude = 20.4652163,
         contact_id = 'dccc504e-45a5-4c57-bb0d-ad8f95e55aa9', updated_at = now()
   WHERE id = '0d0b6c09-3f64-40a8-b236-944c123da317'
     AND latitude = 44.8180145 AND longitude = 20.4655284
     AND contact_id = '82bc19b1-c82f-4e8a-8b29-ab38caa37391';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Zendwich: the point or contact has changed, nothing done'; END IF;

  -- 20_44.nightclub: klub20_44's point instead of one in Ecuador.
  UPDATE public.venues SET latitude = 44.8140798, longitude = 20.4512438, updated_at = now()
   WHERE id = '49a57a2d-e4d7-4604-ad7e-10ca1b81b73c'
     AND latitude = -2.2104375 AND longitude = -79.8068642;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '20_44.nightclub: the point has changed, nothing done'; END IF;

  -- Nacionalna Klasa: the contact with the phone, for the same handle.
  UPDATE public.venues SET contact_id = '0835f24f-b9f4-4498-a0d6-d07340aaf477', updated_at = now()
   WHERE id = '726b1907-6491-4260-896c-3d46c76fc45d'
     AND contact_id = 'eccd3dcc-3544-49f1-b8eb-5f3e74f2e488';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Nacionalna Klasa: the contact has changed, nothing done'; END IF;

  -- Money: the_money_belgrade, with the phone.
  UPDATE public.venues SET contact_id = '71c2d0e7-01ca-4438-a432-00c50d33e874', updated_at = now()
   WHERE id = '1f93de96-fb9c-46ee-9c4a-5364495b2eb2' AND contact_id IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Money: it has a contact now, nothing done'; END IF;

  -- Sloboda: slobodadiscoclub.
  UPDATE public.venues SET contact_id = 'ea55153e-7141-4d9a-88ee-afa14dd40472', updated_at = now()
   WHERE id = 'eddee745-d250-4cc5-91b7-44a0385f5b65' AND contact_id IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Sloboda: it has a contact now, nothing done'; END IF;

  -- BAM Belgrade: jazzclubbam instead of bamklub011.
  UPDATE public.venues SET contact_id = '861cc9df-1506-41f0-bfec-3330ee17100c', updated_at = now()
   WHERE id = '14f2151c-efcf-4ec2-b615-1bb5cf0ab399'
     AND contact_id = '8e45e712-0044-4b34-a1c9-786e7413c4b8';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'BAM Belgrade: the contact has changed, nothing done'; END IF;

  -- Splav Leto: Guest List's point and address instead of 0,0 and its own name.
  UPDATE public.venues
     SET latitude = 44.8273218, longitude = 20.4460167,
         address = 'Bulevar Vojvode Bojovića, Nebojšina Kula', updated_at = now()
   WHERE id = '4dccea45-0402-4c6f-8133-c19465d7aec7'
     AND latitude = 0 AND longitude = 0 AND address = 'Splav Leto';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Splav Leto: the point or address has changed, nothing done'; END IF;

  -- Lasta Club: Lasta Splav's picture.
  UPDATE public.venues
     SET picture_url = 'https://img.tulum-app.com/venue-images/scraped/5f89f39d-0a5b-4bec-82e0-45f30e72ac40/picture.webp',
         updated_at = now()
   WHERE id = '15ad31c3-6e45-4a1f-a153-58c612a9bad5' AND picture_url IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Lasta Club: it has a picture now, nothing done'; END IF;

  -- 3. The copies go, each only once no event points at it.
  DELETE FROM public.venues v
   USING venue_merge m
   WHERE v.id = m.drop_id AND v.name = m.drop_name
     AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.venue_id = v.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 24 THEN RAISE EXCEPTION 'deleted % copies, expected 24; nothing done', n; END IF;

  -- 4. The names the copies had, now free (venues_name_unique).
  UPDATE public.venues v
     SET name = r.new_name, updated_at = now()
    FROM (VALUES
      ('8684b4e7-9ef5-4b87-8e2b-51ce0dd7c04d'::uuid, 'Freestyler Nightclub', 'Freestyler Winterstage'),
      ('60ac0414-0597-4719-8f19-3e75a073e4b3'::uuid, 'Tradicija Nacionalni Restoran', 'Tradicija'),
      ('2c7a7ae5-eac0-4f1c-a99e-86bc6c8c5e6b'::uuid, 'The Bank klub', 'The Bank'),
      ('4dccea45-0402-4c6f-8133-c19465d7aec7'::uuid, 'Splav Leto', 'Leto')
    ) AS r(id, old_name, new_name)
   WHERE v.id = r.id AND v.name = r.old_name;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 4 THEN RAISE EXCEPTION 'renamed % rows, expected 4; nothing done', n; END IF;

  -- 5. Contacts no venue uses any more.
  DELETE FROM public.venue_contacts c
   WHERE c.id = ANY (old_contacts)
     AND NOT EXISTS (SELECT 1 FROM public.venues v WHERE v.contact_id = c.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 14 THEN RAISE EXCEPTION 'deleted % contacts, expected 14; nothing done', n; END IF;

  -- Only venues and venue_contacts changed size, by exactly that much.
  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO n;
    counts_after := counts_after || jsonb_build_object(tbl, n);
    expected := coalesce((counts_before ->> tbl)::bigint, 0)
                - CASE tbl WHEN 'venues' THEN 24 WHEN 'venue_contacts' THEN 14 ELSE 0 END;
    IF n <> expected THEN
      RAISE EXCEPTION 'table % has % rows, expected %; nothing done', tbl, n, expected;
    END IF;
  END LOOP;

  RAISE NOTICE 'moved % events', moved;
  RAISE NOTICE 'deleted 24 venues';
  RAISE NOTICE 'deleted 14 venue contacts';
  RAISE NOTICE 'row counts after: %', counts_after;
END $$;

-- The kept rows: 22, with their events and Instagram handle. If the block above raised an error,
-- this fails too and nothing is changed.
SELECT v.name, v.scraper, c.instagram_handle, c.phone_number, v.latitude, v.longitude, v.address,
       (SELECT count(*) FROM public.events e WHERE e.venue_id = v.id) AS events
  FROM public.venues v
  LEFT JOIN public.venue_contacts c ON c.id = v.contact_id
 WHERE v.id IN (SELECT keep_id FROM venue_merge)
 ORDER BY v.name;

COMMIT;

-- ── 3. Check ────────────────────────────────────────────────────────────────────────────────────
-- Imported venues sharing an Instagram account: expect only freestylerbelgrade_official (the splav
-- and the winter stage).
-- SELECT c.instagram_handle, array_agg(v.name ORDER BY v.name)
--   FROM public.venues v JOIN public.venue_contacts c ON c.id = v.contact_id
--  WHERE v.scraper IS NOT NULL
--  GROUP BY 1 HAVING count(*) > 1;

-- ── 4. Undo, if needed ──────────────────────────────────────────────────────────────────────────
-- Puts back what step 1 saved: the deleted contacts and venues, the kept rows' old values, and each
-- moved event's venue. Put the JSON step 1 printed in place of the placeholder; as written it fails.
--
-- BEGIN;
-- CREATE TEMP TABLE venue_merge_backup ON COMMIT DROP AS
-- SELECT '<paste the backup JSON here>'::json AS b;
-- INSERT INTO public.venue_contacts
-- SELECT * FROM json_populate_recordset(null::public.venue_contacts,
--                                       (SELECT b -> 'venue_contacts' FROM venue_merge_backup)) s
--  WHERE NOT EXISTS (SELECT 1 FROM public.venue_contacts c WHERE c.id = s.id);
-- UPDATE public.venues v
--    SET name = s.name, address = s.address, latitude = s.latitude, longitude = s.longitude,
--        contact_id = s.contact_id, picture_url = s.picture_url, updated_at = s.updated_at
--   FROM json_populate_recordset(null::public.venues,
--                                (SELECT b -> 'venues' FROM venue_merge_backup)) s
--  WHERE v.id = s.id;
-- INSERT INTO public.venues
-- SELECT * FROM json_populate_recordset(null::public.venues,
--                                       (SELECT b -> 'venues' FROM venue_merge_backup)) s
--  WHERE NOT EXISTS (SELECT 1 FROM public.venues v WHERE v.id = s.id);
-- UPDATE public.events e
--    SET venue_id = s.venue_id, updated_at = s.updated_at
--   FROM json_to_recordset((SELECT b -> 'events' FROM venue_merge_backup))
--        AS s(id uuid, venue_id uuid, updated_at timestamptz)
--  WHERE e.id = s.id;
-- COMMIT;
