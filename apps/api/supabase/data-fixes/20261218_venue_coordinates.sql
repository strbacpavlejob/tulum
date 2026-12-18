-- One-off data fix, applied by hand (not a migration): venue positions and addresses from Google Maps.
-- Project: tulum-demo (zebnwuzwezfzinvletji). Written 2026-12-18; nothing has run it.
--
-- Why: Matches checks a guest in only within the check-in radius (300 m by default) of the venue's
-- position, and the map pins venues there. Some positions were far off: Sakura sat 1.9 km north of
-- Beton hala, Shootiranje and Moon Sushi 8.8 km out in Mirijevo, and 14 Instagram-imported venues
-- had no position at all (0,0), so nobody could check in there.
--
-- Where the numbers come from: Apify's Google Maps scraper (compass/crawler-google-places), one search
-- per venue ("<name>, <address>, Beograd"), run on 18 December 2026 ($0.84). It covered 219 of the
-- 630 scraped venues: those with an upcoming event, at 0,0, sharing a position with another venue,
-- or outside Serbia. A result was kept only when its name matched the venue's and, for a venue
-- that had a position, its address matched the stored one.
--
-- 1. Positions (52 rows): 26 venues more than 100 m off, 17 between 40 and 100 m, 8 at 0,0, and
--    Kulturni centar GRAD (1.4 km off; Google names it KC GRAD, Braće Krsmanović 4).
--    The address becomes Google's too.
-- 2. Addresses only (39 rows): the position was within 40 m, but the address was "Belgrade" or
--    the venue's own name.
--
-- Left alone, for a person to check:
--   Freestyler: GoOut says Bulevar vojvode Mišića bb (the fair), Google the splav on Zemunski kej, 2.9 km apart.
--   Konoba Akustik (Cara Dušana 13): Google found the Pariska 16 branch instead.
--   Vibe (Makedonska 4): Google found Vibe House at Karađorđeva 13.
--   KAFANA BULEVAR, Pop Quart, Barutana: Google found another place of a similar name.
--   Still at 0,0: Vinyl Nightclub Belgrade (7 upcoming events; Google suggests Vinyl 33 1/3, Braće
--   Krsmanović 8), Mint Lounge Bar (Google: Mint in Niš), Kafana Druga Kuca Gaucosi, Port by Community,
--   peronbarbelgrade, 8bar.belgrade.
--   Not found: Backstage, Nomad Bistro, BARAKA BAŠTA, Gastrošor, Chillton Bašta, APEX LAB, House of
--   Pinecone, Tilt club, Centre Culturel de Serbie (Paris).
--
-- Each UPDATE matches the value the row has now (a position to within 1e-9 degrees), so a row changed since is left alone and running the
-- file twice changes nothing more. Expected: UPDATE 52, then UPDATE 39.
--
-- The scrapers save venues by name, and one more than 150 m from the stored row is not treated as the
-- same venue, so a scrape that still sends the old position writes it back. Apply this together with
-- the change that keeps an existing venue's position.

BEGIN;

UPDATE public.venues AS v
SET latitude = fix.new_lat,
    longitude = fix.new_lng,
    address = fix.new_address,
    updated_at = now()
