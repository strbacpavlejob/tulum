-- One-off data fix, applied by hand (not a migration): which venues take reservations, and how, venue by venue.
-- Project: tulum-demo (zebnwuzwezfzinvletji). Written 2026-12-18 from read-only lookups and an Apify
-- scrape of the venues' Instagram profiles; nothing has run it.
--
-- Why: 20261218_venue_reservations.sql set venues.requires_reservation by venue type, but within a type
-- some venues take reservations and some don't, and the contact buttons offered whatever the sources
-- had (mostly an Instagram DM), not the way the venue takes reservations.
--
-- Sources:
--   - Apify apify/instagram-profile-scraper run wSlYb5vccKsvSE24V, 18 December 2026 ($1.60): the bio, the
--     bio's links and the latest 12 posts of 615 venue handles (582 answered; 21 handles no longer
--     exist and 12 profiles are age-restricted). Posts older than two years were left out.
--   - The venues' descriptions and their 609 events (titles and descriptions) in the database.
-- A text asks guests to reserve when it says rezervacije / rezerviši / reservations / booking / book a
-- table / бронирование, and says they needn't with "no reservations", "bez rezervacija", "rezervacije
-- nisu potrebne / obavezne", "ne primamo rezervacije", "walk-ins only". Ignored: "rezervisan za"
-- (set aside for), ticket reservations, DJ slot bookings, a promoter's booking address, and the stock
-- restaurant sentence "preporučujemo da unapred rezervišete svoj sto".
--
-- Each venue, in this order:
--   1. its bio says it takes no reservations: no
--   2. its bio asks guests to reserve: yes
--   3. a link in its bio takes table bookings (ontopo, eventlin, resos, a WhatsApp "Book a table"): yes
--   4. its posts and events say "no reservations" at least as often as they ask: no
--   5. a post or event that isn't about New Year's Eve says how to reserve (a number, DM): yes
--   6. two such posts or events without a channel, or one at a club, restaurant or tavern: yes
--   7. its own description asks guests to reserve: yes
--   8. one post at a bar, café or event venue, or only New Year's Eve posts and events: no
--   9. its bio and recent posts never mention reservations: no
--  10. no Instagram profile: the venue-type default (clubs, restaurants and taverns yes)
-- Result for the 630 imported venues: 298 take reservations and 332 don't. Of the 191 venues
-- with events, 120 take reservations. Before it, after 20261218_venue_reservations.sql (by venue type,
-- applied on 18 December), clubs, restaurants and taverns took them (180) and the rest didn't (450).
--   239  bio and recent posts never mention reservations
--   132  bio asks to reserve
--   106  a regular post/event says how to reserve
--    31  a link in the bio takes table bookings
--    25  no data; type default
--    23  only New Year's Eve posts/events ask to reserve
--    22  a single post/event mentions reserving (bar/cafe/event venue)
--    19  no Instagram profile; type default
--    11  bio says no reservations
--     9  2+ regular posts/events ask to reserve
--     8  posts/events say no reservations
--     3  its description asks to reserve
--     2  a regular post/event asks to reserve (club/restaurant/tavern)
--
-- 1. venues.requires_reservation: 165 venues switch on and 47 switch off; the other 418
--    already match. The rows are listed with their reason, switched on first.
-- 2. venue_contacts: for 194 venues that take reservations and say how, the contact buttons
--    become the channels named next to the reservation mention, and phone_number the number named
--    there (the bio's first; a stored number the venue also names stays). Flags are, in order,
--    is_instagram, is_phone, is_whatsapp, is_viber, is_sms. Channels of the 194:
--      144  call
--       35  instagram+call
--        3  call+whatsapp+viber
--        3  call+whatsapp
--        2  call+sms
--        2  instagram+call+whatsapp
--        1  call+whatsapp+viber+sms
--        1  whatsapp
--        1  instagram
--        1  call+viber
--        1  instagram+call+whatsapp+sms
--    The 57 venues that take reservations but name no channel keep their buttons (mostly
--    an Instagram DM), as do venues whose buttons already match.
--
-- Each UPDATE matches the values read on 18 December, so a row edited since is left alone. The 20
-- dashboard venues (scraper null) are not touched. Running the file twice changes nothing more.
-- Expected: UPDATE 212, then UPDATE 194.

BEGIN;

UPDATE public.venues AS v
SET requires_reservation = f.requires,
    updated_at = now()
FROM (VALUES
  ('cc3d18ba-8a03-4392-9fb1-044639e7a2a5', true),  -- 22:00 [event_venue]: bio asks to reserve | bio "SATURDAY 22:00 - 03:00 • KRALJICE MARIJE 1, BELGRADE • INFO&RESERVATIONS: +381 64 1516102"
  ('b3dac51e-8281-49c6-9f54-1e7f7ad644c9', true),  -- AGAPE POOL & LOUNGE [bar]: a regular post/event says how to reserve | post/event ": @luka.stojilkovic_lustt 📍 Radio Far, Mire Alečković 4A 📞 Rezervacije i informacije: +381 63 815 0…"
  ('fb3eeab1-fa44-4f06-a05c-ece9c765df0e', true),  -- AK Spot [event_venue]: a regular post/event says how to reserve | post/event "ot new season is on! Whenever the weather’s nice, come by, book your tables through the app, and en…"
  ('fad07057-9ccd-43d2-be44-f2b2d1e8d890', true),  -- Angry Monk [bar]: a link in the bio takes table bookings | link Reserve a Table: ontopo.com/sr/rs/page/38220717?source=instagram
  ('8ca93c32-d6ac-469f-ae1a-470654163093', true),  -- Anticafe Beograd [cafe]: a regular post/event says how to reserve | post/event "u Anticafe! Želite da isprobate novu GTA 6? Sada možete da rezervišete PlayStation i uživate u igri…"
  ('72c97b84-cae5-4b54-a027-6e48b8516df7', true),  -- Aurora [event_venue]: a regular post/event says how to reserve | post/event "grade вы получите скидку на входе и -10% на все напитки 👉 Бронирование столиков и информация в DM #…"
  ('710cf7d3-5f4f-4dc3-b16d-c975d419db87', true),  -- Azbuka [event_venue]: bio asks to reserve | bio "Од A до Ш 🥂😎🍔🎶☕ #azbuka Pet friendly🦒 Инфо и резервације / Info i rezervacije: 069/4077-364"
  ('5ee0f099-3f57-4e0e-964e-2b551af25050', true),  -- B3 Art Space [event_venue]: a regular post/event says how to reserve | post/event "ok a seat⚡️ Novi događaji na kraju godine! Pišite u dm za rezervacije #radionicabeograd #manikirbeo…"
  ('71ad539b-2890-46c6-9abb-76b77089854c', true),  -- Bar Central [bar]: bio asks to reserve | bio "Bar 👉🏻Headquarters of Bartenders Association of Serbia For reservations: +381112626444 +381603626445"
  ('96aa7cef-93b5-41c3-a9c5-bc5ab63fdb3f', true),  -- BARŽA [bar]: a regular post/event says how to reserve | post/event "aganog druženja u pevanje sa celom ekipom. Okupi društvo i rezerviši sto na vreme. 📍 Savski nasip 4…"
  ('caefe696-7b15-4d6a-8cc5-5abd6328d078', true),  -- Baza Kulturnih Zbivanja [event_venue]: a regular post/event says how to reserve | post/event "oliko možemo, pružimo podršku onima kojima je potrebna. Za rezervaciju mesta pišite mi u DM, broj m…"
  ('81c676a8-09c1-4102-a4a5-0f51a0b3e71d', true),  -- Beatrice [event_venue]: bio asks to reserve | bio "arden at The Bristol Hotel · A timeless dining experience · Booking: +381631111211 Dress code: Eleg…"
  ('b90fa3e4-c05f-4ca5-8f6d-fe4dea3b92fe', true),  -- Beercuz bar [bar]: a regular post/event says how to reserve | post/event "Vidimo se u petak💚 Rezervacije DM ili na 0645190465💚"
  ('bbdc4914-5f42-46ba-9d63-0999e4db66fc', true),  -- Belgrade Kitchen Party [event_venue]: a regular post/event says how to reserve | post/event "📍 Hercega Stjepana 15 Kotizacija za učešće : 6,500 rsd 📩 Rezervacije u DM — broj mesta je ograničen…"
  ('e0394928-68e8-4099-bdc3-bccc088cc838', true),  -- Belvi [bar]: bio asks to reserve | bio "Kraft pivo i burgeri 🍻🍔 Rezervacije: 0643498314 Radno vreme: 12-00h | petak i subota do 01h Radno v…"
  ('4cb74c1c-8f83-4a98-8caf-812fa53bf420', true),  -- Bife Ipče [event_venue]: bio asks to reserve | bio "Gastro - Folkoteka Uzun Mirkova 7 Beograd Rezervacije 0645656477 Kuhinja od 13h do 22h"
  ('42b737f2-b665-4004-86aa-86be332b8836', true),  -- Bikini by Hyde Hill [bar]: bio asks to reserve | bio "Pool and lounge bar at @hotelhydehill Rezervacije su obavezne. Reservation is mandatory. Kosmaj, Se…"
  ('c8c2db43-a735-4aae-9a7b-d8a17a4a1562', true),  -- Bilijar klub Mezz [bar]: bio asks to reserve | bio "RASSON bilijar stolova 🎯5 Magic dart 5 pikado aparata ☎️Rezervacije: +381 0601525924 📍Nalazimo se p…"
  ('2b742716-899e-455b-ace2-8aaf1413db69', true),  -- Bitef teatar [event_venue]: bio asks to reserve | bio "Hrabar, istraživački, eksperimentalan. Rezervacije: 📩<email> 📲0698992400 Online ulaznice ⤵️"
  ('0f392d0d-dd35-43ae-b664-23d0670b3e7b', true),  -- Block Bar [bar]: a regular post/event says how to reserve | post/event "bili smo poziv... koji se ne odbija 📞🤙🏼 Rezervišite na vreme!😍 #blockbar #novibeograd"
  ('6ba6f6b0-1b4b-4ab9-830c-77639694d5e4', true),  -- Cajger Bar [bar]: bio asks to reserve | bio "Cajger Bar - @gastrosor.rs 🔥🍹 Live Music, DJ💃🏼🎸 Info/Rez: +381 63 1111 929 ili DM☎️📩 Pon-Uto: 16-00…"
  ('32e853c7-46c5-45c3-9903-c64c711c46ef', true),  -- champions_beograd [bar]: bio asks to reserve | bio "r | Pikado 🎯 📍 Centar Beograda 🔥 Ekipa • Zabava • Turniri 📞 Rezervacije: +381 64 99 39 600"
  ('65e98e9d-a318-4596-8960-0a1a43423cc3', true),  -- Cigla & Krigla Pub [bar]: bio asks to reserve | bio "Dalmatinska 44, Beograd REZ: 011/4078-641 ▪️radnim danima: 12:00-01:00 ▪️subotom: 14:00-01:00 ▪️ned…"
  ('0d2a6e9f-18e8-4d8e-84b4-9fcf43e22eec', true),  -- cirkusbarbelgrade [bar]: 2+ regular posts/events ask to reserve | post/event "PRIZA NOVE GODINE U CIRKUS PABU 🎶 Vaš #RIO_COVER_BAND 👈 . . Rezervišite svoje mesto na vreme i zapo…"
  ('cff3eb60-b524-4bb2-bb00-1461920d8b08', true),  -- Club Svetskih Putnika [bar]: bio asks to reserve | bio "Federal Association Of Globe Trotters Belgrade Since : 1999 Rezervacija 0117242303"
  ('c763633c-9b38-43b2-89ec-b9a2fda19bc2', true),  -- Cocktail Bar & Tattoo studio [bar]: bio asks to reserve | bio "ri-Sat 10-01 Sun 10-00 📍 Novi Dorćol, Venizelosova 29T ☎️ Reservations: 060 31 99 881"
  ('9d5dee49-935b-4398-9635-8ee83401c9bb', true),  -- COMMON Hub [event_venue]: a regular post/event says how to reserve | post/event "space is yours to celebrate your way. The offer applies to bookings made on or after December 28, 2…"
  ('5c6bae8d-0b27-40fe-9621-6f4175f65c3b', true),  -- Cveće Zla [event_venue]: a link in the bio takes table bookings | link RESERVATIONS: ontopo.com/sr/rs/page/13803670?source=instagram
  ('beffe76b-08da-466a-b285-fda402db85e8', true),  -- CZKD Beograd [event_venue]: a regular post/event says how to reserve | post/event "broja mesta, za ulaz na CZKD pozorišni program potrebna je rezervacija: e-mailom na <email> ili poz…"
  ('de1d74fd-59b8-4078-a443-37d7c1eca6eb', true),  -- DabaDu [event_venue]: a regular post/event says how to reserve | post/event "da zajedno oživimo dobro poznatu atmosferu. Vidimo se! 📩 Rezervacije u DM."
  ('d078cf10-f89d-45f7-98a6-cd90691b343f', true),  -- Dali Bar [bar]: a regular post/event says how to reserve | post/event "ornika i Mandića Za DJ pultom je @krstich_t Početak 21h - rezervacije u DM"
  ('7adb4b6b-a8d7-4d7f-9d1a-fbda2f3e795a', true),  -- DiveBar [bar]: a regular post/event says how to reserve | post/event "rativni događaji: organizuj ih u prostoru koji se pamti. 📞 Rezervacije: +381 65 2121 227 DIVE BAR |…"
  ('63c0adcb-55a9-4664-8cf9-326633db799f', true),  -- Docker Brewery [bar]: bio asks to reserve | bio "Brewery, Beer Garden and Restaurant in one place. Reservations:⬇️⬇️⬇️"
  ('07641bc9-8856-4e61-876a-37ae734f0e8e', true),  -- Dub Gastro Pub [bar]: bio asks to reserve | bio "Fine cousine, drinks & entertainment Info i rezervacije: DM ili 0659990885 @dub.dock @dub.river.hub"
  ('94057824-27f0-4305-8800-9390bd94c9ec', true),  -- Echelon [event_venue]: bio asks to reserve | bio "The first Afro Club in Belgrade Reservations : 0631252122 / 064 478 3557 : dm @echelon.rs"
  ('181f6a76-602a-408a-a9a6-84e3a84288c2', true),  -- EDEN EDEN [event_venue]: a regular post/event says how to reserve | post/event "više od mesta, osećaj koji se pamti. ✨ 📩 Za informacije i rezervacije pošaljite nam poruku u DM ili…"
  ('3fe202ed-6e38-4dc3-b1a6-6a1b505ff51d', true),  -- Elizabeth Bristol [bar]: 2+ regular posts/events ask to reserve | post/event "great food, good music, and nights worth staying out for.🍾 Book your table and bring your favorite…"
  ('861cd909-806a-4721-9425-e7f6ab0daeda', true),  -- ESPRESSO BAR [cafe]: a regular post/event says how to reserve | post/event "o! @aleksandretina ♥️ petak 13.11. | u 21h 📍Espresso Bar Rezervacije u dm 💌"
  ('05ad9368-456f-4443-89b5-8e23e8023657', true),  -- Esthetic Joys Embassy / EJE [event_venue]: bio asks to reserve | bio "hursday 8-00h friday-saturday 8-01h @esthetic.joys.embassy book your table👇🏽"
  ('e55335d0-3187-4f55-a9cf-7667ff92ad77', true),  -- FILTER [event_venue]: bio asks to reserve | bio "Coffee and Food studio ☕️🥐🥙🍔🍳 Rezervacije na ☎️069/2424244 Radno vreme : 08-24"
  ('7ae8c893-4557-4879-b713-3dddd403c827', true),  -- Gastro Bar Kaldrma [bar]: bio asks to reserve | bio "Rezervacije obavezne: 063 88 27 022 ili DM"
  ('f6ab1a6b-4274-460a-9562-2278f2918bc6', true),  -- Gatsby [bar]: bio asks to reserve | bio "Info & reservation +381 69 2220051"
  ('70144e80-f8d4-46f9-8413-5cdb89468741', true),  -- Ginger [bar]: a regular post/event says how to reserve | post/event "če muzike devedesetih @risk.jockey SUBOTA / @mmalina71 📱 Rezervacije : 066 88 666 33"
  ('eafa9ede-cc3b-49f9-9658-c292180fcc65', true),  -- Gradska Pivnica Terazije [bar]: bio asks to reserve | bio "GPT 🍺🍔🥩🥂🧀🍸🍻 REZERVIŠI STO NA LINKU👇 ⏰ Pon–Čet: 08–00h ⏰ Pet–Sub: 09–01h ⏰ Ned: 10–01h 📞 +3816633090…"
  ('fcb75109-3d58-465a-bc27-814b4f9cad98', true),  -- Green Mill Pub [bar]: bio asks to reserve | bio "🍀Green Mill Pub 🕘Radno vreme: Pon-Sub: 09-01h Ned: 10-01h 📥Info & rezervacije: 📲+381 66 8475 682 📲+…"
  ('53b95258-4ed6-408d-a76a-7fac6647af69', true),  -- Gunners Pub [bar]: a regular post/event says how to reserve | post/event "a 2a, Beograd. 🕗 Početak od 20h 🎚️ Dj set by @v_a_n_a_n_a ☎️Rezervacije: +38166444454"
  ('2d2e9a9b-b12b-47fa-8ba0-71be823166c3', true),  -- Guvernanta drinks & decadence [bar]: a regular post/event says how to reserve | post/event "| 20.00 h 📍 Guvernanta bar, Balkanska 4 🎟️ Ulaz: 700 RSD 📩 Rezervacije putem DM-a. Vidimo se! 😊"
  ('ceeec624-085c-410f-9798-127288889cda', true),  -- Gypsy Jazz club [bar]: bio asks to reserve | bio "– Subota od 22h 🎉 Privatne proslave: Nedelja, Ponedeljak 📞 Rezervacije: 069 663 111 🚪 Ulaz pored iz…"
  ('cbf50e1b-c06d-4847-b8ac-23892c470a2b', true),  -- Harat's Pub Waterfront [bar]: a regular post/event says how to reserve | post/event "celebrate being together. 📩 Planning a gathering? DM us to reserve a table for your group. Sláinte!…"
  ('8490f437-3b4e-4438-a3bf-5ac0fbaac6f5', true),  -- Heartefact | Hartefakt [event_venue]: a regular post/event says how to reserve | post/event "SDC). 📅 18 dhjetor 🕖 18:00 📍 Stacioni Kulturor, Prishtinë Rezervo vendin tënd duke shkruar në <emai…"
  ('107d32f6-a9b0-4e94-8a5c-c56deb9d81f7', true),  -- Hollywoodland Aqua Park ☀️ [event_venue]: a regular post/event says how to reserve | post/event "anturama! Radno vreme: 10h - 03h Noćno kupanje svakog dana! Rezervacije & Informacije: 063 310 310…"
  ('eb60b351-d4ac-4ebc-ae4d-4b8c79a7f41f', true),  -- Hotbeats Ofc [event_venue]: bio asks to reserve | bio "360° roof view / built on sound @lumierehotelbelgrade Reservations / DM Terazije 4, Belgrade"
  ('f5fc9333-1327-4dc6-8117-f0e790b75655', true),  -- irish pub crazy horse [bar]: bio asks to reserve | bio "Pub & Restoran, sa najlepšom baštom u gradu 🍀 Info i Rez 📞+381 62 444 202 #irishpubcrazyhorse"
  ('1e7c82c1-f157-46b2-ac5d-9661c6813612', true),  -- Jarbol Caffe & Bar [bar]: a regular post/event says how to reserve | post/event "veče stvoreno za dobro raspoloženje. Okupite svoje društvo, rezervišite omiljeno mesto i uživajte u…"
  ('f02ab04f-dc55-49d4-824d-b35135528384', true),  -- Jazz bar Sinatra [bar]: bio asks to reserve | bio "Telefon za rezervacije: ☎️ 065/4748106 Nice coffe, great wine and good beers :) Welcome! #jazzbarsi…"
  ('df2aa560-56b2-4f4d-b68c-c6aaa84e319d', true),  -- Jewish Cultural Center [event_venue]: 2+ regular posts/events ask to reserve | post/event "Režija, prevod, adaptacija i izbor muzike: Stefan Sablić 💌 rezervacije: <email> 🎟️ Cena ulaznice: 1…"
  ('fe58a189-f80e-42a0-990d-229ccdb81270', true),  -- Jolly Roger Pub Belgrade [bar]: a regular post/event says how to reserve | post/event "🎄🏴‍☠️ rezervisite svoje mesto na vreme 🎄🏴‍☠️ Jolly Roger pub & @triipocoveka 🎄🏴‍☠️ HO,HO,HO 🎅🧑‍🎄"
  ('3d220aa9-db11-4165-9503-040683c46e64', true),  -- Josephine Cocktail Bar & Restaurant [bar]: bio asks to reserve | bio "Mon–Thu · 12:00–00:00 Fri–Sat · 12:00–01:00 Sunday · Closed Reservations :+381 62 700 800 Age limit…"
  ('10863b75-01d1-49d5-af0a-97143db09eb1', true),  -- june cafe [cafe]: a link in the bio takes table bookings | link booking tables: june-cafe.resos.com/booking
  ('6c5b9103-f031-49ac-a120-f4eebd0e8a0f', true),  -- Kaldrma Bar [bar]: bio asks to reserve | bio "🗓️ Rezervacije - 060 544 4454 🎸 Provod svakog dana 🍸 Najbolji kokteli u gradu 🐕 Pet friendly 🕛 Pone…"
  ('71666594-7605-48f3-9134-473546a1cf7c', true),  -- Kineski kutak 中国一角 [event_venue]: a regular post/event says how to reserve | post/event "od 13h do 14:30h Maršala Birjuzova 14/1 Beograd 📩 Prijave i rezervacije mesta putem DM-a. Broj mest…"
  ('a09b5522-0726-4e27-aac7-ef91e0b1e17a', true),  -- Kodeks Kafe Bar [bar]: a regular post/event says how to reserve | post/event "Večeras sjajni @vladimirbanovcanin 🎙️ Info&rezervacije +381 64 0205400📞 Čekamo vas u KODEKSU ❤️"
  ('9bd27b49-b8e9-4588-800f-d095310d5ac1', true),  -- Kolubara u Šoru [bar]: a link in the bio takes table bookings | link Rezervacije 👇: ontopo.com/sr/rs/page/29003321?source=instagram
  ('4cd7d7e9-c71a-4fa2-9465-87e2dddfa5b7', true),  -- Komitet Beograd [bar]: bio asks to reserve | bio "Ne pravimo provod, živimo ga. informacije / rezervacije 📞063 150 5555 | 📥 DM ⏰23:00-03:30 🎙muzika u…"
  ('b54bf4f0-7e0f-40d7-901b-6cf3205c1b0f', true),  -- KPGT [event_venue]: a regular post/event says how to reserve | post/event "vski Eldar Zubčević Klavir: Vasilije Pucar Vasilije Bogić Rezervišite svoje mesto preko DM poruka i…"
  ('0b727aa4-e78d-4cf8-aa00-b20e5cda5e6e', true),  -- Krokodil Bar [bar]: a regular post/event says how to reserve | post/event "u, dobru zabavu i uspomene koje ćete dugo pamtiti. ❤️ 📩 Za rezervacije i više informacija, pišite n…"
  ('14112d9f-bdbf-4e46-8452-cb499489bbbf', true),  -- Kuglaš [bar]: a regular post/event says how to reserve | post/event "Merch Bundle Ulaznica + majica + bedž = 1800din ✨Kako da rezervišeš?✨ Pošalji poruku direkto u DM p…"
  ('f5a20adc-c940-4bf4-a084-f2ae7db723c1', true),  -- Kulturni centar "Čukarica" [event_venue]: a regular post/event says how to reserve | post/event "blici zajedno Studio “BIS!” i KC “Čukarica”. Informacije i rezervacije: 060/0843921 i 062/8627919."
  ('8c06f257-76e8-466a-8a06-8d629a818114', true),  -- Kulturni Centar Dorćol [event_venue]: a regular post/event says how to reserve | post/event "đen. Broj mesta je ograničen (5–12 učesnika). Za prijave i rezervaciju mesta pišite mi u DM. Vidimo…"
  ('2c85583a-0d38-43c1-b065-9b0244c402f3', true),  -- La Variete [event_venue]: bio asks to reserve | bio "n meets art +38165/ 85 86 87 9 <email> <email> Francuska 6, Belgrade 👇Official website/webshop"
  ('3f7fbf42-de86-4c82-ac40-e2e3042e7d17', true),  -- Ladovina [bar]: a regular post/event says how to reserve | post/event "cuska 🇫🇷 – ko će izaći sa terena sa medaljom? Okupi ekipu, rezerviši svoje mesto i gledaj utakmicu…"
  ('eca305ee-f467-48c0-8645-1bf94698516c', true),  -- Lager Pub [bar]: bio asks to reserve | bio "Info i rezervacije na br: 065 922 5 229 Radno vreme : Subota 20-01h"
  ('619a25b7-2b63-470d-9cf1-fe7520a7c14e', true),  -- Lako → now APEX LAB [bar]: a regular post/event says how to reserve | post/event "30.10 at 21:00 Hello-ween Tuesday at LAKO! Book your table in advance and let’s meet under DJ ERIC’…"
  ('c825fb1d-5e9b-4bdc-abba-2a4d79d95b82', true),  -- Leila Records [event_venue]: bio asks to reserve | bio "op • Art Space • Bar Sound Archaeology Institute 🎧 Info/Rez: 065 324 7258 Curated by @whitecitysoul…"
  ('691d2a12-7ca8-406e-ab66-a4b829cc6dde', true),  -- Lemon Chili [event_venue]: bio asks to reserve | bio "N: Chili Brka 🥸 LIMUNOVKE i CHILIJEVCI: Prepoznaćete ih 🍋🌶️ Rezervacije na 063 22 33 10"
  ('475a62bf-5524-451e-91fa-f379156b9e03', true),  -- Leposava bar [bar]: bio asks to reserve | bio "Vaš omiljeni bar 🤩 Rezervacije: DM ili 011 4120 401"
  ('a35ea7c2-c6d3-48e8-ab9d-9689d7826b31', true),  -- LIGA PUB [bar]: a link in the bio takes table bookings | link Reservations via WhatsApp 📲📆: wa.me/381691811888
  ('c4e29780-ee32-4bfc-ac6a-b8c0eb5ccca9', true),  -- Lija Speakeasy [bar]: a link in the bio takes table bookings | link Lija Speakeasy Rezervacije: ontopo.com/sr/rs/page/54887945?source=instagram
  ('6188a9e9-efd0-4b03-8fa7-6d97fcc2d86f', true),  -- Lisabon BAR [bar]: a regular post/event says how to reserve | post/event "t-detail/6a7861853d16cb50699178a5/ 🎫 Blagajna MTS dvorane 🎫 Rezervacije: <email> (ime i prezime, ko…"
  ('a132dceb-9312-4933-850f-9c90e16668a2', true),  -- Ljubavnica Bar [bar]: bio asks to reserve | bio "OW THE RED LIGHT🪭 18.12. UNNA The Affair + one lover +23 🚭 rezervacije : 066211020 ili na linku ⬇️"
  ('a35bb2e2-3f4c-4482-9dae-16ca8981fe84', true),  -- Ljubica Beograd [event_venue]: a link in the bio takes table bookings | link REZERVIŠI - RESTORAN 💛: ontopo.com/ljubica
  ('ca974d6a-3288-4057-8a8e-12c49e1daa76', true),  -- Lokal u Pripremi [event_venue]: a regular post/event says how to reserve | post/event "abaviti svima nama omiljeni bend u malo drugačijem izdanju, rezervišite svoje mesto na vreme! Vidim…"
  ('8bcdd34e-a370-41dc-9a89-edade39f7801', true),  -- Loro Cocktail Bar [bar]: bio asks to reserve | bio "-Thu 08-00 Fri-Sat 08/09-01 Reservation +381 66 252586 or DM"
  ('e1adf342-8fbb-412f-8b2f-a0b06bcc2f6f', true),  -- Ložionica [event_venue]: a regular post/event says how to reserve | post/event ", Haro Saturday • Flo, Una Andrea Dress code: Smart elegant Bookings: +381 60 677 6776 cheribeograd…"
  ('7ce40341-3aa6-45ae-9a92-7387332105cd', true),  -- Lumière Hotel Belgrade [event_venue]: a regular post/event says how to reserve | post/event "jednu svoju.🦌 Uskoro. 📞 +381 64 586 43 73 - Informacije i rezervacije ✉️ <email> 🌐 www.innbgcollect…"
  ('bd7879aa-e3d4-49f8-832c-38186b76f117', true),  -- Maison Boho [event_venue]: bio asks to reserve | bio "nights. Maison Boho - two rhythms, one place. #MyMaisonBoho RESERVATIONS BELOW ↓"
  ('8b2cd730-e991-4502-98ae-21fb0949f164', true),  -- Mama Shelter Belgrade [event_venue]: bio asks to reserve | bio "Drink 🍸 | Work & Celebrate 🍾 mon-thu 07-00 / fri-sun 07-01 Book a table via link 👇🏼"
  ('4f41da9c-678b-4386-a263-0a28b5c87a4d', true),  -- Mehurić [event_venue]: 2+ regular posts/events ask to reserve | post/event "kad god želite! 🍾✨ *Usled specifičnosti prostora ne vršimo rezervacije 🙅🏼‍♀️ (ali do sada je uvek b…"
  ('17d3cf09-673a-4090-b6b6-af25c9447e88', true),  -- Metropolis Music [bar]: a regular post/event says how to reserve | post/event "Svake srede od 21h 📍 Metropolis Music 🎟️ Ulaz je slobodan 📞 Rezervacije: 063/237-020 The stage is y…"
  ('7c15b0c2-64e2-4c0c-bc43-ed5021b13da9', true),  -- Mint Lounge Bar [bar]: bio asks to reserve | bio "ffe shisha bar ⏰ Radno vreme 7-23h 📍Ul. Relje Krilatice 1 📩 Rezervacije u dm-u"
  ('1c86a6f5-ae8a-47dc-bbe2-1ba65cd3f7a2', true),  -- Mladost Ludost Radost [bar]: bio asks to reserve | bio "@krokodil_bar_and_club @kucicanavodi Reservations:+381 69 8300 770"
  ('65f39eed-e6d4-4c23-b907-75eb310ba37c', true),  -- Moon.Ze [bar]: bio asks to reserve | bio "en da ispuni Vašu želju za istinskim prestoničkim ugođajem. Rezervacije na +381 665037000 (od 09h d…"
  ('eea254e0-9620-46ff-8e51-0d2dbd4a5d40', true),  -- Nekrasova the Bar [bar]: bio asks to reserve | bio "The famous St Peterburg’s bar street vibes in Belgrade. ⚠️ BOOKING info in highlights ⬇️ Mon–Thu 14…"
  ('48bacdc0-d3db-4148-b4a1-fb05f6890c2d', true),  -- New Tekstil [event_venue]: a regular post/event says how to reserve | post/event "ju se i dalje najviše veselimo. 🙏 📲POSLEDNJI VIP stolovi i separei: 066 8041 220 🎫parter karte na:…"
  ('2207719d-7bcb-42be-8da5-d6b33980ac91', true),  -- Noble Roots | Cocktail Bar [bar]: a link in the bio takes table bookings | link Book a table: wa.me/381641382004
  ('9af0fe61-b577-4d1a-836f-cfb257fd782c', true),  -- Nosati pub [bar]: a regular post/event says how to reserve | post/event ". mesto – 25% od ukupnog učešća 🥉 3. mesto – povrat učešća Rezervacije su obavezne!"
  ('6d141cca-11a2-44ca-b8c5-9222dfc28f50', true),  -- Nula pet _0.5 [bar]: bio asks to reserve | bio "cocktails • parties ✿╹◡╹ +21 Dobračina 30a, Stari grad ☎️ Rezervacije +381 69 5005 666"
  ('260e6e55-00dd-438e-9ca3-c0e07f9035c2', true),  -- Oblak u pantalonama [bar]: a regular post/event says how to reserve | post/event "a su najpoznatniji dueti 🥳 Ne morate pevati ni igrati kviz, Rezervisite vase mesto u DM"
  ('24371308-af5a-422b-a930-c4c2836f5eaf', true),  -- Old Pal - Cocktail bar - Belgrade [bar]: its description asks to reserve
  ('bf5ab6b3-889e-4b15-bc4e-b54b03682d14', true),  -- Padel House [event_venue]: bio asks to reserve | bio "ffee • Izuzetno iskustvo za svakodnevni užitak 📍Kalemegdan Rezervacije DM"
  ('ff9e4b92-eba1-417e-896c-c17e4513635d', true),  -- Pas koji puši [bar]: a regular post/event says how to reserve | post/event "Danas počinje EP u 🏀, navijamo za 🇷🇸. Rezerviši na vreme! Vidimo se u 🐶! Rezervacije 063 180 97 87"
  ('ec0d934b-470e-480c-ac54-220d2ecfc0cd', true),  -- Passengers Bar [bar]: bio asks to reserve | bio "Bar @backdoor_5 Very heart of the Belgrade Age limit: 21+ Reservations CALL or DM"
  ('d830000a-f930-4ed1-8630-d178d1f982d5', true),  -- Pejton Pub [bar]: bio asks to reserve | bio "Utakmice live ⚽️🍻🏀 Karaoke subotom od 21h 🎙️ 📞 Rezervacije 065 204 99 06 📍 Katanićeva 1 Vračar"
  ('dc34ba85-8926-4404-96bc-fa32a3eaaa77', true),  -- Petra 45 [bar]: bio asks to reserve | bio "FRI 18 Dec | @danijelcehranov SAT 19 Dec | @zec_ivan RESERVATIONS DM 📞 +381652108888"
  ('1c53e4d1-8f84-4fca-b1e5-9df535941f18', true),  -- Pinta Pub [bar]: bio asks to reserve | bio "Braće Jerković 95G Radno vreme kuhinje: 15-23h Rezervacije: DM ili +381 65 234 55 59"
  ('d8c2b1dd-49b5-4583-a1e0-d803a1a99664', true),  -- PIVARA [bar]: a link in the bio takes table bookings | link Book now: ontopo.com/pivara
  ('c07526d2-5c78-4b54-953e-25ae0c9b7499', true),  -- Pivo i kobaja [bar]: a regular post/event says how to reserve | post/event "roslave slave Sveti Nikola, nećemo imati žurku. Zato petak rezervišite za Garage Party, a svim doma…"
  ('264e94ce-c04d-45f9-9786-6f939233f12d', true),  -- Pivokratija [bar]: bio asks to reserve | bio "ostava- @wolt.srbija🚙 🌟PVKT 1 - 12 taps🍻 🌟PVKT 2 - 20 taps🍻 Rezerviši🔽"
  ('bfb6b6f5-bdb5-4648-ab65-2609a9928b56', true),  -- polapola.bg [bar]: bio asks to reserve | bio "🍸 Mon-Sun 9h - 00h / Wed-Sat 9h-02h For photo studio space booking contact us via DM, email adress…"
  ('f97cca79-57b9-41df-b42a-76a04739db5d', true),  -- Polet [event_venue]: 2+ regular posts/events ask to reserve | post/event "дающих музыку здесь и сейчас. • Количество мест ограничено, резервируйте места заранее! • Вход - 50…"
  ('6deebe51-5fbb-4b09-a8e3-ed2fd8c352c8', true),  -- Port by Community [bar]: bio asks to reserve | bio "ghtclub 📍 Adress : Usce bb, Belgrade 🔞 Age Limit ☎️ Info & Reserve +381 63 11 11 211"
  ('c565be85-1a2c-4dbd-99e4-0c962a152488', true),  -- program.belgrade [event_venue]: a link in the bio takes table bookings | link REZERVACIJE: ontopo.com/sr/rs/page/48191508?source=instagram
  ('9d34b845-3d22-4cd9-b602-c5eb20027490', true),  -- PROHIBICIJA pre-club bar [bar]: a regular post/event says how to reserve | post/event "2. ⏰ 20:30–01:00 📍 Karađorđeva 36, Beograd 🐾 Pet friendly 📞 Rezervacije: 061 6234 992 Uvek je pravo…"
  ('4b923a27-c75d-4873-9876-617f66c76e1e', true),  -- PUB QUIZ HOUSE [bar]: bio asks to reserve | bio "kviz žurka u centru Beograda. Okupi ekipu pa dođi i ti 🤙 ✌️Info & rez: @pabkviz.rs"
  ('254352c5-15f0-4e01-8fab-82c9f66aba61', true),  -- RADIONICA BAR [bar]: a regular post/event says how to reserve | post/event "u ograničena, tako da ugrabite svoje ulaznice na vreme! Za rezervacije i info javite nam se u DM 📥…"
  ('cd773216-6ba3-46cd-8f5e-52f97907a5ac', true),  -- Radisson Collection Hotel, Old Mill Bel… [event_venue]: a regular post/event says how to reserve | post/event "sson Collection Old Mill Belgrade Broj mesta je ograničen. Rezervacije: 069 835 7346"
  ('80148103-7ee6-48fb-8f25-1ede1bc8693f', true),  -- REFLEKTOR TEATAR [event_venue]: a regular post/event says how to reserve | post/event "eatar. Ulaznice možete kupiti online, na našem sajtu... ili rezervisati putem broja 0603008886."
  ('5d1457c8-bea1-41be-a6e3-647509dd7c2a', true),  -- Republika Gastro Pub [bar]: a regular post/event says how to reserve | post/event "se u Republici! 🎧 12.12. od 20:30 · Mileševska 44, Vračar Rezervacije: 060 44 46 431 ______________…"
  ('57869ab1-63c1-4a95-96af-c4048fef11f7', true),  -- Riddle Bar [bar]: bio asks to reserve | bio "Reservation only from 5 PM at +381637860103 📍2nd Location @riddlebar.crowneplaza 🍸No menu Speakeasy…"
  ('bcbb3f9c-2e81-439f-8718-0b737f6badf2', true),  -- Rock & Beer [bar]: a regular post/event says how to reserve | post/event "gođenim nesrećom u Bariču. 📍 Rock Beer Pub, Dobračina 30 📞 Rezervacije: 063 400 910 Vidimo se u sub…"
  ('ec6024d6-a69d-4177-998b-9c0eabd1113d', true),  -- Savska terasa Ada [cafe]: a regular post/event says how to reserve | post/event "ge vrste proslava ili događaja 📍 Kontaktirajte nas odmah i rezervišite prostor za svoj bitan događa…"
  ('b3a64abc-0177-4fb2-b110-e3a6911e48e3', true),  -- Scena Zadužbina [event_venue]: bio asks to reserve | bio "Nova pozorišna scena "Zadužbina" , Simina 18. Rezervacije i informacije: 061/11-38-180"
  ('3fe88778-c595-4d92-862b-8fe9928216d0', true),  -- Shakó Lounge Bar | Belgrade [bar]: a regular post/event says how to reserve | post/event "special compliment from us See you on October 31st🔮 Table reservations via DM"
  ('6441a424-d6f8-402c-8aff-56e7857ea0b6', true),  -- Shootiranje Novi Beograd [bar]: bio asks to reserve | bio "hot bar na Novom Beogradu Uto–čet 22–02:30 · pet–ned do 03h Rezervacije 👇"
  ('748bbb89-fbc3-45bb-9d07-77e74cbfe43a', true),  -- Shootiranje NS [bar]: a regular post/event says how to reserve | post/event "🎧 DJ Kosta 📍 Ilije Ognjanovića 9, Novi Sad 📲 Kuckaj u DM za rezervaciju odmah!"
  ('f3d51e58-c621-4fdf-84d6-5e96257d1cd1', true),  -- Sindikat [bar]: bio asks to reserve | bio "- Radno vreme kluba od 23 h do 3:30.Age limit 21+ 📞pozovi i rezerviši: +381669000666"
  ('a45828a6-6336-457b-bafd-cf4f121545b9', true),  -- Sinnerman Jazz Club [bar]: a regular post/event says how to reserve | post/event "deljak 21.12. 19:00 Razgovori sa Radinom Sinnerman Beograd. Rezervacije u DM Gošća MILA ALEČKOVIĆ S…"
  ('4603d99d-b4a7-4230-8569-4337153508a0', true),  -- snap - local billiard & bar [bar]: bio asks to reserve | bio "snap — billiard. drinks. friends. daily 16-24 🎱 reserve in Direct"
  ('bba0ff9b-c2eb-408a-a9dc-b288798ba0f6', true),  -- Soul Society [event_venue]: 2+ regular posts/events ask to reserve | post/event "Fat Larry’s Band, Luther... *Ostalo je jako malo mesta za rezervacije Subota, 26. decembar | 22:30…"
  ('a68afccc-18ef-4847-9763-701349af6e92', true),  -- Spell Bar [bar]: a regular post/event says how to reserve | post/event "eban smisao. Vidimo se u Spell-u, ovog puta za Barič! 🤍 📩 Rezervacije u DM-u."
  ('abc78f34-a1ee-4a51-9fd4-45a477db9b08', true),  -- Spički “šibice”| Hookah in Belgrade [bar]: bio asks to reserve | bio "ning, and a secret room 🕒 Mon-Sun: 12-00 | Fri-Sut: 12-01 🔥 Booking and Delivery 👇🏻"
  ('16fd2408-93ce-4a1c-9b40-b0623a3b1766', true),  -- Stand Up Ben Akiba [event_venue]: bio asks to reserve | bio "Stand Up Comedy at its best 📍Braće Krsmanović 6, Beograd 📲 Reservation: +381 60 30 60 131 (Broj za…"
  ('743b603a-b045-40df-b4a1-8b0f87d46069', true),  -- T6 Belgrade [bar]: bio asks to reserve | bio "Pon - Čet → 08-00 Pet → 08-01 Sub → 17-01 Ned → 16-00 Rezervacije:"
  ('d345c127-ce37-4926-9a53-be7c7094b777', true),  -- T6 Limited [event_venue]: a regular post/event says how to reserve | post/event "ine da svaki vaš važan trenutak dobije posebnu atmosferu.🌟 BOOKING:+381 65 9559 905"
  ('46c73a28-255f-4e52-a4b6-e3c0f7611d05', true),  -- Takovska 17 [event_venue]: 2+ regular posts/events ask to reserve | post/event "боље завршити позоришну сезону? Премијером нове представе! Резервишите карту, линк је у опису профи…"
  ('de256829-3d39-4066-be32-327d67b2abb3', true),  -- Teatar Levo [event_venue]: bio asks to reserve | bio "round teatar. Ali stvarno. Teatar Levo AKUD Ivo Lola Ribar INFO&REZERVACIJE 0642371417 🎭Škola glume…"
  ('02d35db3-6949-46b8-80e8-90da6575fe85', true),  -- TEATAR ULICA [event_venue]: a regular post/event says how to reserve | post/event "a | Južni Bulevar 103 Broj mesta je ograničen, javite se za rezervacije."
  ('f1e96a8c-c28b-436a-a0af-2b8b7cf2043e', true),  -- Teatar Vuk [event_venue]: bio asks to reserve | bio "☎️ Biletarnica: 060/ 24-24-860 Rezervacije pozivom na broj biletarnice, Viber ili what's app."
  ('519e5b04-b42e-43ec-9ea4-5ce8f94ec283', true),  -- Teatroteka [event_venue]: bio asks to reserve | bio "🎭 Mesto ukusa i tradicije od 2009. Gospodar Jevremova 19 📞 Rezervacije: [063272095] [0638601961]"
  ('17bfaeb8-8f0a-4913-aabb-dd49a08fc7fa', true),  -- Temple Bar [bar]: a regular post/event says how to reserve | post/event "k, 24.07. 🕖 19:00h 🎧 DJ TILESSI 📍 Temple Bar, Novi Beograd Rezervacije putem DM"
  ('0dd147de-01b4-46c7-ae7a-d804aae6a561', true),  -- Tennis Club Senjak [event_venue]: bio asks to reserve | bio "Game, Set, Match! 🎾 Bookings: 🎾 +381 62 308 498 🎾 <email> Pool Bar🏖🍹🍍 Belgrade,Senjak,Simićeva 5a."
  ('db8d95fa-5128-4a89-a8c8-dea9d9b49588', true),  -- Tezga bar restoran [bar]: bio asks to reserve | bio "☎️ 0114075012 NED-ČET 09-00 PET-SUB 09-01 Pet friendly 🐸 Rezervišite online ⬇️"
  ('98d77ef7-b9b2-4a0a-b7a3-7d72b5893273', true),  -- Tok bar [bar]: bio asks to reserve | bio "Četvrtak 09:00- 00:00 Petak - Subota 09:00 - 02:00 📞 Rezervacije +381640071361 21+ Kraljevića Marka…"
  ('fb6a4080-a918-4d6c-8d8f-433debed4d53', true),  -- Tramvaj Pub [bar]: bio asks to reserve | bio "oručak 08–12h · Svirke uživo 📍 Ruzveltova 2, Vukov spomenik Rezervacije: DM ili 065 8726 825"
  ('7509c888-b7ac-4274-8d09-9f8e43bd4d4c', true),  -- UK Parobrod [event_venue]: a regular post/event says how to reserve | post/event "ић, Јасна Жалица, Тони Михајловски Цена улазнице: 250 рсд Резервације и информације на број 011 41…"
  ('ba26e628-b5d0-4823-aa03-88f7d2094161', true),  -- UMAMI | Cocktail bar [bar]: bio asks to reserve | bio "on: closed | Tue: 16-23h •Wed-Sat: 17h-02h | Sun: 18h-02h ☎️Booking DM | +381 63 1611 557"
  ('e4c89cd6-6a5d-45bf-ab49-85f08fbf67df', true),  -- Veslački klub Beograd [event_venue]: bio asks to reserve | bio "Where waves carry the bass ☎️ Booking: +381 69 8300 770 🗓️ Wed-Thu-Fri-Sat-Sun ⏰ Working hours: 22-…"
  ('baebbbfd-71d8-4451-8e5a-f0e86519151c', true),  -- Večernja scena Radović [event_venue]: bio asks to reserve | bio "🎫Informacije i rezervacije: +381 11 7858 440 <email> @malopozoriste1948"
  ('b3ba0318-e5e8-4bbb-a2b6-a3df059f1da4', true),  -- Vilidž bar [bar]: bio asks to reserve | bio "🕝 Open daily 09:00 - 01:00 Reservations & Info 📞 0652749604 📩 DM"
  ('3bcc5914-88d4-4cf0-a25d-9e1b2ea75822', true),  -- Villa Maska [bar]: bio asks to reserve | bio "different? Exotic place in Belgrade🐆 Bar & Restaurant 🥗🥂 Reservations +381 62 221 873."
  ('6598709c-0d61-4e38-b0b9-62ca1360c8ea', true),  -- Wine Bar & Shop Quinta [bar]: bio asks to reserve | bio "beogradska oaza pažljivo biranih vina Portugala🇵🇹♥️ Rezervacije📞 0114506424 uživo muzika sredom i č…"
  ('4e51340b-ef01-44f8-8969-a046023b5a95', true),  -- Witch Bar [bar]: bio asks to reserve | bio "Otkrij magiju naših koktela! 🍸 Rezervacije: +381614166641📱 Pariska 13, Beograd📍 Radno vreme: Nedelj…"
  ('21772e62-2adf-4109-99ab-85eb897f1a22', true),  -- X.O Belgrade [bar]: a regular post/event says how to reserve | post/event "evanje iz sveg glasa i provod do jutra! 🥂 📍 Sarajevska 26 📞 Rezervacije: +381 69 208 08 08 Jedna no…"
  ('15cb77aa-f3b8-4170-940d-b07a5acf96ce', true),  -- ZAPPA BAR [bar]: bio asks to reserve | bio "Kralja Petra 41👑 Beograd🎯 Rezervacije na +381645656477"
  ('0d0b6c09-3f64-40a8-b236-944c123da317', true),  -- Zendwich [bar]: a regular post/event says how to reserve | post/event "28.11 | Saturday | 20h 📍 Zendwich, Cetinjska 15 DM us to reserve your table! ☎️ 063 1923 399"
  ('fcac9f85-4f13-4372-b1a2-d5953322d0f7', true),  -- Zmajeva Krigla [bar]: bio asks to reserve | bio "🍺🥂🍹☕️🎸🎤🎯 📍Naselje Vojvode Vlahovića ☎️ +381 65 444 69 50 - info i rezervacije ⏳️ pon-čet, ned 09:00…"
  ('5e0d9d7e-298a-4b8c-bd46-b79fdeb128ac', true),  -- zoomstudio.rs [bar]: bio asks to reserve | bio "nts• Weddings · Private Events · Photo Studio · Art Café ✉️ Bookings & inquiries ↓ - Dm"
  ('a3a3a014-4c60-42b0-abbc-5cee55daab20', true),  -- Čin Čin — experience the art of drink [bar]: bio asks to reserve | bio "gossips mon - closed tue-thu, sun 18-00 fri-sat 18-01 DM to book a table 💌 +381 61 1428 646 collabo…"
  ('b73363ea-e28a-413d-8964-162324ec3226', true),  -- Đura Bar [bar]: a regular post/event says how to reserve | post/event "etak uz Zabeat Band i subotnji matinée uz DJ Pavlov-a. Sve info i rezervacije: 064 910 86 28. 🤗"
  ('f0cafb2b-f2a0-45c5-8112-8cbf911eac50', true),  -- Ананаса три [event_venue]: a regular post/event says how to reserve | post/event "У АНАНАСИ ТРИ** 📍 Влајковићева 4, Стари град, Београд 📩 **РЕЗЕРВАЦИЈЕ У DM!** Поведите другарице, с…"
  ('7bb0b8bb-b27c-4188-a32e-64f0c0c2224a', true),  -- Антикафе «Приди в себя» [event_venue]: bio asks to reserve | bio "курсы | НРИ Вход — 500 rsd 🕰️ пн-пт 15 — 23, сб-вс 11 — 23 Бронируй стол👇"
  ('7aa5d43e-26c7-4fdc-8e78-be6a82a6ef5a', true),  -- Кафетерија® [cafe]: its description asks to reserve
  ('b02ce69a-45a1-4c82-8222-17d1ccfa7886', true),  -- 𝐅𝐞𝐥𝐢𝐜𝐢𝐭à [cafe]: a regular post/event says how to reserve | post/event "poruku u DM i stiže ti kompletna ponuda sa svim detaljima. Rezerviši svoj datum na vreme! 📥💬"
  ('e5f6ae3e-2e6a-44d3-a739-3925f50dcecc', true),  -- 𝐓𝐫𝐚𝐧𝐳𝐢𝐭 Bar [bar]: bio asks to reserve | bio "best bar in Belgrade ✨ 🕚 23:00-04:00 ☎️ 0653522252 Link za rezervacije ispod 👇🏻"
  ('c26a605b-ea10-4d2e-87ed-75d37223b948', true),  -- 📍 Board Game Stop 🎲 [bar]: a regular post/event says how to reserve | post/event "četvrtak: 09h–00h 🔹 Petak – nedelja: 09h–01h ☎️ Telefon za rezervacije: 0649441420 📍 Adresa: Palmir…"
  ('3d5cae8a-2393-4f0b-8ff3-3aa7950218dc', false),  -- Diverzija Galerija [restaurant]: bio and recent posts never mention reservations
  ('49a57a2d-e4d7-4604-ad7e-10ca1b81b73c', false),  -- 20_44.nightclub [club]: bio and recent posts never mention reservations
  ('544ebedb-8097-4537-9d1c-a0d4cb17db40', false),  -- After [club]: bio and recent posts never mention reservations
  ('948cfe9e-664b-449b-b8cf-c41140009763', false),  -- Aleksandar club Ski staza [club]: bio and recent posts never mention reservations
  ('4ef4d3e6-95d3-404e-90d2-01be452da221', false),  -- BARAKA BAŠTA [club]: only New Year's Eve posts/events ask to reserve | nye "Nova godina je sve bliže, a u Baraci slavimo u dve smene!🥂 REZERVIŠI SVOJE MESTO NA VREME! 📞 +38165…"
  ('7b7d1a85-166e-4fc5-a47a-0a60609b0925', false),  -- Barutana Beograd [club]: bio and recent posts never mention reservations
  ('330985c8-98ff-40a6-b90f-0247f0fccc52', false),  -- Beton Club & Event Center [club]: only New Year's Eve posts/events ask to reserve | nye ". 📍 Klub Beton, Beton hala 🗓️ Petak | 25. decembar | 22h 📞 Rezervacije DM / +381638353253"
  ('8f0f6c34-6ff4-49d7-944e-3f8646b0ba4e', false),  -- Bistro Jazz Cafe [restaurant]: only New Year's Eve posts/events ask to reserve | nye "e 🕘 Početak u 21h 🎟️ Ulaz 25€ po osobi 📍 Jazz Restaurant 📞 Rezervacije: 069 755-933 Dočekajte Novu…"
  ('5d8075db-b399-4f63-84de-b37a27419c65', false),  -- BOM | 🇰🇷 Korejska i 🇯🇵 Japanska kuhinja [restaurant]: bio and recent posts never mention reservations
  ('67ba4d63-5516-4fec-98f6-20523fa936b4', false),  -- Club de X, Experts in Your Best Days [club]: bio and recent posts never mention reservations
  ('3121cb27-3fc6-432c-be22-de15b6c74cd0', false),  -- denada bistro & cafe [restaurant]: bio and recent posts never mention reservations
  ('e5078848-d4da-4ce2-91e3-4cba29563216', false),  -- Dokolica Bistro Vračar [restaurant]: bio and recent posts never mention reservations
  ('1b88bf39-9309-4933-b6cb-df7e1b3aa236', false),  -- Dolcino Dorćol [restaurant]: only New Year's Eve posts/events ask to reserve | nye "Dođite da zajedno nazdravimo poslednjem danu u godini! ✨ Rezervacije na broj +381 11 4077 509 #dolc…"
  ('4cf9369e-d0d6-428b-875e-f3155700aa0c', false),  -- Drugstore Belgrade [club]: bio and recent posts never mention reservations
  ('1d14bdf8-dbea-4890-8d62-15b27cc8bee1', false),  -- Figo [restaurant]: bio and recent posts never mention reservations
  ('88a7ed62-9110-419d-8d22-05101d061dc5', false),  -- Hangar [club]: bio and recent posts never mention reservations
  ('00a5563a-3415-4606-bb30-8e6a8d9d99b7', false),  -- Homa Bistrot [restaurant]: bio and recent posts never mention reservations
  ('35575c4d-a30f-4583-8854-d768f462055a', false),  -- HOMA CENTRAL Bistrot [restaurant]: bio and recent posts never mention reservations
  ('c7cb709e-db79-4d76-b8da-dc659dec7d06', false),  -- In Smoke We Trust BBQ [restaurant]: bio and recent posts never mention reservations
  ('8ff07393-efb7-4f2c-86b9-71cf522a351b', false),  -- Jedno Mesto [restaurant]: bio and recent posts never mention reservations
  ('525d8aee-4ce0-4fe1-aac2-399590d5b459', false),  -- Karmakoma Club [club]: bio and recent posts never mention reservations
  ('c34977a1-6c8f-4c10-85b6-4ed3540fdbb3', false),  -- Klub Fest [club]: only New Year's Eve posts/events ask to reserve | nye "et.rs servisa. https://app.bilet.rs/show/606 📞Informacije i rezervacije stolova 063 700 81 50"
  ('7582f9e7-23cc-43d7-bfd5-ddf4d578edae', false),  -- Klub Studenata Tehnike KST [club]: bio and recent posts never mention reservations
  ('ed86ac26-cc56-4026-b59a-9f7bdf6e407f', false),  -- Klub UNDER [club]: bio and recent posts never mention reservations
  ('6aa3d544-1743-462d-a7fc-2cc16b09df29', false),  -- Konoba Akustik [tavern]: bio and recent posts never mention reservations
  ('bc4a374d-945e-4192-9081-8cfc9ae30280', false),  -- Kran [club]: bio and recent posts never mention reservations
  ('2628d17f-2d4c-4fa3-ad89-743ab3f25919', false),  -- Maslina Restoran [restaurant]: bio and recent posts never mention reservations
  ('50ed96de-9727-4ccb-9b36-72da351cd64e', false),  -- Minival [club]: bio and recent posts never mention reservations
  ('86a858d0-52f8-40e2-a5b3-6b02b51e283a', false),  -- Nixon Concept Store [club]: bio and recent posts never mention reservations
  ('3a857d3e-0485-4887-ae5b-116fde461695', false),  -- Nota Restoran [restaurant]: only New Year's Eve posts/events ask to reserve | nye "konzumacija hrane i pića, kao i obezbeđeno parking mesto. Rezervacije: +381 66 530 50 50 |📍 Grčića…"
  ('23c595ab-f735-4438-a58b-999151900cf3', false),  -- Ona Moja [club]: bio and recent posts never mention reservations
  ('381ce6de-234e-4934-8f79-db5823451e27', false),  -- Para klub Beograd [club]: bio and recent posts never mention reservations
  ('8ef2c78f-5be0-4e98-a290-690f2e78aa2b', false),  -- Pop Quart [club]: posts/events say no reservations | "a žurku karte će koštati 800 RSD zato ih NABAVITE NA VREME! Rezervacije nisu obavezne a ako želite…"
  ('6ba6bd7c-4cc1-4493-a66b-ce2565d1a8ae', false),  -- PRETOP bread&schwein&champagne [restaurant]: bio and recent posts never mention reservations
  ('e3e9dbb4-8a64-4c01-b08c-07348dbfa880', false),  -- Restoran ,,Reka'' Zemun [restaurant]: bio and recent posts never mention reservations
  ('d84ed533-4361-4586-a7d8-8fb5333850fc', false),  -- Restoran Julijana [restaurant]: bio and recent posts never mention reservations
  ('2a8e2387-ab4c-4610-a9ce-f46de33d1b64', false),  -- RESTORAN KORA [restaurant]: bio and recent posts never mention reservations
  ('1490c5af-8546-4f98-ae1d-dbed1773090b', false),  -- Restoran Opera [restaurant]: bio and recent posts never mention reservations
  ('fb3b9714-4079-49bd-80bf-a7b189532fd5', false),  -- Restoran Time Out [restaurant]: only New Year's Eve posts/events ask to reserve | nye "dan — obezbedite svoj sto odmah dok još ima slobodnih! 👇 📞 Rezervacije: 069/755-933 | 065/366-3666"
  ('515fd880-9645-4ece-836d-9096230218af', false),  -- Restoran TRI [restaurant]: only New Year's Eve posts/events ask to reserve | nye "Ulaz je slobodan Muziku pusta DJ Mandini Napravite svoju rezervaciju na vreme 0653332543"
  ('470801f7-0d89-4ffe-839b-739ff46e264e', false),  -- Ruke [club]: bio says no reservations | "🚫 NO RESERVATIONS Wedn - Thurs 10h- 00h Fri 10 - 02h Sat 10 - 02h Sun 10 - 00h"
  ('b464c949-4267-41a2-b881-d0ddef7262d6', false),  -- SkyLounge Belgrade [restaurant]: only New Year's Eve posts/events ask to reserve | nye "rty. 31.12.2026 | 15:30–19:00 SkyLounge | Hilton Belgrade Reservations required."
  ('a50e68aa-1940-4e73-9591-35b3671de370', false),  -- Strogi Centar [club]: bio and recent posts never mention reservations
  ('01785d42-1fe7-4c74-8b87-39324a978b46', false),  -- The Knight Club [club]: bio and recent posts never mention reservations
  ('3b3d2a0d-1c8b-4996-a94f-1d62b85152a0', false),  -- Tilt club 🇷🇸 [club]: bio and recent posts never mention reservations
  ('b3aed61b-0be3-42dc-a6d3-9e0209d6d655', false),  -- Vrtoglavica [club]: bio and recent posts never mention reservations
  ('950ccea5-4a55-466c-bc04-f6ac6fe8c8b0', false)  -- ČISTILIŠTE [club]: only New Year's Eve posts/events ask to reserve | nye "do 18h. Do kraja nedelje stižu i online. Javite se brzo za rezervaciju jer je mesta sve manje! BAIL…"
) AS f(id, requires)
WHERE v.id = f.id::uuid
  AND v.scraper IS NOT NULL
  AND v.requires_reservation IS DISTINCT FROM f.requires;

UPDATE public.venue_contacts AS c
SET phone_number = COALESCE(f.new_phone, c.phone_number),
    is_instagram = substr(f.new_flags, 1, 1) = '1',
    is_phone = substr(f.new_flags, 2, 1) = '1',
    is_whatsapp = substr(f.new_flags, 3, 1) = '1',
    is_viber = substr(f.new_flags, 4, 1) = '1',
    is_sms = substr(f.new_flags, 5, 1) = '1',
    updated_at = now()
FROM (VALUES
  ('48b6248a-c268-4715-a957-a5069ec9f710', '+38163270650', '11000', '01000', '+38163270650'),  -- Bistro La Vue: call | post/event "ak, 10. decembar 📍 Bistro La Vue – Ilije Garašanina 26–28 📞 Rezervacije: 063 8230 339 | 063 270 650…"
  ('6290b070-e067-4ff7-98e0-16b040c55efc', '', '10000', '01000', '+381641516102'),  -- 22:00: call | bio "SATURDAY 22:00 - 03:00 • KRALJICE MARIJE 1, BELGRADE • INFO&RESERVATIONS: +381 64 1516102"
  ('4454bd9b-13b6-469e-bed6-94bd29c4546f', '', '10000', '01000', '+381638150028'),  -- AGAPE POOL & LOUNGE: call | post/event ": @luka.stojilkovic_lustt 📍 Radio Far, Mire Alečković 4A 📞 Rezervacije i informacije: +381 63 815 0…"
  ('0f75dadb-7b07-4aad-a603-9ab5c3501dcd', '', '10000', '11000', '+381601413149'),  -- AK Spot: instagram+call | post/event "ot new season is on! Whenever the weather’s nice, come by, book your tables through the app, and en…"
  ('ab0fb5b6-c24f-4876-adb6-f158c3000085', '+381113286637', '11000', '01000', '+381606600600'),  -- Ambar Belgrade: call | link reservations and menu: ontopo.com/ambar
  ('6aec07e2-e181-4f93-93be-2b26f6b6f891', '', '10000', '11000', '+381694077364'),  -- Azbuka: instagram+call | bio "Од A до Ш 🥂😎🍔🎶☕ #azbuka Pet friendly🦒 Инфо и резервације / Info i rezervacije: 069/4077-364"
  ('e4978112-c60c-474b-8dd3-c62cc034c626', '+381112626444', '11000', '01000', '+381112626444'),  -- Bar Central: call | bio "Bar 👉🏻Headquarters of Bartenders Association of Serbia For reservations: +381112626444 +381603626445"
  ('0b1b2145-35a0-4dfe-abd8-8ec67d7f27e0', '', '10000', '01000', '+381654700600'),  -- Baraka klub: call | post/event "Decembar znači VIŠE BARAKE 🥂 Ostavite svoju rezervaciju na vreme! 📞 +381654700600 📍Karađorđeva 13 #…"
  ('1b419db0-4a3f-4549-935c-612f50739767', '+381604466039', '11000', '01000', '+381606354466'),  -- Barrel House Belgrade: call | link www.eventlin.com/v/Barrel-House
  ('43fafe15-31e0-4c1e-b39b-8a26b290eb32', '', '10000', '11000', '+381601415156'),  -- BARŽA: instagram+call | post/event "aganog druženja u pevanje sa celom ekipom. Okupi društvo i rezerviši sto na vreme. 📍 Savski nasip 4…"
  ('40277ad1-6557-4eeb-9d1d-ebcc40d65936', '', '10000', '11000', '+381631111211'),  -- Beatrice: instagram+call | bio "arden at The Bristol Hotel · A timeless dining experience · Booking: +381631111211 Dress code: Eleg…"
  ('340c432e-4bce-475e-9ec1-4dc0e627709f', '', '10000', '11000', '+381645190465'),  -- Beercuz bar: instagram+call | post/event "Vidimo se u petak💚 Rezervacije DM ili na 0645190465💚"
  ('0070e66b-ecd3-4ad4-b89e-d27dcdca08ba', '', '10000', '01000', '+381643498314'),  -- Belvi: call | bio "Kraft pivo i burgeri 🍻🍔 Rezervacije: 0643498314 Radno vreme: 12-00h | petak i subota do 01h Radno v…"
  ('9b436c03-88f2-47f0-81d0-1453ee975d6c', '+381603060131', '11000', '01001', '+381603060131'),  -- Ben Akiba: call+sms | bio "andup, Art... Belgrade clubbing at its best. 💎 Age limit 23 Reservation SMS: 📞 060 30 60 131 (13h d…"
  ('e1854086-4027-4a05-8359-5bf59d0a45df', '', '10000', '01000', '+381645656477'),  -- Bife Ipče: call | bio "Gastro - Folkoteka Uzun Mirkova 7 Beograd Rezervacije 0645656477 Kuhinja od 13h do 22h"
  ('ecc99477-5d4e-49e8-8044-1331dd7de387', '', '10000', '01000', '+381653000073'),  -- Bigz 011: call | link Reserve a table: eventl.in/yQLA5Mq67K
  ('b8995db2-7346-4caa-a905-a2896f2ec366', '', '10000', '01000', '+381654444477'),  -- Bikini by Hyde Hill: call | bio "Pool and lounge bar at @hotelhydehill Rezervacije su obavezne. Reservation is mandatory. Kosmaj, Se…"
  ('6931b249-9bbc-44ec-ab47-8e151cf7960f', '', '10000', '01000', '+381601525924'),  -- Bilijar klub Mezz: call | bio "RASSON bilijar stolova 🎯5 Magic dart 5 pikado aparata ☎️Rezervacije: +381 0601525924 📍Nalazimo se p…"
  ('760086f7-dfd0-4a0c-87c9-31d15d67ca82', '+38169777989', '11000', '01000', '+38169777989'),  -- Bistro Mali Pijac: call | bio "t 10:00 - 00:00 Pet - Sub : 10:00 - 01:00 Ned: Zatvoreno 👇🏻 Reservations ☎️ +38169777989"
  ('fb74bab1-f428-4e56-a1e0-dd5e8c7562c5', '', '10000', '01000', '+381653402020'),  -- Bistro Trandafilovic: call | bio "Резервације: ☎️ тел: 0653402020 📍Београд- Угао Мутапове и Макензијеве. Радно време од 08-00 часова…"
  ('79fc643f-c5dc-4786-9603-3385b19f796c', '+38163594294', '11000', '01000', '+38163594294'),  -- Bitef Art Cafe: call | post/event "e for the dinner. Stay for the party. ensō × BitefArtCafe Reservations: +381 63 594 924 📍Mitropolit…"
  ('fa12d694-4629-48b6-bda0-916ac8139938', '', '10000', '01000', '+381698992400'),  -- Bitef teatar: call | bio "Hrabar, istraživački, eksperimentalan. Rezervacije: 📩<email> 📲0698992400 Online ulaznice ⤵️"
  ('d67c2c5a-8f39-4146-be14-80b91b1aa548', '+381658445425', '11000', '01000', '+381658445425'),  -- Black George: call | post/event "odinu privodimo kraju u dobrom ritmu! 🍻 Vidimo se od 21h! Rezervacije: 📞 011 218 4366 📞 065 844 542…"
  ('02241975-fbb5-4523-9a19-1a1083f5556e', '', '10000', '01000', '+381649204008'),  -- Block Bar: call | post/event "bili smo poziv... koji se ne odbija 📞🤙🏼 Rezervišite na vreme!😍 #blockbar #novibeograd"
  ('9d7d2367-f2d5-4f90-89d8-5d80528d0562', '', '10000', '01000', '+381113446770'),  -- Botako: call | bio "Autentična beogradska pizza 🍕❤️ Naručite online ili rezervišite sto 👇🏻 ☎️+ 381 11 344 67 70 📞+ 381…"
  ('ac726973-f96d-4e43-ae8a-513be41927c1', '+381601111311', '11000', '01000', '+381601111311'),  -- Bottega Galerija: call | bio "casual elegant Sun–Thu: 10:00–00:00 Fri–Sat: 10:00–01:00 📞 Reservations: +381 60 11 11 311"
  ('7a50e6bd-7437-4c5e-a2b1-907b1652dfd6', '', '10000', '01000', '+381603130317'),  -- Boutique Trojka: call | post/event "pevaju uglas i energiju koja ne jenjava do kasno u noć! 🎶🕺 Rezervišite svoje mesto u Boutique Trojc…"
  ('8aeccb4a-cedf-404c-8b9d-f092a7c1fb38', '+381698300777', '11000', '01000', '+381698300777'),  -- Brankow Club: call | bio "#BRANKOW Thursday-Saturday🔥 Info/Booking: +381 69 8300 777"
  ('d6d25888-04bd-447d-bea9-a407f5373c9e', '+38162562751', '11000', '01000', '+38162562751'),  -- Cafe Lavash: call | bio "Radno vreme: Pet-sub: 21:00–03:00 Booking 062 562 751"
  ('8eeaa924-173d-4efa-a213-c42138beeaf7', '', '10000', '11000', '+381631111929'),  -- Cajger Bar: instagram+call | bio "Cajger Bar - @gastrosor.rs 🔥🍹 Live Music, DJ💃🏼🎸 Info/Rez: +381 63 1111 929 ili DM☎️📩 Pon-Uto: 16-00…"
  ('75672d60-c58c-4eac-9cbc-d0f660505b1f', '+381603654030', '11000', '01000', '+381603654030'),  -- Cantina de Frida: call | link Rezervacije: w.eventlin.com/Restoran-Cantina-de-Frida?merchant=13305
  ('a8b7c723-6f89-4206-b330-f74e00520efc', '', '10000', '01000', '+381649939600'),  -- champions_beograd: call | bio "r | Pikado 🎯 📍 Centar Beograda 🔥 Ekipa • Zabava • Turniri 📞 Rezervacije: +381 64 99 39 600"
  ('1d693f95-4881-44d3-a3c8-22953a6a1dc1', '', '10000', '11000', '+381606776776'),  -- Chéri Restaurant & Bar: instagram+call | post/event "go što pitate. I vi, bez kojih ništa od ovoga nema smisla. Rezervacije putem linka u opisu profila…"
  ('432243ee-9d4b-430d-864d-321df5d8e090', '', '10000', '01000', '+381114078641'),  -- Cigla & Krigla Pub: call | bio "Dalmatinska 44, Beograd REZ: 011/4078-641 ▪️radnim danima: 12:00-01:00 ▪️subotom: 14:00-01:00 ▪️ned…"
  ('327cf0c3-dc9c-4903-9881-6a2821ae5bc5', '', '10000', '01000', '+381649204008'),  -- Club Filijala: call | post/event "– spremni za još jednu Filijalu? 👀 📍 BLOCK BAR, Radnički 📞 Info & rezervacije: 064 920 4008"
  ('88347390-f0ab-446d-8031-a62378dce1b1', '', '10000', '01000', '+381117242303'),  -- Club Svetskih Putnika: call | bio "Federal Association Of Globe Trotters Belgrade Since : 1999 Rezervacija 0117242303"
  ('8990619d-944a-48fb-814d-28c3061a1e95', '', '10000', '01000', '+381603199881'),  -- Cocktail Bar & Tattoo studio: call | bio "ri-Sat 10-01 Sun 10-00 📍 Novi Dorćol, Venizelosova 29T ☎️ Reservations: 060 31 99 881"
  ('90e4dcec-a4eb-4e4a-b816-b20e263a4c39', '', '10000', '01000', '+381113610270'),  -- CZKD Beograd: call | post/event "broja mesta, za ulaz na CZKD pozorišni program potrebna je rezervacija: e-mailom na <email> ili poz…"
  ('9a053f7b-63f1-4f11-b7d3-5cdd4c4357bf', '', '10000', '01000', '+381652121227'),  -- DiveBar: call | post/event "rativni događaji: organizuj ih u prostoru koji se pamti. 📞 Rezervacije: +381 65 2121 227 DIVE BAR |…"
  ('b6cc22f1-d8b8-40b1-978e-708b5030f88f', '', '10000', '11000', '+381652049696'),  -- Dobrila Splav: instagram+call | post/event "mbarske dane za vožnju brodom iz Dobrila Marine! 🌊🛖🌊🚤🌊 Info/rezervacije DM ili na 069 2873623📞"
  ('eb72a038-d220-40cd-914a-5da2fd93e11b', '+381642071111', '11100', '01000', '+381642071111'),  -- Dolly Bell: call | bio "rativne proslave i nezaboravne evente. ✨ +381 64 207 1111 Rezervacije👇"
  ('e1c06a55-97d1-4b9f-800d-fbe46ce3e16c', '+381666454645', '11000', '01000', '+381666454645'),  -- Dorćoleta: call | post/event "loga da znate gde ćete biti. ✨ 📍 Dorćoleta, Dobračina 76 📲 Rezervacije: +381 66 6454 645 🔞 Age limi…"
  ('70b844e4-f7a4-4615-b456-9a438237dbac', '', '10000', '01000', '+381691122376'),  -- Dragoljub New Balkan Cuisine: call | bio "Welcome to Dragoljub. Reservations and more via the link below. 🍽️🍀"
  ('57cdd91d-45fa-47f5-91ae-1c8f9d03b4eb', '', '10000', '11000', '+381659990885'),  -- Dub Gastro Pub: instagram+call | bio "Fine cousine, drinks & entertainment Info i rezervacije: DM ili 0659990885 @dub.dock @dub.river.hub"
  ('0d0a5a86-4566-4457-84bc-616cae7b8721', '+381637044004', '11000', '01000', '+381637044004'),  -- Dva Jelena: call | bio "Budite deo istorije ⭐️ 🛎 Rezervacije: 063 70 44 004 Tehnička podrška: @laptopcentar_rs"
  ('a8b8f1af-7027-42a9-8dae-f05234a1c463', '', '10000', '11000', '+3816312521220'),  -- Echelon: instagram+call | bio "The first Afro Club in Belgrade Reservations : 0631252122 / 064 478 3557 : dm @echelon.rs"
  ('f24361c7-0c2e-438c-b3f9-1601adf53d6b', '', '10000', '11000', '+381692377234'),  -- EDEN EDEN: instagram+call | post/event "više od mesta, osećaj koji se pamti. ✨ 📩 Za informacije i rezervacije pošaljite nam poruku u DM ili…"
  ('c81f28f8-cced-4c42-af94-5f112fa5c81c', '', '10000', '01000', '+38163594924'),  -- Enso restoran Beograd: call | link Book a table: ontopo.com/enso
  ('5285831a-22ec-40a3-9fee-ed2b5cf704ac', '', '10000', '01110', '+38166218433'),  -- FARO: call+whatsapp+viber | bio "📍Vračar. Beograd. Srbija. Rezervacije su isključivo putem telefona: ☎️ +381 66 218 433 📲 Viber, Wha…"
  ('07acf211-487b-4810-aad2-cddc350ba13c', '', '10000', '01000', '+381692424244'),  -- FILTER: call | bio "Coffee and Food studio ☕️🥐🥙🍔🍳 Rezervacije na ☎️069/2424244 Radno vreme : 08-24"
  ('b326835a-1cf5-42f1-995f-c19f45ebaa7e', '', '10000', '01000', '+381628002020'),  -- Freestyler: call | post/event "r one more song. 🔊 📍 Freestyler Winter Stage, Beton Hala 📲 Book your table for next weekend at +381…"
  ('30829085-25b2-477c-b97a-688e169de47e', '', '10000', '01000', '+381628002020'),  -- Freestyler Winterstage: call | post/event "r one more song. 🔊 📍 Freestyler Winter Stage, Beton Hala 📲 Book your table for next weekend at +381…"
  ('4efef2c2-dd8e-4fe5-b3d9-ad4058497dcf', '+381637363364', '11000', '01110', '+381637363364'),  -- Galerie La Petite: call+whatsapp+viber | post/event "rie La Petite – rođenja, krštenja i rođendani sa stilom 🥂 — Rezervacije (Viber/WhatsApp): +381 63 7…"
  ('6079bd4c-abd2-42da-9af1-e98fa9ddecee', '', '10000', '11000', '+381631111929'),  -- Gastroшor: instagram+call | post/event "trošor 🎵 MILOSH all nighter 🗓️SUBOTA | 19.12. | 21h - 02h ☎️Booking DM | | +381 63 740 7523 💋Dress…"
  ('4a280037-26cc-4500-9854-dac3b85df3f2', '+381669000666', '11000', '01000', '+381669000666'),  -- Gatsby: call | bio "Info & reservation +381 69 2220051"
  ('109a5f18-5310-4f7c-b5e9-be79f54ea36f', '', '10000', '01000', '+381668866633'),  -- Ginger: call | post/event "če muzike devedesetih @risk.jockey SUBOTA / @mmalina71 📱 Rezervacije : 066 88 666 33"
  ('049ae841-0783-49f3-9ef7-932b5997d8ef', '', '10000', '01000', '+381116185567'),  -- Giulia: call | bio "ja Shopping mall 🔸Level 0, Entrance A 📞 +381116185567 ⬇️⬇️Rezervišite sto⬇️⬇️"
  ('d0f99963-7059-4fb2-a439-43dd6033fe0d', '', '10000', '01000', '+38166324324'),  -- Gradska kafana: call | post/event ". decembar 🕙 Od 22h 📍 Vladimira Popovića bb, Novi Beograd 📞 Rezervacije: +381 66 324 324 Vidimo se…"
  ('41c098ca-9608-4988-aa38-2298a2927d2a', '+38166330900', '11000', '01000', '+38166330900'),  -- Gradska Pivnica Terazije: call | bio "GPT 🍺🍔🥩🥂🧀🍸🍻 REZERVIŠI STO NA LINKU👇 ⏰ Pon–Čet: 08–00h ⏰ Pet–Sub: 09–01h ⏰ Ned: 10–01h 📞 +3816633090…"
  ('b2eeff38-9583-4a58-8f9e-00d48f6e15f7', '+381604474685', '11000', '01000', '+381668475682'),  -- Green Mill Pub: call | bio "🍀Green Mill Pub 🕘Radno vreme: Pon-Sub: 09-01h Ned: 10-01h 📥Info & rezervacije: 📲+381 66 8475 682 📲+…"
  ('d8449145-225a-49a1-9a36-0c05e184eaba', '', '10000', '01000', '+38169663111'),  -- Gypsy Jazz club: call | bio "– Subota od 22h 🎉 Privatne proslave: Nedelja, Ponedeljak 📞 Rezervacije: 069 663 111 🚪 Ulaz pored iz…"
  ('b9277751-5b16-4d99-ab8a-0a29f6c28d23', '', '10000', '11000', '+381606002668'),  -- Hard Rock Cafe Belgrade: instagram+call | post/event "sic, holiday vibes, and an unforgettable Friday night out! Reservations via DM. 📍Republic Square 5…"
  ('dc286cb9-f50b-486b-848a-beb7599221ad', '', '10000', '01000', '+381668884028'),  -- Heritage Rooftop: call | bio "- 23h / Fri-Sat 10 - 00h 📍Mije Kovačeviča 7a 🚘 Free parking Rezervacije⬇️⬇️⬇️"
  ('57103190-6cd7-4173-99d4-2742bc1dd92a', '', '10000', '01000', '+38163310310'),  -- Hollywoodland Aqua Park ☀️: call | post/event "anturama! Radno vreme: 10h - 03h Noćno kupanje svakog dana! Rezervacije & Informacije: 063 310 310…"
  ('d1a4098d-8585-429d-8656-317418042e42', '', '10000', '01000', '+381654495555'),  -- Hype: call | post/event "& MBM behind the decks. From 23h. 📍 Hype, Karađorđeva 46 📲 Reservations: +381 65 4495 555"
  ('87eb3059-e321-4c64-bf16-3b54d15548d2', '', '10000', '01000', '+38162444202'),  -- irish pub crazy horse: call | bio "Pub & Restoran, sa najlepšom baštom u gradu 🍀 Info i Rez 📞+381 62 444 202 #irishpubcrazyhorse"
  ('da27c6fc-23a2-4943-ba23-abc26d479302', '', '10000', '01000', '+38169699042'),  -- Istok Not Istok: call | post/event "puta, a mi imamo zadovoljstvo da ih slušamo među prvima. 📞 Rezervacije i više informacija: +381 69…"
  ('2e1d6f1e-6eeb-4b80-8686-4b020bfcf6d3', '', '10000', '11000', '+381638499227'),  -- Jarbol Caffe & Bar: instagram+call | post/event "veče stvoreno za dobro raspoloženje. Okupite svoje društvo, rezervišite omiljeno mesto i uživajte u…"
  ('b4106d16-e83c-4c2d-9f2b-f10d61a1fef3', '', '10000', '01000', '+381654748106'),  -- Jazz bar Sinatra: call | bio "Telefon za rezervacije: ☎️ 065/4748106 Nice coffe, great wine and good beers :) Welcome! #jazzbarsi…"
  ('ce5e17b4-45b7-46f7-9968-f074fdf62fbe', '', '10000', '01000', '+381616353814'),  -- Jolly Roger Pub Belgrade: call | post/event "🎄🏴‍☠️ rezervisite svoje mesto na vreme 🎄🏴‍☠️ Jolly Roger pub & @triipocoveka 🎄🏴‍☠️ HO,HO,HO 🎅🧑‍🎄"
  ('ff2c7598-e407-4e3e-b046-d460e1baac29', '', '10000', '01000', '+38162700800'),  -- Josephine Cocktail Bar & Restaurant: call | bio "Mon–Thu · 12:00–00:00 Fri–Sat · 12:00–01:00 Sunday · Closed Reservations :+381 62 700 800 Age limit…"
  ('974112da-6d8a-4028-83e6-5c05a3216703', '', '10000', '01000', '+381600488842'),  -- Kafana Bajka Official: call | bio "Booking: 060/048-88-42"
  ('4731cf65-0001-4993-a749-bbaf19473dcd', '', '10000', '01000', '+381653158118'),  -- Kafana Brodarac: call | bio "Radno vreme 00:00 - 07:00h Svaki dan Telefon za rezervacije 065 3158 118"
  ('0d791e9f-3c3e-4614-a1d9-a0127ff2f849', '', '10000', '01000', '+381613080560'),  -- KAFANA BULEVAR: call | post/event "Delić atmosfere iz vaše omiljene kafane 🥂🔥 . . Rezervišite vaše mesto za idući vikend! ☎️ . . . #ka…"
  ('351b4313-f676-4540-af5d-5b849db52fe4', '', '10000', '01000', '+381692168828'),  -- Kafana Druga Kuca Gaucosi: call | bio "Rezervacije i informacije 0692168828"
  ('73ec7c52-a4b6-43c2-a485-eb5ccb282d45', '', '10000', '11000', '+381659977898'),  -- Kafana Druga Kuća: instagram+call | post/event "a prvom mestu😂🍹 📍 Druga Kuća – Karađorđeva 2, Beton hala 📞 Rezervacije: 065 99 77 898"
  ('2ea0d4fe-dc0a-4258-bd90-f26f659c8c55', '+381112401980', '11000', '01000', '+381112401980'),  -- Kafana Pavle Korčagin: call | post/event "3.00 uživo muzika- zabavlja vas Goran Banderas 🎶 Besplatne rezervacije: 011/2401-980 #pavlekorcagin…"
  ('60cdfca7-3c13-47db-af68-9b47d70a730c', '', '10000', '01000', '+381611631635'),  -- Kafana Pukni Zoro: call | bio "e noć postaje priča 🎶 Muzika • Atmosfera • Provod do zore 📞 Rezervacije: 061 163 163 5 👇 Rezerviši…"
  ('1a44bf44-cce9-4353-857b-a58c5b7ad6dd', '', '10000', '01110', '+381637363364'),  -- Klub Industrija: call+whatsapp+viber | post/event "va ✨- Do 80 ljudi 💥- Fokus na doživljaj, ne na gužvu ____ 📲 Rezervacije (Viber / WhatsApp): +381 63…"
  ('5e5aa114-5e04-42e0-bdc6-8e1f243b8aca', '', '10000', '11000', '+381600921080'),  -- Klub Kaž'te: instagram+call | bio "Jovina 2, Novi Sad Radno vreme: Petak i Subota od 21h - 03h info i rezervacije 060/0921080"
  ('f1667c85-f168-4819-967d-3347ff4cd89e', '', '10000', '01000', '+381638382495'),  -- Klub Sokoj: call | bio "12-14; PR, program manager: Dejan Grujic +381 63 8382 495; reservations: +38163265096"
  ('748ad0a4-7c55-4f4c-aa69-6ef1340e2fc9', '', '10000', '01000', '+381640205400'),  -- Kodeks Kafe Bar: call | post/event "Večeras sjajni @vladimirbanovcanin 🎙️ Info&rezervacije +381 64 0205400📞 Čekamo vas u KODEKSU ❤️"
  ('9d4f20ee-6094-46d3-93e4-90e5026c87f4', '', '10000', '11000', '+381631505555'),  -- Komitet Beograd: instagram+call | bio "Ne pravimo provod, živimo ga. informacije / rezervacije 📞063 150 5555 | 📥 DM ⏰23:00-03:30 🎙muzika u…"
  ('d952afab-1ff9-43fd-855c-5cc9ab5ad7be', '', '10000', '01000', '+381612060060'),  -- Konoba Akustik Premium: call | bio "a Živa muzika svakog petka i subote Age limit: 22+ Broj za rezervacije: 061/20-60-060"
  ('ce69ba8e-9926-4896-a49a-60d9fdf0bc78', '', '10000', '11000', '+381669773129'),  -- KPGT: instagram+call | post/event "vski Eldar Zubčević Klavir: Vasilije Pucar Vasilije Bogić Rezervišite svoje mesto preko DM poruka i…"
  ('5f30c404-0f4c-4dd4-9bc1-72fbb2402451', '', '10000', '11000', '+381607654404'),  -- Krokodil Bar: instagram+call | post/event "u, dobru zabavu i uspomene koje ćete dugo pamtiti. ❤️ 📩 Za rezervacije i više informacija, pišite n…"
  ('bcec90b9-4254-45da-8cc0-5ff6df7e2586', '+381113552678', '11000', '01000', '+381600843921'),  -- Kulturni centar "Čukarica": call | post/event "blici zajedno Studio “BIS!” i KC “Čukarica”. Informacije i rezervacije: 060/0843921 i 062/8627919."
  ('0a7b32ea-aae7-408e-9f60-ffa9b6b20ce2', '+381698300770', '11000', '01000', '+381698300770'),  -- Kućica: call | bio "Where house meets the water ☎️ Booking: +381 69 8300 770 🗓️ Wed-Thu-Fri-Sat-Sun ⏰ Working hours: 22…"
  ('829aee1f-25f8-4244-bdb9-b8690be4d21f', '', '10000', '01000', '+381658586879'),  -- La Variete: call | bio "n meets art +38165/ 85 86 87 9 <email> <email> Francuska 6, Belgrade 👇Official website/webshop"
  ('4df7e905-c107-4784-943a-ffa30e738150', '', '10000', '01000', '+381665600305'),  -- LadiDadi Belgrade: call | bio "info/rez: +381 66 56 00 305 ( ☎️ 11h - 21h ) Fri: 22h - 04h Sat : 22h - 04"
  ('1ca97845-c9de-4c1f-99ae-da4b6a92f5f1', '', '10000', '11000', '+381643938083'),  -- Ladovina: instagram+call | post/event "cuska 🇫🇷 – ko će izaći sa terena sa medaljom? Okupi ekipu, rezerviši svoje mesto i gledaj utakmicu…"
  ('3c62a164-ed28-4384-9214-accce2b470a8', '', '10000', '01000', '+381659225229'),  -- Lager Pub: call | bio "Info i rezervacije na br: 065 922 5 229 Radno vreme : Subota 20-01h"
  ('cffa6722-fbfa-4a0a-8040-b66717e23804', '', '10000', '01000', '+381612241582'),  -- Lako → now APEX LAB: call | post/event "30.10 at 21:00 Hello-ween Tuesday at LAKO! Book your table in advance and let’s meet under DJ ERIC’…"
  ('6d0d6d77-a46c-463b-9e9d-670fe3e7284c', '', '10000', '01000', '+381643232322'),  -- Le Petit Bistro Blue Center: call | bio "ts ‭Pon-Čet 08:00-01:00 Pet-Sub 08:00-03:00 Ned neradni dan Rezervacije ⬇️⬇️⬇️"
  ('d598276d-42cb-41c3-a6f8-43e7a1aa19cd', '+381646400022', '11000', '01000', '+381646400022'),  -- Le Petit Bistro Vračar: call | bio "Restoran 🍲 011 244 5 333 Rezervacije ☎️ +381 64 640 0022 •Pon-Čet 08:00-00:00 •Pet-Sub 08:00-01:00…"
  ('2e42a201-d381-48d7-b76e-f35882148ae3', '', '10000', '01000', '+381653247258'),  -- Leila Records: call | bio "op • Art Space • Bar Sound Archaeology Institute 🎧 Info/Rez: 065 324 7258 Curated by @whitecitysoul…"
  ('25d0c662-86bf-45bf-bc13-e12c77dfab60', '', '10000', '01000', '+38163223310'),  -- Lemon Chili: call | bio "N: Chili Brka 🥸 LIMUNOVKE i CHILIJEVCI: Prepoznaćete ih 🍋🌶️ Rezervacije na 063 22 33 10"
  ('b374d094-4ef3-4538-ac37-30a3344bf4a9', '', '10000', '11000', '+381665375753'),  -- Lentrecote Belgrade: instagram+call | post/event "he air. DJ Byedov sets the mood for an unforgettable night. Reserve your spot: DM or call +38166537…"
  ('3be4db01-265f-45fc-8475-e144acfdbc34', '+381654495555', '11100', '11000', '+381654495555'),  -- Leto: instagram+call | post/event "relu sezonu?! 🥵 Mi jesmo🙌🏼 Vidimo se 7.10. u @hypebelgrade Rezervišite svoje mesto na vreme putem D…"
  ('29fc2fbc-f762-4707-8fac-0aabcfe40d31', '', '10000', '01100', '+381691811888'),  -- LIGA PUB: call+whatsapp | link Reservations via WhatsApp 📲📆: wa.me/381691811888
  ('e823ba88-025b-4969-a582-ef59b525d451', '0616017052', '11000', '01000', '+381616017052'),  -- Limun žut: call | post/event "8€, za momke 22€. Zabavlja vas Mala maca bend 🎶 Besplatne rezervacije: 011/2401-980 #najboljekafane…"
  ('935d2c4f-5923-4508-9cab-083c17c40f02', '', '10000', '01000', '+38166211020'),  -- Ljubavnica Bar: call | bio "OW THE RED LIGHT🪭 18.12. UNNA The Affair + one lover +23 🚭 rezervacije : 066211020 ili na linku ⬇️"
  ('92a2000d-ba39-4988-b75b-728db23ece0f', '', '10000', '01000', '+38166211020'),  -- Ljubica Beograd: call | link REZERVIŠI - RESTORAN 💛: ontopo.com/ljubica
  ('5abd63e7-c904-42e4-8314-a08a9cba02af', '', '10000', '01000', '+381606776776'),  -- Ložionica: call | post/event ", Haro Saturday • Flo, Una Andrea Dress code: Smart elegant Bookings: +381 60 677 6776 cheribeograd…"
  ('855b1200-c0de-429a-8924-44eaa8973ef4', '', '10000', '11000', '+381695373848'),  -- Lumière Hotel Belgrade: instagram+call | post/event "jednu svoju.🦌 Uskoro. 📞 +381 64 586 43 73 - Informacije i rezervacije ✉️ <email> 🌐 www.innbgcollect…"
  ('55f79664-eb68-49b7-a18b-9460230a388f', '', '10000', '11000', '+381113333011'),  -- Mama Shelter Belgrade: instagram+call | bio "Drink 🍸 | Work & Celebrate 🍾 mon-thu 07-00 / fri-sun 07-01 Book a table via link 👇🏼"
  ('0587c51e-2f9a-4f61-af0c-4b08fe08b120', '', '10000', '01000', '+38163237020'),  -- Metropolis Music: call | post/event "Svake srede od 21h 📍 Metropolis Music 🎟️ Ulaz je slobodan 📞 Rezervacije: 063/237-020 The stage is y…"
  ('23a8eb7b-e8e9-44c6-bd07-9b834dea02c4', '', '10000', '11000', '+381698300770'),  -- Mladost Ludost Radost: instagram+call | bio "@krokodil_bar_and_club @kucicanavodi Reservations:+381 69 8300 770"
  ('71c2d0e7-01ca-4438-a432-00c50d33e874', '+381644799947', '11000', '11100', '+381644799947'),  -- Money: instagram+call+whatsapp | bio "Stage ☃️ 🎄 29.12 - 01.01 🎄 📍Karađorđeva 2-4, Beton Hala Reservations: 📲 +381 64 47 999 47 / DM"
  ('7739b0cc-de94-47f5-949e-9a72fbb7d4e7', '+381113344569', '11000', '01000', '+381113344569'),  -- Moon Sushi Fusion Restaurant: call | link MOON MAKEDONSKA BOOK A TABLE: moon-sushi.com/booking/1?ref=P2NhbXBhaWduPTEmc291cmNlPTM%3D
  ('eadf1d9d-4810-4075-a034-28ce6ac5ec4a', '+381665037000', '11000', '01000', '+381665037000'),  -- Moon.Ze: call | bio "en da ispuni Vašu želju za istinskim prestoničkim ugođajem. Rezervacije na +381 665037000 (od 09h d…"
  ('340baddb-f52b-497f-9f62-258c229c3cd5', '', '10000', '01111', '+381655566456'),  -- Mr. Stefan Braun: call+whatsapp+viber+sms | post/event "i @ariza__official, a domaćin je kao i uvek @gasttozz 💚 • 🚩 Reserve your spot 👇 📲 +381 65 55 66 456…"
  ('0835f24f-b9f4-4498-a0d6-d07340aaf477', '+38169711811', '11000', '01000', '+38169711811'),  -- Nacionalna Klasa: call | post/event "vo i ona euforija kad cela Klasa peva uglas! 🎤✨ Još nemate rezervaciju? Pozovite nas i vidimo se ve…"
  ('6e9ea983-56fc-45f1-885f-c87584305ac2', '+381665757557', '11000', '01000', '+381665757557'),  -- Nebo i zemlja: call | post/event "litete Restoran “Nebo i Zemlja”, Karadordjeva 15, Beograd. Rezervisite svoje mesto na vreme ⏳ 📍Kara…"
  ('a98bd600-930f-4576-8995-868546400905', '', '10000', '01000', '+381668041220'),  -- New Tekstil: call | post/event "ju se i dalje najviše veselimo. 🙏 📲POSLEDNJI VIP stolovi i separei: 066 8041 220 🎫parter karte na:…"
  ('16a7c746-161b-4515-ac11-84e09e3bfe13', '', '10000', '00100', '+381641382004'),  -- Noble Roots | Cocktail Bar: whatsapp | link Book a table: wa.me/381641382004
  ('5bc864a2-ac7b-4121-9007-daf540110da3', '', '10000', '01000', '+381655598369'),  -- Nomad Bistro: call | bio "jorka u Beogradu 🗽 Svetog Save 20, Vračar rezervacije: +381 655598369📞 pon-subota 10:00-24:00h 🥂 ne…"
  ('5638e39e-e880-4d87-9b7d-55fd988aa706', '', '10000', '01000', '+381695005666'),  -- Nula pet _0.5: call | bio "cocktails • parties ✿╹◡╹ +21 Dobračina 30a, Stari grad ☎️ Rezervacije +381 69 5005 666"
  ('971eb84d-d5f2-45b6-ad2b-d9f014df3c85', '', '10000', '11100', '+381677630631'),  -- Oblak u pantalonama: instagram+call+whatsapp | post/event "a su najpoznatniji dueti 🥳 Ne morate pevati ni igrati kviz, Rezervisite vase mesto u DM"
  ('9281a7d3-d18c-4f75-8d4c-f719a6bfe5fe', '', '10000', '11000', '+381659121320'),  -- Old Pal - Cocktail bar - Belgrade: instagram+call | 
  ('c4474ca4-9d48-4450-95c5-c8a244571364', '', '10000', '01000', '+381648110308'),  -- Onyx Restaurant & Bar: call | bio "živanje u ukusima i začinima iz različitih krajeva sveta 🌎🍴 Rezervacije: 0648110308"
  ('5d51cf20-745d-45ab-a96c-1fece12e9b32', '+381698300770', '11000', '11000', '+381601982209'),  -- Pakao Klub: instagram+call | post/event "Beograd 🗓️ Subota, 18.04. ⏰ Start 21h 📲 +381 60 1982 209 Rezerviši svoje mesto na vreme, vidimo se!🍸"
  ('f74e035f-0761-44c5-a0b3-4fa6384527a4', '', '10000', '01000', '+381631809787'),  -- Pas koji puši: call | post/event "Danas počinje EP u 🏀, navijamo za 🇷🇸. Rezerviši na vreme! Vidimo se u 🐶! Rezervacije 063 180 97 87"
  ('c3fbf8e4-8582-4392-bf3a-2b4c0551cbf9', '', '10000', '11000', '+381603116041'),  -- Passengers Bar: instagram+call | bio "Bar @backdoor_5 Very heart of the Belgrade Age limit: 21+ Reservations CALL or DM"
  ('aa9bbae4-c092-46ed-a780-9d8b1791e028', '', '10000', '11000', '+381652108888'),  -- Petra 45: instagram+call | bio "FRI 18 Dec | @danijelcehranov SAT 19 Dec | @zec_ivan RESERVATIONS DM 📞 +381652108888"
  ('069dd9a6-bf78-444e-9014-73c9faeeb531', '', '10000', '01000', '+38163204646'),  -- Pivo i kobaja: call | post/event "roslave slave Sveti Nikola, nećemo imati žurku. Zato petak rezervišite za Garage Party, a svim doma…"
  ('59ad6696-67b8-4f4c-b4e3-5de990fea50c', '', '10000', '01000', '+38169777032'),  -- Pivokratija: call | bio "ostava- @wolt.srbija🚙 🌟PVKT 1 - 12 taps🍻 🌟PVKT 2 - 20 taps🍻 Rezerviši🔽"
  ('e41f2dc5-7e84-4c05-8666-258f7b641378', '', '10000', '01000', '+381631111211'),  -- Port by Community: call | bio "ghtclub 📍 Adress : Usce bb, Belgrade 🔞 Age Limit ☎️ Info & Reserve +381 63 11 11 211"
  ('94984d6d-8527-4dc0-972b-0e927648362d', '+381616234992', '11000', '01000', '+381616234992'),  -- PROHIBICIJA pre-club bar: call | post/event "2. ⏰ 20:30–01:00 📍 Karađorđeva 36, Beograd 🐾 Pet friendly 📞 Rezervacije: 061 6234 992 Uvek je pravo…"
  ('19e84fda-f0b0-439e-91e4-0b262e99d754', '', '10000', '11000', '+3816466666361'),  -- PUB QUIZ HOUSE: instagram+call | bio "kviz žurka u centru Beograda. Okupi ekipu pa dođi i ti 🤙 ✌️Info & rez: @pabkviz.rs"
  ('739d7c69-1cbf-4b08-bb30-1f2bae4454fa', '+381652927472', '11000', '10000', NULL),  -- RADIONICA BAR: instagram | post/event "u ograničena, tako da ugrabite svoje ulaznice na vreme! Za rezervacije i info javite nam se u DM 📥…"
  ('e1b1d2b1-0947-4ae0-94cf-1fda38507a7f', '', '10000', '01000', '+381698357346'),  -- Radisson Collection Hotel, Old Mill Bel…: call | post/event "sson Collection Old Mill Belgrade Broj mesta je ograničen. Rezervacije: 069 835 7346"
  ('50bdfefe-2847-4441-bb14-207ce3394bf6', '', '10000', '01000', '+381603008886'),  -- REFLEKTOR TEATAR: call | post/event "eatar. Ulaznice možete kupiti online, na našem sajtu... ili rezervisati putem broja 0603008886."
  ('766e5731-4eeb-4ba3-97c4-561c780d280e', '', '10000', '01000', '+381666665565'),  -- Remiks Night Club: call | post/event "pevamo 🤩 @darabubamara_official u REMIKSU!💃🏽 25. decembar | Rezerviši svoje mesto! | Vidimo se🤩 📞 +…"
  ('79dc7fcd-abb8-4388-b1f6-b62c83b358dd', '+381604446404', '11000', '01000', '+381604446431'),  -- Republika Gastro Pub: call | post/event "se u Republici! 🎧 12.12. od 20:30 · Mileševska 44, Vračar Rezervacije: 060 44 46 431 ______________…"
  ('48bb63e2-928c-4319-9bc6-b3d2989e3dcc', '', '10000', '01000', '+381641477554'),  -- Restoran Polet: call | post/event "Spektakl za spektaklom ove nedelje... Informacije i rezervacije na telefon 0641477554 #polet #beogr…"
  ('de3d51d2-83de-47a5-b647-df503b51f8e6', '+38162554289', '11000', '01000', '+38162554289'),  -- Restoran Stara Livnica: call | bio "vo muzika petak & subota • Parking ☎️ 062 554 289 | link za rezervacije ⬇️"
  ('46dfcdd1-530a-483b-a85f-6226a4864159', '+381646432870', '11000', '01000', '+381646432870'),  -- Restoran Velika Skadarlija: call | bio "📞 011/3342230 📞 +381 64 6432 870 Rezervacije⬇️⬇️⬇️"
  ('bcc8205b-8de8-499a-b4c8-a70671d84b8d', '+381653316029', '11000', '01000', '+381653316029'),  -- Restoran Šešir moj: call | bio "buraše svaki dan 🎻 Pon-Ned 10 AM - 01 AM 📲 +381 65 3316 029 Rezervacije 👇🏼"
  ('0f5cd23c-2722-44b2-a495-ef4e44791b56', '', '10000', '01000', '+381637860103'),  -- Riddle Bar: call | bio "Reservation only from 5 PM at +381637860103 📍2nd Location @riddlebar.crowneplaza 🍸No menu Speakeasy…"
  ('1b88c3c8-7199-4ecf-9543-6d4b97a6cab3', '', '10000', '01000', '+38163400910'),  -- Rock & Beer: call | post/event "gođenim nesrećom u Bariču. 📍 Rock Beer Pub, Dobračina 30 📞 Rezervacije: 063 400 910 Vidimo se u sub…"
  ('0e8fbe8a-b43b-4ce7-bbce-2f6ee676acd7', '+38163249082', '11000', '01000', '+38163249082'),  -- Ružo Rumena: call | post/event "sfere! Broj mesta je ograničen, stoga vas molimo da što pre rezervišete svoje mesto i obezbedite se…"
  ('bd061506-bb4a-45b1-bfd5-f4d52eba4c24', '+381603654044', '11000', '01000', '+381603654044'),  -- Sakura: call | bio "ned Asian culinary experience and weekly live performances. Reservations | +381 60 3654 044 <email>"
  ('f8e39a11-4f04-4d27-be22-282b0b8dfc72', '+38169680000', '11000', '01000', '+38169680000'),  -- Salaš Vinarije Zvonko Bogdan Bg: call | bio "🕛Nedelja-Četvrtak 12-00h 🕒 Petak-Subota 12-01h ☎️ Rezervacije +38169680000"
  ('94fbe095-6454-45dd-b339-cce9d0c7b589', '', '10000', '01000', '+381612525522'),  -- Santo Domingo: call | link ontopo.com/sr/rs/page/29820418?source=instagram
  ('13fd16a6-be5b-4a13-bcb3-eac66f8b5cc4', '+381612702703', '11000', '01000', '+381612702703'),  -- Sauvignon: call | post/event "drži samo @sauvignon.nbgd 🎶🥂 Sreda 23.12. @whitecitybend 🎵 Rezervišite svoje mesto na vreme! ✨️ dob…"
  ('8bf8b16c-90f3-4b8b-a216-d63066989c20', '', '10000', '01000', '+381605430057'),  -- Savska terasa Ada: call | post/event "ge vrste proslava ili događaja 📍 Kontaktirajte nas odmah i rezervišite prostor za svoj bitan događa…"
  ('177dfcbc-a6a4-4480-bb75-5ee34b54f8da', '', '10000', '01000', '+381611138180'),  -- Scena Zadužbina: call | bio "Nova pozorišna scena "Zadužbina" , Simina 18. Rezervacije i informacije: 061/11-38-180"
  ('154db98a-323c-4db9-b2fe-0175c96d1e12', '', '10000', '11000', '+381603547337'),  -- Shootiranje Novi Beograd: instagram+call | bio "hot bar na Novom Beogradu Uto–čet 22–02:30 · pet–ned do 03h Rezervacije 👇"
  ('2f3406e8-ddcb-4f4f-9c6c-20bf2e1db893', '', '10000', '11000', '+381665231106'),  -- Shootiranje NS: instagram+call | post/event "🎧 DJ Kosta 📍 Ilije Ognjanovića 9, Novi Sad 📲 Kuckaj u DM za rezervaciju odmah!"
  ('3f4f78bd-5dd3-4961-bc09-92d440683caf', '', '10000', '01000', '+381669000666'),  -- Sindikat: call | bio "- Radno vreme kluba od 23 h do 3:30.Age limit 21+ 📞pozovi i rezerviši: +381669000666"
  ('ea55153e-7141-4d9a-88ee-afa14dd40472', '', '10000', '01000', '+381615335000'),  -- Sloboda: call | post/event "bota, 26.09. FURANJE 📍 Sloboda Disco Club, Zemunski Kej. 📱Booking: 061 53 35 000 #slobodadiscoclub…"
  ('68e11109-a9d8-4de4-8e05-aac0ad7f1a60', '', '10000', '01000', '+38163594294'),  -- Soul Society: call | post/event "Fat Larry’s Band, Luther... *Ostalo je jako malo mesta za rezervacije Subota, 26. decembar | 22:30…"
  ('b50ba746-0e70-44df-9283-099eb064b151', '', '10000', '01000', '+381648200607'),  -- Splav Cristal: call | post/event "o činimo jedni za druge. Budimo podrška. Budimo ljudi. ❤️ Info&rez: +381 66 8007 064"
  ('73eb6ab2-0c6e-480e-9d7c-e3380af4973b', '', '10000', '01000', '+381641338658'),  -- Splav Jaram: call | post/event "vijaće se svakog punog sata, sa doka 25. maj na Dorćolu. 📞 Rezervacije i informacije: 064 133 8658…"
  ('fdfb3efb-10c6-4dd5-96b2-337ea1eb6961', '', '10000', '01000', '+381638363666'),  -- Splav TAG: call | bio "* Docek nove godine 2027, 60€ (all inclusive) 📲Info & reservations: +381638363666"
  ('fb3d804d-c9e9-4d82-a4b0-7a348411eab0', '', '10000', '01000', '+381603060131'),  -- Stand Up Ben Akiba: call | bio "Stand Up Comedy at its best 📍Braće Krsmanović 6, Beograd 📲 Reservation: +381 60 30 60 131 (Broj za…"
  ('abbedd1f-e1cc-489e-b04e-3a360989aa7b', '', '10000', '01000', '+38163594294'),  -- Summer Stage: call | post/event "Fat Larry’s Band, Luther... *Ostalo je jako malo mesta za rezervacije Subota, 26. decembar | 22:30…"
  ('7f25b5f8-cffa-4ec1-b544-2f376399e741', '', '10000', '01000', '+381659559905'),  -- T6 Limited: call | post/event "ine da svaki vaš važan trenutak dobije posebnu atmosferu.🌟 BOOKING:+381 65 9559 905"
  ('779e8a52-e8f2-4ace-a1d3-160ddb65bed4', '', '10000', '01000', '+381698300770'),  -- Tavan Nightclub Belgrade: call | bio "☎️ Info&Reservation: +381 69 8300 770 Elevate to elite, top floor is not for everyone."
  ('871a9617-de92-4cc8-8bd5-78c050ec2e64', '', '10000', '01001', '+381642371417'),  -- Teatar Levo: call+sms | bio "round teatar. Ali stvarno. Teatar Levo AKUD Ivo Lola Ribar INFO&REZERVACIJE 0642371417 🎭Škola glume…"
  ('071064c6-966a-4432-818d-51fabe55c1e5', '', '10000', '01010', '+381602424860'),  -- Teatar Vuk: call+viber | bio "☎️ Biletarnica: 060/ 24-24-860 Rezervacije pozivom na broj biletarnice, Viber ili what's app."
  ('bde4a263-12ee-4bc1-a214-a32a176cb09e', '', '10000', '11000', '+381638601961'),  -- Teatroteka: instagram+call | bio "🎭 Mesto ukusa i tradicije od 2009. Gospodar Jevremova 19 📞 Rezervacije: [063272095] [0638601961]"
  ('7d1650af-566a-4a22-a7bb-82e3a1aed6ab', '', '10000', '01000', '+381638660080'),  -- Telma Bar&Restaurant: call | bio "Mišarska 7, Beograd Rezervacije: 📞 063/8660080"
  ('24d290d2-bf70-4fc0-86ae-4ab2f9371dd5', '+381603131797', '11000', '01000', '+381603131797'),  -- Temperament: call | link REZERVACIJE: ontopo.com/temperament
  ('6c4d4576-83e6-4808-ae88-b6251a5c0102', '', '10000', '01000', '+38162308498'),  -- Tennis Club Senjak: call | bio "Game, Set, Match! 🎾 Bookings: 🎾 +381 62 308 498 🎾 <email> Pool Bar🏖🍹🍍 Belgrade,Senjak,Simićeva 5a."
  ('df9d05bd-eb0a-4b49-baa2-20929b1c9c7d', '', '10000', '01000', '+381114075012'),  -- Tezga bar restoran: call | bio "☎️ 0114075012 NED-ČET 09-00 PET-SUB 09-01 Pet friendly 🐸 Rezervišite online ⬇️"
  ('f9a5e889-60ca-4c17-909f-5263fdf36b5a', '+381665198888', '11000', '01100', '+381665198888'),  -- The Bank: call+whatsapp | link RESERVATIONS: wa.me/381665198888
  ('8cf720ae-039f-405d-ad27-d7b37fc8ec71', '', '10000', '01000', '+381604242186'),  -- The Pijaca 2: call | bio "hing continues here! Live music Friday & Saturday 🎼 Info & reservations +381 60 4242 186 ☎️ Bežanij…"
  ('6dd597e6-7b38-497c-ac94-9710e820e7ea', '', '10000', '01000', '+381659816973'),  -- THYME | StreetFood & Breakfast: call | link Book a table - Banovo brdo: w.eventlin.com/Thyme-StreetFood-Breakfast?merchant=14128
  ('1497e502-419a-4810-a1fd-1d1eb7e33468', '', '10000', '11000', '+381640071361'),  -- Tok bar: instagram+call | bio "Četvrtak 09:00- 00:00 Petak - Subota 09:00 - 02:00 📞 Rezervacije +381640071361 21+ Kraljevića Marka…"
  ('f5d13c4e-c59f-4c7d-bde8-b69af389274c', '+381641115552', '11100', '01000', '+381641115552'),  -- Tomahawk: call | bio "i steakovi. Pažljivo odabrana vina. 🗓️ Pon–sub · 14–23 h ☎️ Rezervacije: 064 111 5552 Steak Restaur…"
  ('b0994502-146a-49ea-82af-ae1d7d6095e0', '+381113034342', '11000', '01000', '+381603034342'),  -- TORO Latin GastroBar: call | bio "e without borders by @chefrichardsandoval 📍Belgrade, Serbia Reservations: +381 60 3034342"
  ('bed603d6-d02f-47af-986e-a4ecf9e61b96', '+381658547547', '11000', '01000', '+381658547547'),  -- Tradicija: call | post/event "a decembra! 📅 Subota, 19. decembar 📍 Tadeuša Košćuška 63 📞 Info i rezervacije: +381 65 854 75 47 Ag…"
  ('4d8dc75c-dee6-444b-9cff-1c31703ea19e', '', '10000', '01000', '+381114142163'),  -- UK Parobrod: call | post/event "ић, Јасна Жалица, Тони Михајловски Цена улазнице: 250 рсд Резервације и информације на број 011 41…"
  ('978ee511-930b-425b-afe6-2504fa3a4ae8', '', '10000', '01000', '+381698300770'),  -- Veslački klub Beograd: call | bio "Where waves carry the bass ☎️ Booking: +381 69 8300 770 🗓️ Wed-Thu-Fri-Sat-Sun ⏰ Working hours: 22-…"
  ('fe26009e-53e8-43a2-9d65-5d72c4d2a61e', '', '10000', '01000', '+381117858440'),  -- Večernja scena Radović: call | bio "🎫Informacije i rezervacije: +381 11 7858 440 <email> @malopozoriste1948"
  ('ad16e867-9a83-4be0-93a4-58e459389a8a', '', '10000', '01000', '+381600111200'),  -- Vibe: call | post/event "i mi puštamo šta hoćemo. Mesta ima jako malo, pa požuri sa rezervacijom ✨ Rezervacije na broj +3816…"
  ('177a6e60-f841-4c3e-9a0e-2deb99887754', '', '10000', '11000', '+381652749604'),  -- Vilidž bar: instagram+call | bio "🕝 Open daily 09:00 - 01:00 Reservations & Info 📞 0652749604 📩 DM"
  ('ac6cf3a0-35db-47ad-9ad2-f5b66a819d02', '', '10000', '01000', '+38162221873'),  -- Villa Maska: call | bio "different? Exotic place in Belgrade🐆 Bar & Restaurant 🥗🥂 Reservations +381 62 221 873."
  ('4bb58827-c7ac-47c0-8b3b-f86fb3466d53', '+381698300770', '11000', '01000', '+381698300770'),  -- Vinyl Nightclub Belgrade: call | bio "When the needle drops, the night at Vinyl begins. ☎️ Info&Reservation: +381 69 8300 770"
  ('329c81b6-ff93-446a-b7dc-5a9c9a469503', '+381649333309', '11000', '01000', '+381649333309'),  -- Wagner Belgrade: call | bio "ček Nove godine & novogodišnji matinee EDITA ARADINOVIĆ 🥂 ⋮ Rezervacije & informacije: 064 9 3333 0…"
  ('d5e5a3ba-41fe-440a-9e9a-5dd4028dc31d', '', '10000', '01000', '+381114506424'),  -- Wine Bar & Shop Quinta: call | bio "beogradska oaza pažljivo biranih vina Portugala🇵🇹♥️ Rezervacije📞 0114506424 uživo muzika sredom i č…"
  ('f6b4a9cf-2602-4a3f-aa74-90cee15109d6', '+381614166641', '11000', '11101', '+381614166641'),  -- Witch Bar: instagram+call+whatsapp+sms | bio "Otkrij magiju naših koktela! 🍸 Rezervacije: +381614166641📱 Pariska 13, Beograd📍 Radno vreme: Nedelj…"
  ('549b3554-a256-48ad-abba-953af2656e81', '', '10000', '01000', '+381645656477'),  -- ZAPPA BAR: call | bio "Kralja Petra 41👑 Beograd🎯 Rezervacije na +381645656477"
  ('f1375628-2989-49e6-a1ad-492df6f52ddf', '+381640108011', '11000', '01000', '+381640108011'),  -- Zappa Barka: call | bio "⛵Vaša omiljena barka 🌊 Kej 25.maj / kula Nebojša ⚠Rezervacije: +38164/0108011 <email>"
  ('e4408a91-d96c-456c-9307-3f814dda62f7', '', '10000', '01000', '+381640108011'),  -- Zappa Baza: call | bio "t Club Zappa Baza Beton Hala - Bulevar Vojvode Bojovića 30a Rezervacije : +38164/0108011 Kontakt <e…"
  ('a342dbf4-a92a-43a1-949c-c040e9614dc7', '', '10000', '01000', '+381668028668'),  -- Zen by SushiCo: call | link Rezervacije za Teppanyaki: eventl.in/Pq0H5044jZ
  ('ad7f8c54-c41a-4e3d-a56c-0bda99fb94f4', '', '10000', '01000', '+381601111992'),  -- Zlatni bokal: call | post/event "je taj deo Zlatnog bokala koji se ne naručuje, samo doživi. Rezervacije: +381 60 1111 992. The mome…"
  ('e1ecc86e-1a11-4b03-848e-b28746a3d662', '', '10000', '01000', '+381654446950'),  -- Zmajeva Krigla: call | bio "🍺🥂🍹☕️🎸🎤🎯 📍Naselje Vojvode Vlahovića ☎️ +381 65 444 69 50 - info i rezervacije ⏳️ pon-čet, ned 09:00…"
  ('0613e3f5-1a5c-4d4b-b930-735e091aa881', '', '10000', '01000', '+381649108628'),  -- Đura Bar: call | post/event "etak uz Zabeat Band i subotnji matinée uz DJ Pavlov-a. Sve info i rezervacije: 064 910 86 28. 🤗"
  ('81f89cd5-03a0-4a1d-b944-34a9856887d0', '+381653522252', '11000', '01100', '+381653522252'),  -- 𝐓𝐫𝐚𝐧𝐳𝐢𝐭 Bar: call+whatsapp | bio "best bar in Belgrade ✨ 🕚 23:00-04:00 ☎️ 0653522252 Link za rezervacije ispod 👇🏻"
  ('f7dd467f-c596-4fbc-9524-18356d09b1fc', '', '10000', '01000', '+381621693755'),  -- 𝑳𝒆𝑭𝒆𝒓: call | bio "725 🕗 Mo-Thu 12:00h- 00h | Fri-Sun 12:00h -01h ⬇️ Online Reservations"
  ('04002865-90f1-4b38-bdd3-63458bd4df61', '', '10000', '01000', '+381649441420')  -- 📍 Board Game Stop 🎲: call | post/event "četvrtak: 09h–00h 🔹 Petak – nedelja: 09h–01h ☎️ Telefon za rezervacije: 0649441420 📍 Adresa: Palmir…"
) AS f(id, old_phone, old_flags, new_flags, new_phone)
WHERE c.id = f.id::uuid
  AND c.phone_number = f.old_phone
  AND (c.is_instagram::int::text || c.is_phone::int::text || c.is_whatsapp::int::text
       || c.is_viber::int::text || c.is_sms::int::text) = f.old_flags;

COMMIT;
