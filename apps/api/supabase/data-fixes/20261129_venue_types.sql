-- One-off data fix, applied by hand (not a migration): give imported venues their real venue type.
-- Project: tulum-demo (zebnwuzwezfzinvletji). Written 2026-11-29 from read-only lookups; nothing has run it.
--
-- Why: the map filter, the Instagram posts and Stories and the guests' preferred venue types all go by
-- venues.venue_type, and many imported venues had the wrong one. On 29 November, 267 of the 643 imported
-- venues were bars and 3 were taverns:
--   - The Instagram scraper's 140 venues were all "bar", including Barutana, 20/44, Freestyler and
--     Kafana Gaučosi: its rows never carried a type, and an old column default filled in "bar".
--   - GoOut's venues from March to July were all "bar" or "restaurant", although GoOut lists many of them
--     under Klubovi, Splavovi or Kafane. A scrape never retypes a venue it already has.
--   - EventZeka calls most venues just "venue", so 259 were "event_venue", among them bars, splavs,
--     restaurants and cafés. It also called a tennis, a rowing and two billiard clubs nightclubs, because
--     of the word "klub". (The scraper now reads these from the name: eventzeka-scraper.service.ts.)
--
-- How each type was chosen, in this order: the venue's name ("Kafana …", "Splav …", "Restoran …"), the
-- business category on its Instagram account (from the venue picture job's Apify runs of 24-25 November),
-- GoOut's category for it today, its events, and for a few well-known places what they are. Each row's
-- comment says which. Venues where none of these was clear keep their type. The 20 venues made in the
-- dashboard (scraper null) are test venues and are left alone.
--
-- Afterwards (643 imported venues): bar 228, cafe 31, club 74, event_venue 191, restaurant 103, tavern 16
-- (before: bar 267, cafe 13, club 33, event_venue 259, restaurant 68, tavern 3).
--
-- The UPDATE matches the type each row has now, so a venue edited since 29 November is left alone.
-- Expected: UPDATE 173. Running the file twice changes nothing more.

BEGIN;

UPDATE public.venues AS v
SET venue_type = fix.new_type::public.venue_type_enum,
    updated_at = now()
FROM (VALUES
  -- ── Instagram scraper ──
  ('49a57a2d-e4d7-4604-ad7e-10ca1b81b73c', 'bar', 'club'),  -- 20_44.nightclub: name; Instagram category Dance & Night Club
  ('7b7d1a85-166e-4fc5-a47a-0a60609b0925', 'bar', 'club'),  -- Barutana Beograd: Barutana, the club at Kalemegdan
  ('330985c8-98ff-40a6-b90f-0247f0fccc52', 'bar', 'club'),  -- Beton Club & Event Center: name
  ('0dd5022e-d327-43df-98a4-5da067572dbe', 'bar', 'club'),  -- Brankow Club: name
  ('ebee6b14-edb5-4442-89b4-e2623ce0ef28', 'bar', 'club'),  -- Freestyler Belgrade Nightclub: name
  ('8684b4e7-9ef5-4b87-8e2b-51ce0dd7c04d', 'bar', 'club'),  -- Freestyler Nightclub: name
  ('ed86ac26-cc56-4026-b59a-9f7bdf6e407f', 'bar', 'club'),  -- Klub UNDER: name
  ('b5fd5b07-2b86-488e-859d-13674c763ffe', 'bar', 'club'),  -- klub20_44: name (20/44)
  ('dfccc248-0732-4879-8e55-ff8d124f685b', 'bar', 'club'),  -- Money Belgrade RnB Night Club: name; Instagram category Dance & Night Club
  ('2919f79c-29d0-453c-a090-ce8c500a52c3', 'bar', 'club'),  -- moneyclubbelgrade: Money club
  ('213f82a9-0638-4cfc-be5b-a021b3efc1d2', 'bar', 'club'),  -- Pakao Klub: name
  ('381ce6de-234e-4934-8f79-db5823451e27', 'bar', 'club'),  -- Para klub Beograd: name
  ('4dccea45-0402-4c6f-8133-c19465d7aec7', 'bar', 'club'),  -- Splav Leto: splav
  ('3b3d2a0d-1c8b-4996-a94f-1d62b85152a0', 'bar', 'club'),  -- Tilt club 🇷🇸: name
  ('e3dae596-eb7d-4a12-b6a7-c07a8e37f645', 'bar', 'club'),  -- Vinyl Nightclub Belgrade: name
  ('897659de-4267-47e3-b4c8-22fcd9d221d6', 'bar', 'tavern'),  -- Kafana Druga Kuca Gaucosi: name
  ('866ddb0e-f3da-4eaa-a078-fc5719a6bc26', 'bar', 'restaurant'),  -- Fresca | italian restaurant & wine cellar: name
  ('c7cb709e-db79-4d76-b8da-dc659dec7d06', 'bar', 'restaurant'),  -- In Smoke We Trust BBQ: name (BBQ)
  ('c6056f5e-89db-4c84-a832-dc5cdfd268eb', 'bar', 'restaurant'),  -- Moon Sushi Fusion Restaurant: name
  ('e09f7b53-c2da-438a-915f-62452654be71', 'bar', 'restaurant'),  -- NACIONALNA KLASA: same place as Guest List's restaurant Nacionalna Klasa
  ('d932cf2e-6390-46a6-aa82-bf1251d11339', 'bar', 'restaurant'),  -- Onyx Restaurant & Bar: name
  ('7923cf4e-bb63-470b-8525-d09bb2a82578', 'bar', 'restaurant'),  -- Restaurant@TheCorner: name
  ('e3e9dbb4-8a64-4c01-b08c-07348dbfa880', 'bar', 'restaurant'),  -- Restoran ,,Reka'' Zemun: name; Instagram category Restaurant
  ('1490c5af-8546-4f98-ae1d-dbed1773090b', 'bar', 'restaurant'),  -- Restoran Opera: name; Instagram category Restaurant
  ('fb3b9714-4079-49bd-80bf-a7b189532fd5', 'bar', 'restaurant'),  -- Restoran Time Out: name
  ('60ac0414-0597-4719-8f19-3e75a073e4b3', 'bar', 'restaurant'),  -- Tradicija Nacionalni Restoran: name; Instagram category Restaurant
  ('5fa597c5-1d5d-4762-a68b-c17460b9fa65', 'bar', 'restaurant'),  -- Tradicija Restaurant & Events: name; Instagram category Restaurant
  ('bd16c8b0-e77a-4ead-82f1-1c2b71e83067', 'bar', 'restaurant'),  -- 𝑳𝒆𝑭𝒆𝒓: Instagram category Restaurant
  ('a8516a06-7543-41c1-bec4-525652b4e7d9', 'bar', 'cafe'),  -- Chernyi Cooperative Coffee Roasters Belgrade: name (coffee roasters)
  ('f3fd045e-5e33-43ab-8bd8-a58b055c451d', 'bar', 'cafe'),  -- Kafe BRE: name
  ('7aa5d43e-26c7-4fdc-8e78-be6a82a6ef5a', 'bar', 'cafe'),  -- Кафетерија®: name (kafeterija)
  ('cfd18c01-98db-4c42-b881-4626552bb021', 'bar', 'event_venue'),  -- Art space in Belgrade, Serbia: Kvaka 22 art space
  ('caefe696-7b15-4d6a-8cc5-5abd6328d078', 'bar', 'event_venue'),  -- Baza Kulturnih Zbivanja: name (cultural space)
  ('ddad628c-4b97-4b4d-afd7-81d08b21378a', 'bar', 'event_venue'),  -- Dorcol Platz: Dorćol Platz cultural centre
  ('fce4bf34-663c-4634-8681-091a810f8218', 'bar', 'event_venue'),  -- Društveni centar Loža: name (social centre)
  ('107d32f6-a9b0-4e94-8a5c-c56deb9d81f7', 'bar', 'event_venue'),  -- Hollywoodland Aqua Park ☀️: name (aqua park)
  ('16422dbb-b5cb-40dc-83ed-8927ed20be72', 'bar', 'event_venue'),  -- Kulturni centar GRAD: name (cultural centre)
  ('58eb3b88-a053-443b-abfe-4306b6d00aea', 'bar', 'event_venue'),  -- KUĆA UMETNICA: name (artists' house)
  ('83d21f5f-8c9f-4cc0-a5c1-df436bba0cbe', 'bar', 'event_venue'),  -- Mts Dvorana: name (concert hall)
  ('7509c888-b7ac-4274-8d09-9f8e43bd4d4c', 'bar', 'event_venue'),  -- UK Parobrod: name (cultural institution)
  -- ── GoOut ──
  ('761251de-de4b-47da-a6cf-752365dc2ad2', 'bar', 'club'),  -- Baraka klub: name
  ('7d514c9d-2759-46b5-a8d6-9f9179dd821c', 'bar', 'club'),  -- Ben Akiba: GoOut category Klubovi
  ('43d3928b-524e-427a-b010-03cf870ce0f3', 'bar', 'club'),  -- Bitef Art Cafe: club and concert venue at Bitef theatre; its parties
  ('0621c68e-8d5e-4dcf-a98c-733d0c2bb06f', 'bar', 'club'),  -- Club Kult: name
  ('4cf9369e-d0d6-428b-875e-f3155700aa0c', 'bar', 'club'),  -- Drugstore Belgrade: Drugstore club (@clubdrugstore)
  ('33e6a75e-1786-446c-82af-d789b69d4904', 'bar', 'club'),  -- Freestyler: Freestyler, the splav club
  ('88a7ed62-9110-419d-8d22-05101d061dc5', 'bar', 'club'),  -- Hangar: Hangar club at Luka Beograd
  ('e007c5e3-c1bd-4863-967c-c945fe69840c', 'bar', 'club'),  -- Hype: same place as HYPE Night Club
  ('525d8aee-4ce0-4fe1-aac2-399590d5b459', 'bar', 'club'),  -- Karmakoma Club: name; GoOut category Klubovi; Instagram category Dance & Night Club
  ('c34977a1-6c8f-4c10-85b6-4ed3540fdbb3', 'bar', 'club'),  -- Klub Fest: name; GoOut category Klubovi
  ('bbc7adaa-7812-4644-ae96-567bde290489', 'bar', 'club'),  -- Kućica: GoOut category Klubovi (Kućica na vodi)
  ('50053ecd-361a-4de5-8ba0-a31699985d26', 'bar', 'club'),  -- Lafayette Cuisine Cabaret Club: name
  ('b57ee0e3-47f7-4b39-999e-696a1e5af6a8', 'bar', 'club'),  -- Lasta - Gradski klub: name; GoOut category Splavovi
  ('470801f7-0d89-4ffe-839b-739ff46e264e', 'bar', 'club'),  -- Ruke: GoOut category Klubovi
  ('2c7a7ae5-eac0-4f1c-a99e-86bc6c8c5e6b', 'bar', 'club'),  -- The Bank klub: name; Instagram category Dance & Night Club
  ('2b065518-05cf-4369-8116-e5da54f05a98', 'bar', 'club'),  -- Zappa Barka: GoOut category Klubovi
  ('74d6f9b3-d0fb-448c-a3cc-6b01311815f8', 'bar', 'club'),  -- Zappa Baza: GoOut category Klubovi
  ('bc4a374d-945e-4192-9081-8cfc9ae30280', 'restaurant', 'club'),  -- Kran: its posts call it "Belgrade's finest club"
  ('c9dcfe7f-c7ae-4907-b383-50d0d1251413', 'bar', 'tavern'),  -- Gradska kafana: name
  ('446358e0-e0a3-4bfa-bb12-afcf3dcdda9f', 'bar', 'tavern'),  -- Kafana Brodarac: name
  ('88c345ff-065c-4339-a148-3652425773df', 'bar', 'tavern'),  -- Kafana Jazbina: name
  ('02e58545-3f73-4755-8c0a-9de283ac1458', 'bar', 'tavern'),  -- Kafana Pavle Korčagin: name
  ('6aa3d544-1743-462d-a7fc-2cc16b09df29', 'bar', 'tavern'),  -- Konoba Akustik: name (konoba)
  ('42d92826-8c86-45af-bdb4-16aed76d533a', 'bar', 'tavern'),  -- Limun žut: Instagram @limun_zut_kafana
  ('b8803d44-63ef-4d0b-8946-3cd077f1557a', 'bar', 'tavern'),  -- Ružo Rumena: GoOut category Kafane
  ('6628ea4c-7688-42e7-9bde-c904f2048f39', 'restaurant', 'tavern'),  -- Dva Jelena: Skadarlija kafana, tamburaši nights
  ('133d69d2-6d7d-447f-b7b0-ff4e0f4876d6', 'restaurant', 'tavern'),  -- Tri Šešira: Skadarlija kafana
  ('bd1f413d-d6e5-4c0d-a44b-2fd510957f64', 'restaurant', 'tavern'),  -- Zlatni bokal: Skadarlija kafana
  ('6c5b9103-f031-49ac-a120-f4eebd0e8a0f', 'restaurant', 'bar'),  -- Kaldrma Bar: name
  ('87abaeba-79a5-4f3a-a772-4049c360c845', 'bar', 'restaurant'),  -- Bistro La Vue: name (bistro)
  ('f5a20adc-c940-4bf4-a084-f2ae7db723c1', 'bar', 'event_venue'),  -- Kulturni centar "Čukarica": name (cultural centre)
  -- ── Guest List ──
  ('5f89f39d-0a5b-4bec-82e0-45f30e72ac40', 'bar', 'club'),  -- Lasta Splav: splav
  ('14faa4a8-1e98-491b-be5a-5be5bafb6839', 'bar', 'club'),  -- Leto: Splav Leto
  ('1e381992-8aa0-4e2b-a0cc-55309bb4a187', 'club', 'tavern'),  -- Gradska Kafana: name
  ('db6b7d72-0c25-4ba8-a354-8b9b6b9028b5', 'club', 'restaurant'),  -- Tradicija: Tradicija nacionalni restoran
  -- ── Guest List, under its old scraper name (guestListSerbia) ──
  ('1f93de96-fb9c-46ee-9c4a-5364495b2eb2', 'bar', 'club'),  -- Money: Money RnB night club
  ('eddee745-d250-4cc5-91b7-44a0385f5b65', 'bar', 'club'),  -- Sloboda: Sloboda Disco Club
  -- ── EventZeka ──
  ('4ef4d3e6-95d3-404e-90d2-01be452da221', 'event_venue', 'club'),  -- BARAKA BAŠTA: Baraka klub's garden
  ('4d401c87-5f3c-4cf1-ba15-6de535358e15', 'event_venue', 'club'),  -- budućnost: Instagram @buducnost.club
  ('4a5a49c9-9ae0-4b36-bda3-3d7904bceca7', 'event_venue', 'club'),  -- Dobrila Splav: splav
  ('89f9fc36-1a70-4c96-8436-35dd0a81648a', 'event_venue', 'club'),  -- LadiDadi Belgrade: Instagram category Dance & Night Club
  ('50ed96de-9727-4ccb-9b36-72da351cd64e', 'event_venue', 'club'),  -- Minival: Instagram category Dance & Night Club
  ('b3eb36dc-d5c3-457c-9bdf-d8b5bdef0909', 'event_venue', 'club'),  -- Mr. Stefan Braun: Instagram category Dance & Night Club
  ('a558f34b-4bfd-49f0-ae52-f87f8637f098', 'event_venue', 'club'),  -- Nevera Belgrade: Instagram category Dance & Night Club
  ('23c595ab-f735-4438-a58b-999151900cf3', 'event_venue', 'club'),  -- Ona Moja: Instagram category Dance & Night Club
  ('8ef2c78f-5be0-4e98-a290-690f2e78aa2b', 'event_venue', 'club'),  -- Pop Quart: Instagram category Dance & Night Club
  ('4a00ee18-27fa-459a-aac6-86022d418ef4', 'event_venue', 'club'),  -- Splav Cristal: splav; Instagram category Dance & Night Club
  ('b11def63-6c26-41b9-bb44-29f89eeddc4e', 'event_venue', 'club'),  -- Splav Jaram: splav
  ('c7d0a886-2c63-4c35-b099-cca75dedf5e6', 'event_venue', 'club'),  -- Splav TAG: splav
  ('a50e68aa-1940-4e73-9591-35b3671de370', 'event_venue', 'club'),  -- Strogi Centar: Instagram category Dance & Night Club
  ('addb9786-1541-4639-a512-e9daa535b506', 'event_venue', 'club'),  -- Summer Stage: Bitef Art Cafe's summer stage
  ('950ccea5-4a55-466c-bc04-f6ac6fe8c8b0', 'event_venue', 'club'),  -- ČISTILIŠTE: Instagram category Dance & Night Club
  ('822ffb18-d1e3-473d-9ecb-670376426b34', 'event_venue', 'tavern'),  -- Konoba Akustik Premium: name (konoba)
  ('f1e9537d-035c-48ee-b772-0b138f626eeb', 'club', 'bar'),  -- Bilijar Klub Devetka: billiard club
  ('c8c2db43-a735-4aae-9a7b-d8a17a4a1562', 'club', 'bar'),  -- Bilijar klub Mezz: billiard club
  ('28c00e83-bd1d-43f1-955a-53e492ba7b26', 'club', 'bar'),  -- Dim: Instagram category Bar
  ('d1320efd-526e-4f96-8452-17d9b438dfca', 'club', 'bar'),  -- Nassau Bar: name
  ('15cb77aa-f3b8-4170-940d-b07a5acf96ce', 'club', 'bar'),  -- ZAPPA BAR: name
  ('603186c7-baa6-44a1-856c-f135f6769cd2', 'event_venue', 'bar'),  -- 51 Beatrice: Instagram category Bar
  ('b3dac51e-8281-49c6-9f54-1e7f7ad644c9', 'event_venue', 'bar'),  -- AGAPE POOL & LOUNGE: lounge
  ('699e4d9f-6ab0-4a83-bd7d-96cbd728e6b3', 'event_venue', 'bar'),  -- APRIL: Instagram category Bar
  ('134a8430-3874-426c-8ebe-3b628ab56626', 'event_venue', 'bar'),  -- Axiom: Instagram category Bar
  ('f70111a4-4e89-40af-82a2-5fa5f4100051', 'event_venue', 'bar'),  -- Backdoor 5: Instagram category Speakeasy
  ('8595b8b6-3db0-46ca-b5af-97110d029e33', 'event_venue', 'bar'),  -- Bar44: Instagram category Cocktail Bar
  ('e0394928-68e8-4099-bdc3-bccc088cc838', 'event_venue', 'bar'),  -- Belvi: Instagram category Pub
  ('b4ad07e8-d0d6-41fe-bf19-bd06e7fbdd8c', 'event_venue', 'bar'),  -- Bife Jato: Instagram category Bar
  ('99acda2e-d856-43ff-840f-fe1e4617ea77', 'event_venue', 'bar'),  -- Bife Ventil: bife
  ('42b737f2-b665-4004-86aa-86be332b8836', 'event_venue', 'bar'),  -- Bikini by Hyde Hill: Instagram category Lounge
  ('32e853c7-46c5-45c3-9903-c64c711c46ef', 'event_venue', 'bar'),  -- champions_beograd: billiard club (@bilijar_klub_champions)
  ('33e9dcdc-13b2-4eed-962a-84f3d20718a0', 'event_venue', 'bar'),  -- DBLQ: Instagram category Bar
  ('7adb4b6b-a8d7-4d7f-9d1a-fbda2f3e795a', 'event_venue', 'bar'),  -- DiveBar: Instagram category Bar
  ('a774b9cc-7b5b-4b20-8d2c-992fa1df46e0', 'event_venue', 'bar'),  -- Djidja Minic: Instagram @monks.bar
  ('70144e80-f8d4-46f9-8413-5cdb89468741', 'event_venue', 'bar'),  -- Ginger: Instagram @gingerbarbelgrade
  ('2c82463a-8570-4b25-b762-9ee00922588d', 'event_venue', 'bar'),  -- La Esquina De Cuba: Instagram category Bar
  ('619a25b7-2b63-470d-9cf1-fe7520a7c14e', 'event_venue', 'bar'),  -- Lako → now APEX LAB: Instagram @lako_lounge
  ('1c86a6f5-ae8a-47dc-bbe2-1ba65cd3f7a2', 'event_venue', 'bar'),  -- Mladost Ludost Radost: the three bars in Karađorđeva
  ('175e3e68-2b62-441f-b3b3-0dab2508d112', 'event_venue', 'bar'),  -- Mornar: Instagram category Gay Bar
  ('d10f0ff0-2ee6-46fa-9b36-81d05c143651', 'event_venue', 'bar'),  -- New Money: Instagram @newmoney.bar
  ('ff9e4b92-eba1-417e-896c-c17e4513635d', 'event_venue', 'bar'),  -- Pas koji puši: Instagram category Hookah Lounge
  ('264e94ce-c04d-45f9-9786-6f939233f12d', 'event_venue', 'bar'),  -- Pivokratija: beer bar
  ('748bbb89-fbc3-45bb-9d07-77e74cbfe43a', 'event_venue', 'bar'),  -- Shootiranje NS: Shootiranje bar
  ('3ad4b50f-e923-4b87-9d00-3c2c023f956e', 'event_venue', 'bar'),  -- SKYFALL ROOFTOP POOL & LOUNGE: lounge
  ('5a433636-3a9e-4e5c-bf97-1ecc90f2efb7', 'event_venue', 'bar'),  -- Slavoljub: Instagram category Bar
  ('9a93e1a8-ce64-4d90-a3fa-fafdb5babd72', 'event_venue', 'bar'),  -- ŠPIRO ŠEAT: Instagram category Bar
  ('743b603a-b045-40df-b4a1-8b0f87d46069', 'event_venue', 'bar'),  -- T6 Belgrade: Instagram category Cocktail Bar
  ('5c5d4868-e124-47a4-a90a-e9d0f08fa57a', 'event_venue', 'bar'),  -- šira cocktails & local spirits: cocktail bar
  ('73cc74dc-255b-46d2-9442-a44afbace234', 'event_venue', 'bar'),  -- Кактус кафе бар: café-bar
  ('f2f08311-026a-43b6-a08b-09e154deb75f', 'bar', 'restaurant'),  -- Chéri Restaurant & Bar: name; Instagram category Restaurant
  ('3435a079-0db4-4103-95c4-877f802cbed0', 'cafe', 'restaurant'),  -- Hard Rock Cafe Belgrade: Hard Rock Cafe is a restaurant
  ('03b95908-a0fe-468d-84e3-c79f2177f479', 'club', 'restaurant'),  -- Telma Bar&Restaurant: Instagram category Restaurant
  ('9467cef1-71f2-433c-a9ca-f868b4614a1f', 'event_venue', 'restaurant'),  -- Bigz 011: Instagram category Restaurant
  ('5d8075db-b399-4f63-84de-b37a27419c65', 'event_venue', 'restaurant'),  -- BOM | 🇰🇷 Korejska i 🇯🇵 Japanska kuhinja: name (Korean and Japanese kitchen)
  ('fbf23455-e922-4f0e-af31-0b2a376c0ab4', 'event_venue', 'restaurant'),  -- Botako: Instagram @pizzabotako
  ('1b88bf39-9309-4933-b6cb-df7e1b3aa236', 'event_venue', 'restaurant'),  -- Dolcino Dorćol: Instagram category Restaurant
  ('b2edc466-2ea4-44c0-a17b-6706a5f01703', 'event_venue', 'restaurant'),  -- Dragoljub New Balkan Cuisine: name
  ('747bdb74-fba9-4b10-902b-d495c70a34d9', 'event_venue', 'restaurant'),  -- Emma Pizza & Cocktails: name (pizza)
  ('2971c96a-149a-4f4c-a7f2-2f5858f13e35', 'event_venue', 'restaurant'),  -- FARO: Instagram category Restaurant
  ('1d14bdf8-dbea-4890-8d62-15b27cc8bee1', 'event_venue', 'restaurant'),  -- Figo: Instagram category Restaurant
  ('58ad4497-5167-4958-bcde-f90a6ad428b1', 'event_venue', 'restaurant'),  -- Gastroшor: Instagram category Food & beverage
  ('9be4fda7-1a3d-4bae-8e23-b6720da2865b', 'event_venue', 'restaurant'),  -- GEUM: Instagram category Restaurant
  ('1720802e-ac0b-4bfe-a7b6-03caaba81fe7', 'event_venue', 'restaurant'),  -- Heritage Rooftop: Instagram category Restaurant
  ('00a5563a-3415-4606-bb30-8e6a8d9d99b7', 'event_venue', 'restaurant'),  -- Homa Bistrot: Instagram category Restaurant
  ('35575c4d-a30f-4583-8854-d768f462055a', 'event_venue', 'restaurant'),  -- HOMA CENTRAL Bistrot: Instagram category Restaurant
  ('a71619e2-9448-47d3-97c2-e4dd599eb924', 'event_venue', 'restaurant'),  -- Istok Not Istok: Instagram category Restaurant
  ('b8199529-0973-4e44-9939-406c8df4a1d2', 'event_venue', 'restaurant'),  -- Izakaya_haru_bg: izakaya
  ('8ff07393-efb7-4f2c-86b9-71cf522a351b', 'event_venue', 'restaurant'),  -- Jedno Mesto: Instagram category Restaurant
  ('22beba9a-7619-4343-a00c-39188f8611cb', 'event_venue', 'restaurant'),  -- Koordinata Beograd: Instagram category Restaurant
  ('f0c62d61-51dd-43c1-9df4-4d38a7242b76', 'event_venue', 'restaurant'),  -- Lentrecote Belgrade: steak restaurant
  ('e26c20a3-8194-461c-9fca-6742f8610d79', 'event_venue', 'restaurant'),  -- More Gastrošor: food stalls
  ('6ba6bd7c-4cc1-4493-a66b-ce2565d1a8ae', 'event_venue', 'restaurant'),  -- PRETOP bread&schwein&champagne: Instagram category Food & beverage
  ('0e68ef9b-0378-4461-871b-2f047bded243', 'event_venue', 'restaurant'),  -- Terminal Gastrobar: Instagram category Restaurant
  ('4f5b5363-5965-4be4-aec2-23e94e5cae27', 'event_venue', 'restaurant'),  -- THYME | StreetFood & Breakfast: street food
  ('cad92525-a447-47ee-81fa-dce8dd81a5fc', 'event_venue', 'restaurant'),  -- Zen by SushiCo: sushi
  ('861cd909-806a-4721-9425-e7f6ab0daeda', 'bar', 'cafe'),  -- ESPRESSO BAR: espresso bar
  ('955e6948-0d66-400c-ba18-82a33abffa69', 'bar', 'cafe'),  -- Wake Up Juice Bar: juice bar
  ('8ca93c32-d6ac-469f-ae1a-470654163093', 'event_venue', 'cafe'),  -- Anticafe Beograd: anticafé
  ('72dc9640-de3d-41ed-a154-08d52ae31807', 'event_venue', 'cafe'),  -- Bonjour Motherf*ckrs: Instagram category Coffee shop
  ('02ce2ba0-d493-4fe0-87b2-a3cc5f5f02ea', 'event_venue', 'cafe'),  -- Buena Vista - Kuba u Beogradu: Instagram category Cafe
  ('9099e86c-d30a-422c-ac84-8bdb7b7660b2', 'event_venue', 'cafe'),  -- Chillton: Instagram category Cafe
  ('24c5b467-08fe-4414-ae0d-88922bb78476', 'event_venue', 'cafe'),  -- Chillton Bašta: Chillton's garden
  ('3051a190-1374-43a0-ae2b-79d8185c7ef1', 'event_venue', 'cafe'),  -- D59B | Beograd: Instagram category Coffee shop
  ('88934086-9b4d-4da0-adb3-5422e723c3f9', 'event_venue', 'cafe'),  -- DotCoffeeBelgrade: Instagram category Cafe
  ('447e9b24-48d0-41ac-8449-7284b79e0581', 'event_venue', 'cafe'),  -- Martovski Cafe2: Instagram category Cafe
  ('b35b2f85-d314-45f2-b74b-3c1005c5b952', 'event_venue', 'cafe'),  -- Pretop Pekara: bakery
  ('4d733d5d-8cdd-4906-89b3-871710f8b5a1', 'event_venue', 'cafe'),  -- Przionica: Instagram category Cafe
  ('a543b900-0826-43e5-a1c0-b94c00ee7b4a', 'event_venue', 'cafe'),  -- Przionica/Kafeterija Lokal: Instagram category Coffee shop
  ('ec6024d6-a69d-4177-998b-9c0eabd1113d', 'event_venue', 'cafe'),  -- Savska terasa Ada: Instagram category Cafe
  ('9ee67368-463d-45e4-aad0-6be9574acc55', 'event_venue', 'cafe'),  -- Форум: Instagram category Cafe
  ('b02ce69a-45a1-4c82-8222-17d1ccfa7886', 'event_venue', 'cafe'),  -- 𝐅𝐞𝐥𝐢𝐜𝐢𝐭à: Instagram category Coffee shop
  ('500fff5f-cfd1-4a6d-b0d8-10dbab1290ea', 'bar', 'event_venue'),  -- Concept Cinema & Bar: Instagram category Movie Theater
  ('50045298-5f27-4445-9dba-2c69fef7af87', 'club', 'event_venue'),  -- Fabrika Alternativne Kulturne Scene: name (alternative culture venue); Instagram category Community Center
  ('0dd147de-01b4-46c7-ae7a-d804aae6a561', 'club', 'event_venue'),  -- Tennis Club Senjak: tennis club
  ('e4c89cd6-6a5d-45bf-ab49-85f08fbf67df', 'club', 'event_venue')   -- Veslački klub Beograd: rowing club
) AS fix(id, old_type, new_type)
WHERE v.id = fix.id::uuid
  AND v.venue_type = fix.old_type::public.venue_type_enum;

COMMIT;

-- Check: imported venues per type; expect the "Afterwards" counts above.
SELECT venue_type, count(*)
FROM public.venues
WHERE scraper IS NOT NULL
GROUP BY venue_type
ORDER BY venue_type;