FROM (
  VALUES
    ('a8516a06-7543-41c1-bec4-525652b4e7d9'::uuid, 0.0, 0.0, 44.8222585, 20.4570605, 'Cara Uroša 26, Beograd 11000'), -- Chernyi Cooperative Coffee Roasters Belgrade: was 0,0
    ('330985c8-98ff-40a6-b90f-0247f0fccc52'::uuid, 0.0, 0.0, 44.8208965, 20.4479257, 'Bulevar vojvode Bojovića 28, Beograd'), -- Beton Club & Event Center: was 0,0
    ('213f82a9-0638-4cfc-be5b-a021b3efc1d2'::uuid, 0.0, 0.0, 44.8136112, 20.4531807, 'Kraljevića Marka 7, Beograd 11000'), -- Pakao Klub: was 0,0
    ('381ce6de-234e-4934-8f79-db5823451e27'::uuid, 0.0, 0.0, 44.8183387, 20.4658299, 'Cetinjska 15, Beograd 11000'), -- Para klub Beograd: was 0,0
    ('6a89cb84-2bcc-4b97-9baf-ded749f9359c'::uuid, 0.0, 0.0, 44.7798923, 20.3825496, 'Obrenovački drum lokal 12, Beograd 11000'), -- KÚMA Lounge bar & Events: was 0,0
    ('f28118d8-40f9-4769-b24b-d052223ca7cf'::uuid, 0.0, 0.0, 44.8530267, 19.4667824, 'Branka Djonlica, Bogatić 15350'), -- Bašta Bar: was 0,0
    ('96aa7cef-93b5-41c3-a9c5-bc5ab63fdb3f'::uuid, 0.0, 0.0, 44.7979954, 20.4225854, 'Savski nasip 4, Beograd'), -- BARŽA: was 0,0
    ('c015b2d9-9989-4675-96d6-67819860f21d'::uuid, 0.0, 0.0, 44.8350631, 20.4097719, 'Bulevar Mihajla Pupina 38, Beograd 11070'), -- Žar Plus: was 0,0
    ('6d39be3b-360b-4f7b-b7b9-e70561d15392'::uuid, 44.7621178, 20.5401081, 44.8136091, 20.4545056, 'Gavrila Principa 7, Beograd 11101'), -- Shootiranje: 8855 m
    ('c6056f5e-89db-4c84-a832-dc5cdfd268eb'::uuid, 44.7675149, 20.5540899, 44.8156074, 20.4649376, 'Makedonska 31, Beograd 11000'), -- Moon Sushi Fusion Restaurant: 8837 m
    ('a7a65260-736d-4abc-a569-e4c8841e09b4'::uuid, 44.837520613675, 20.447203957753, 44.8201766, 20.4478791, 'Karađorđeva 2-4, Beograd 11000'), -- Sakura: 1929 m
    ('16422dbb-b5cb-40dc-83ed-8927ed20be72'::uuid, 44.8061375, 20.4641625, 44.8143147, 20.4504267, 'Braće Krsmanović 4, Beograd 11000'), -- Kulturni centar GRAD: 1415 m
    ('11175ac2-fb24-49df-89dd-31dfbad67e95'::uuid, 44.808983769015, 20.450808298031, 44.8024196, 20.4442103, 'Bulevar Vudro Vilson 12, Beograd 11000'), -- Bottega Galerija: 897 m
    ('88a7ed62-9110-419d-8d22-05101d061dc5'::uuid, 44.822005447915, 20.467352707247, 44.8260373, 20.4748065, 'Žorža Klemansoa 37, Beograd 11000'), -- Hangar: 739 m
    ('74d6f9b3-d0fb-448c-a3cc-6b01311815f8'::uuid, 44.825406039113, 20.449342001903, 44.8207081, 20.4481141, 'Bulevar vojvode Bojovića 30a, Beograd'), -- Zappa Baza: 531 m
    ('bd16c8b0-e77a-4ead-82f1-1c2b71e83067'::uuid, 44.798497, 20.3922719, 44.7953584, 20.3929971, 'Gandijeva BB, Beograd 11070'), -- 𝑳𝒆𝑭𝒆𝒓: 354 m
    ('c34977a1-6c8f-4c10-85b6-4ed3540fdbb3'::uuid, 44.842852160845, 20.409907309638, 44.8401081, 20.4107186, 'Gradski park 2 (Hala Pinki), Zemun'), -- Klub Fest: 312 m
    ('1f88486d-6318-45a4-9666-7616636f6740'::uuid, 44.809259775349, 20.422251775696, 44.8065739, 20.4224459, 'Milutina Milankovića 1z, Beograd 11070'), -- Boutique Trojka: 299 m
    ('7da4e907-571d-40fd-b39d-a51864e3498e'::uuid, 44.823759133885, 20.415575759643, 44.8215569, 20.4147816, 'Bulevar Mihajla Pupina 165b, Beograd 11070'), -- Dolly Bell: 253 m
    ('c3c7d133-e52d-464a-b579-4feff7f6ae4c'::uuid, 44.821948242662, 20.448009674011, 44.819817, 20.448085, 'Karađorđeva 2, Beograd 11000'), -- Ambar Belgrade: 237 m
    ('dafa2b78-7a51-428c-8541-8b785c85b51f'::uuid, 44.821909359868, 20.448421314966, 44.8200845, 20.4479767, 'Karađorđeva 2, Beograd 11000'), -- Cantina de Frida: 206 m
    ('100df30a-ff77-418b-9b05-44138b42d020'::uuid, 44.808922616113, 20.41968622331, 44.8072032, 20.4201168, 'Milutina Milankovića 3b, Beograd 11070'), -- Sauvignon: 194 m
    ('bc4a374d-945e-4192-9081-8cfc9ae30280'::uuid, 44.820037841835, 20.448281117809, 44.8185094, 20.4488678, 'Karađorđeva 2 - 4, Beograd 11000'), -- Kran: 176 m
    ('4b480a29-fa44-4734-b0c8-5cbdfb678b28'::uuid, 44.801096955159, 20.463266784689, 44.7997726, 20.4629793, 'Deligradska 27, Beograd 11000'), -- Restoran Dardaneli: 149 m
    ('caebecd1-2d08-492d-9104-0831a3509cec'::uuid, 44.796048628667, 20.469190783786, 44.7947491, 20.4695933, 'Braničevska 13b, Beograd 11000'), -- Le Petit Bistro Vračar: 148 m
    ('a46c7479-a726-4150-ba04-775a67d6852e'::uuid, 44.785483448604, 20.416129129944, 44.7842028, 20.4161372, 'Lješka 26, Beograd 11030'), -- Vox Blues Club: 142 m
    ('d830000a-f930-4ed1-8630-d178d1f982d5'::uuid, 44.800690462492, 20.471231641905, 44.7994432, 20.4713153, 'Katanićeva 1, Beograd 11000'), -- Pejton Pub: 139 m
    ('3461227e-ec54-4a9e-98b2-14a4c52a8f37'::uuid, 44.819068722118, 20.465916729107, 44.8178621, 20.4657503, 'Cetinjska 15, Beograd 11000'), -- Bluz I Pivo: 135 m
    ('c1d5ca92-e777-4f6a-a6de-2885cb3b6a2d'::uuid, 44.813652489601, 20.453698881074, 44.8125161, 20.4533802, 'Karađorđeva 65, Beograd 11000'), -- Black George: 129 m
    ('a8bb49b8-26ad-44db-ba78-fb62ed3e4739'::uuid, 44.818180982159, 20.464387807443, 44.8170378, 20.4641336, 'Zetska 2, Beograd 11000'), -- Beti Ford: 129 m
    ('6628ea4c-7688-42e7-9bde-c904f2048f39'::uuid, 44.818722837386, 20.464478822123, 44.8175943, 20.4642017, 'Skadarska 32, Beograd 11000'), -- Dva Jelena: 127 m
    ('87abaeba-79a5-4f3a-a772-4049c360c845'::uuid, 44.810599278263, 20.4714841181, 44.8094899, 20.4716465, 'Ilije Garašanina 26-28, Beograd 11000'), -- Bistro La Vue: 124 m
    ('5d22d6a6-650b-4b19-851f-c94ad9c0697c'::uuid, 44.8184146, 20.4662946, 44.817489, 20.4654365, 'Cetinjska 15, Beograd 11000'), -- LJubimac u Srcu Grada: 123 m
    ('4aca551e-2e31-43f6-addf-7b3e93637fbf'::uuid, 44.824321202921, 20.467830443915, 44.8232285, 20.4679368, 'Dobračina 76, Beograd 11000'), -- Dorćoleta: 122 m
    ('f1957bde-5511-4987-a057-a8746397d181'::uuid, 44.814413591215, 20.452686732296, 44.8133358, 20.452562, 'Karađorđeva 61, Beograd 11000'), -- Bistro Mali Pijac: 120 m
    ('b3aed61b-0be3-42dc-a6d3-9e0209d6d655'::uuid, 44.8175655, 20.4754924, 44.8167194, 20.4755603, 'Šajkaška 15b, Beograd'), -- Vrtoglavica: 94 m
    ('02e58545-3f73-4755-8c0a-9de283ac1458'::uuid, 44.804529153202, 20.482160360964, 44.8038073, 20.4817115, 'Ćirila i Metodija 2а, Beograd 11000'), -- Kafana Pavle Korčagin: 88 m
    ('0621c68e-8d5e-4dcf-a98c-733d0c2bb06f'::uuid, 44.814944749057, 20.461006916489, 44.8141928, 20.4612959, 'Čumićevo sokače, Beograd 11000'), -- Club Kult: 87 m
    ('b464c949-4267-41a2-b881-d0ddef7262d6'::uuid, 44.805055717957, 20.465921837131, 44.804281, 20.4659628, 'Kralja Milana 35, Beograd 11000'), -- SkyLounge Belgrade: 86 m
    ('d0eb2474-0083-4c37-a9e7-e63767910b1d'::uuid, 44.8180145, 20.4655284, 44.8173123, 20.4656968, 'Cetinjska 15, Beograd 11000'), -- Sprat: 79 m
    ('525d8aee-4ce0-4fe1-aac2-399590d5b459'::uuid, 44.8197408484281, 20.4887977306819, 44.8190407, 20.4887119, 'Poenkareova 32, Beograd'), -- Karmakoma Club: 78 m
    ('ac06ee67-3c8d-4403-bc0d-2960fe3a16fe'::uuid, 44.8180145, 20.4655284, 44.8173185, 20.4655893, 'Cetinjska 15, Beograd 11000'), -- Zaokret: 78 m
    ('c9be0550-06b2-4cac-be22-637db3e102a7'::uuid, 44.8188279, 20.4554558, 44.8191121, 20.4563296, 'Studentski trg 5, Beograd 11000'), -- Kolarac: 76 m
    ('fb6a4080-a918-4d6c-8d8f-433debed4d53'::uuid, 44.806476480506, 20.479006314892, 44.8058193, 20.4789857, 'Ruzveltova 2, Beograd 11000'), -- Tramvaj Pub: 73 m
    ('a9e20898-bd3b-46d5-bdda-6efc19b860eb'::uuid, 44.8180145, 20.4655284, 44.8174173, 20.4657483, 'Cetinjska 15, Beograd 11000'), -- kingash_pinsa_bar: 69 m
    ('4cf9369e-d0d6-428b-875e-f3155700aa0c'::uuid, 44.819678083503, 20.488969569314, 44.8191235, 20.4891454, 'Bulevar despota Stefana 115, Beograd 11000'), -- Drugstore Belgrade: 63 m
    ('58b5b5ec-cbde-412c-a474-3dc2627bd563'::uuid, 44.8180145, 20.4655284, 44.8175068, 20.4652371, 'Cetinjska 15, Beograd 11000'), -- Berlin Monroe: 61 m
    ('2b065518-05cf-4369-8116-e5da54f05a98'::uuid, 44.827865866399, 20.446220173179, 44.8282468, 20.4466289, 'Nebojša Tower, Bulevar vojvode Bojovića, Beograd'), -- Zappa Barka: 53 m
    ('ed86ac26-cc56-4026-b59a-9f7bdf6e407f'::uuid, 44.8061731, 20.4787617, 44.8059778, 20.4782068, 'Ruzveltova 1, Beograd 11000'), -- Klub UNDER: 49 m
    ('254352c5-15f0-4e01-8fab-82c9f66aba61'::uuid, 44.8233363, 20.4669818, 44.8232327, 20.4675914, 'Dobračina 59-73, Beograd'), -- RADIONICA BAR: 49 m
    ('43d3928b-524e-427a-b010-03cf870ce0f3'::uuid, 44.816911796602, 20.48564191076, 44.816619, 20.4859739, 'Mitropolita Petra 8, Beograd 11000'), -- Bitef Art Cafe: 42 m
    ('e1adf342-8fbb-412f-8b2f-a0b06bcc2f6f'::uuid, 44.8004500343744, 20.4480317593794, 44.800469, 20.4475019, 'Ulica Ideja 2, Beograd') -- Ložionica: 42 m
) AS fix(id, old_lat, old_lng, new_lat, new_lng, new_address)
WHERE v.id = fix.id
  AND abs(v.latitude - fix.old_lat) < 1e-9
  AND abs(v.longitude - fix.old_lng) < 1e-9;

UPDATE public.venues AS v
SET address = fix.new_address,
    updated_at = now()
FROM (
  VALUES
    ('8595b8b6-3db0-46ca-b5af-97110d029e33'::uuid, 'Belgrade', 'Karađorđeva 44, Beograd 11010'), -- Bar44
    ('e26c20a3-8194-461c-9fca-6742f8610d79'::uuid, 'Belgrade', 'Žorža Klemansoa 27, Beograd 11000'), -- More Gastrošor
    ('f0c62d61-51dd-43c1-9df4-4d38a7242b76'::uuid, 'Belgrade', 'Braničevska 6, Beograd 11000'), -- Lentrecote Belgrade
    ('9467cef1-71f2-433c-a9ca-f868b4614a1f'::uuid, 'Belgrade', 'Bulevar vojvode Mišića 17, Beograd 11000'), -- Bigz 011
    ('186223b8-a7be-492c-a42c-b262298499e5'::uuid, 'Belgrade', 'Blue Centar, Španskih boraca 3, Beograd 11070'), -- Le Petit Bistro Blue Center
    ('94057824-27f0-4305-8800-9390bd94c9ec'::uuid, 'Belgrade', 'Terazije 13, Beograd 11000'), -- Echelon
    ('d1320efd-526e-4f96-8452-17d9b438dfca'::uuid, 'Belgrade', 'Nikole Spasića 3, Beograd 11000'), -- Nassau Bar
    ('10ecb7b6-ed15-46b5-b92b-21a33f02e0d5'::uuid, 'Belgrade', 'Braće Krsmanović 8, Beograd 11000'), -- Tavan Nightclub Belgrade
    ('70144e80-f8d4-46f9-8413-5cdb89468741'::uuid, 'Belgrade', 'Venizelosova 46, Beograd 11000'), -- Ginger
    ('15cb77aa-f3b8-4170-940d-b07a5acf96ce'::uuid, 'Belgrade', 'Kralja Petra 41, Beograd 11000'), -- ZAPPA BAR
    ('65e98e9d-a318-4596-8960-0a1a43423cc3'::uuid, 'Belgrade', 'Dalmatinska 44, Beograd'), -- Cigla & Krigla Pub
    ('691d2a12-7ca8-406e-ab66-a4b829cc6dde'::uuid, 'Belgrade', 'Karađorđev trg, Beograd 11080'), -- Lemon Chili
    ('d8c2b1dd-49b5-4583-a1e0-d803a1a99664'::uuid, 'Belgrade', 'Cetinjska 15, Beograd 11000'), -- PIVARA
    ('447e9b24-48d0-41ac-8449-7284b79e0581'::uuid, 'Belgrade', 'Džordža Vašingtona 40, Beograd 11000'), -- Martovski Cafe2
    ('c763633c-9b38-43b2-89ec-b9a2fda19bc2'::uuid, 'Belgrade', 'Venizelosova 29T, Beograd 11108'), -- Cocktail Bar & Tattoo studio
    ('49a57a2d-e4d7-4604-ad7e-10ca1b81b73c'::uuid, '20_44.nightclub', 'Karađorđeva 44, Beograd 11000'), -- 20_44.nightclub
    ('c825fb1d-5e9b-4bdc-abba-2a4d79d95b82'::uuid, 'Belgrade', 'Gospodar-Jevremova 6, Beograd 11000'), -- Leila Records
    ('7ae8c893-4557-4879-b713-3dddd403c827'::uuid, 'Gastro Bar Kaldrma', 'Žorža Klemansoa 29B, Beograd 11000'), -- Gastro Bar Kaldrma
    ('83d21f5f-8c9f-4cc0-a5c1-df436bba0cbe'::uuid, 'Mts Dvorana', 'Dečanska 14, Beograd 11000'), -- Mts Dvorana
    ('a68afccc-18ef-4847-9763-701349af6e92'::uuid, 'Belgrade', 'Francuska 23, Beograd'), -- Spell Bar
    ('bcbb3f9c-2e81-439f-8718-0b737f6badf2'::uuid, 'Rock & Beer', 'Dobračina 30, Beograd 11000'), -- Rock & Beer
    ('bc284ea0-01fe-434a-b780-6b7a3b21ace2'::uuid, 'LIFT Beograd', 'Cetinjska 15, Beograd 11000'), -- LIFT Beograd
    ('fcb75109-3d58-465a-bc27-814b4f9cad98'::uuid, 'Green Mill Pub', 'Rajićeva 14, Beograd'), -- Green Mill Pub
    ('3fe202ed-6e38-4dc3-b1a6-6a1b505ff51d'::uuid, 'Elizabeth Bristol', 'Karađorđeva 50, Beograd 11000'), -- Elizabeth Bristol
    ('f69e5b3b-943e-4bc0-82e2-71dc72b71325'::uuid, 'Belgrade', 'Sremska 2, Beograd 11000'), -- Beogradski Manijak
    ('85a20af8-6ce2-4fb7-be31-14291872acfd'::uuid, 'Belgrade', 'Bulevar Zorana Đinđića 106a, Beograd 11070'), -- Central Pub Belgrade
    ('07641bc9-8856-4e61-876a-37ae734f0e8e'::uuid, 'Belgrade', 'Pilota Mihaila Petrovića 53D, Beograd 11090'), -- Dub Gastro Pub
    ('05ad9368-456f-4443-89b5-8e23e8023657'::uuid, 'Belgrade', 'Dobračina 39, Beograd 11000'), -- Esthetic Joys Embassy / EJE
    ('bf162c4c-7851-4008-aa93-660854e2332b'::uuid, 'Belgrade', 'Jablanička 184, Beograd 11000'), -- Ko’Ko Bar
    ('8b2cd730-e991-4502-98ae-21fb0949f164'::uuid, 'Belgrade', 'Kneza Mihaila 54a, Beograd 11000'), -- Mama Shelter Belgrade
    ('a35bb2e2-3f4c-4482-9dae-16ca8981fe84'::uuid, 'Belgrade', 'Kneginje Ljubice 21, Beograd 11000'), -- Ljubica Beograd
    ('b586772d-a207-4e54-83f7-5c677b532f2e'::uuid, 'Belgrade', 'Kralja Milana 31, Beograd 11000'), -- Restoran Polet
    ('6db0dcfd-6704-4d15-9201-6d13c59f3783'::uuid, 'Belgrade', 'Karađorđeva 44, Beograd 11030'), -- Studio Stajga
    ('6598709c-0d61-4e38-b0b9-62ca1360c8ea'::uuid, 'Belgrade', 'Dositejeva 13, Beograd'), -- Wine Bar & Shop Quinta
    ('6fa1ff80-f1fd-4b69-932d-033fbe22c91b'::uuid, 'Kafe Bar Blaznavac', 'Kneginje Ljubice 18, Beograd 11000'), -- Kafe Bar Blaznavac
    ('65f39eed-e6d4-4c23-b907-75eb310ba37c'::uuid, 'Moon.Ze', 'Kej oslobođenja 29, Beograd 11080'), -- Moon.Ze
    ('92569a63-bcf2-49d0-b42b-f44d31735e07'::uuid, 'Pub Brod', 'Bulevar despota Stefana 36, Beograd'), -- Pub Brod
    ('81e5b655-ffe5-4ded-8e14-b0afc3a8a336'::uuid, 'Pričica Coffee Bar', 'Karađorđeva 36, Beograd 11000'), -- Pričica Coffee Bar
    ('6d141cca-11a2-44ca-b8c5-9222dfc28f50'::uuid, 'Nula pet _0.5', 'Dobračina 30a, Beograd 11158') -- Nula pet _0.5
) AS fix(id, old_address, new_address)
WHERE v.id = fix.id
  AND v.address = fix.old_address;

COMMIT;
