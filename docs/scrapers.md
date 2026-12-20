# Scrapers

The API imports Belgrade's events and venues from four sources. Each scraper
implements the `Scraper` interface (`apps/api/src/scrape/domain/scraper.interface.ts`)
and has a config in `scrape/domain/scraper-config.ts` (id, delays, image
policy, venue-type mapping, which event types to keep).

| Id | Source              | Code                                   | Reads                                  |
| -- | ------------------- | -------------------------------------- | -------------------------------------- |
| 1  | GoOut               | `scrapers/go-out/`                     | goout.rs API, categories restaurants, bars, clubs, splavovi, kafane |
| 2  | Guest List Serbia   | `scrapers/guest-list/`                 | guestlist-serbia.com pages             |
| 3  | Instagram (Apify)   | `scrapers/instagram/`, `instagram/`    | Venues' posts via Apify, parsed by OpenAI |
| 4  | EventZeka           | `scrapers/eventzeka/`                  | eventzeka.com pages only (robots.txt disallows `/api/`) |

## When they run

`ScrapeCronService` (server time): Monday 10:30 runs sources 1, 2 and 4;
Thursday 10:30 runs 1, 2, 3 and 4. Admins can also run all of them
(`GET /scrape`) or one (`GET /scrape/:scraperId`). After each run, past events
that have no matches are deleted with their pictures
(`CleanupService.deleteOldEvents`); events with matches stay. Then the
pictures the run saved are stored in R2 ([below](#pictures-from-sources)).

## One run

1. `ScraperService` loads the venues (with contacts) and events already in the
   database (`ScrapedDataService`).
2. The scraper returns venues and events.
3. `DuplicateCheckerService` drops what the database already has and points
   kept events at the stored venue's id.
4. `ScrapedDataService.saveScrapedData` upserts venues (by name), venue
   contacts and events (by title, venue and start). A picture is saved as
   the source links it. A venue already stored keeps its position unless it
   has none (0,0): sources' positions can be far off, and corrected ones
   (`data-fixes/20261218_venue_coordinates.sql`) must not be written back.
   A new venue takes reservations if it is a club, restaurant or tavern
   (`venueTypeTakesReservations`); a stored one keeps its setting, which a
   host may have changed. Venues imported before 18 December 2026 all took
   them (the column's default is true) until
   `data-fixes/20261218_venue_reservations.sql`, applied that day, switched
   imported bars, cafés and event venues off.
   `data-fixes/20261218_venue_reservations_by_venue.sql` then decides venue by
   venue from its Instagram bio, bio links and latest posts (an Apify scrape)
   and its events, and gives its contact the channels it names for
   reservations (its header lists the rules). It has not been applied yet.
   Imports with `SCRAPE_VENUE_CONTACTS=true` and the Instagram contact sync
   (`syncInstagramContacts`) overwrite a contact's channels with the
   source's.
5. Past events without matches are deleted, and their pictures in R2.
6. `ExternalPicturesService` stores the saved pictures in R2 and points the
   rows at them.

## EventZeka's events

EventZeka reads one day page per day, from today in Belgrade to 92 days ahead
(`events.daysAhead`), so every day the site lists is read: on 2 December 2026
its events reached 12 February. It keeps nightlife and live music
(`events.includeTypes`) whose start time is announced, then reads each kept
event's own page. On 2 December the day pages listed 885 events: 246 were
kept, 360 were of other types (arts and culture, learning, food, generic
events) and 279 had no start time yet. The site shows "Time not announced"
for those, and under it the venue's opening hours that day when it knows
them ("Venue opening hours: 23:30–04:00", the card's `venueHoursLabel`; only
day pages carry it). Such an event is timed by those hours: on 31 December
that added 30 nightlife and live events to the 65 with a time, many of them
New Year's Eve parties. The hours are the venue's, not the party's, so a pub
that opens at 08:00 lists its party from 08:00. Events with neither come in
on a later run once the site has a time.

Without a date filter the guest feed shows the next 10 days
(`EventsFeedService`); later events show when a guest picks their dates.

## Duplicates

`DuplicateCheckerService` with the scoring helpers in
`duplicate-checker/venue-similarity.ts`:

- **Venues** match on the same Instagram account or phone number, or on a
  weighted score of position (within 150 m), name, address and contact, or:
  - the same name (or alias) within 1 km;
  - the same name without filler words ("club", "bar", "kafana", "belgrade",
    …) within 300 m.

  Venue names are unique in the database, so a match must not be saved again
  under its own name.
- **Events** match on the same venue, a similar title and a start within
  2 hours.

## Venue types and positions

- Each source's categories map to `bar`, `club`, `restaurant`, `tavern`,
  `cafe` or `event_venue` (`venueTypeMapping`). EventZeka calls most venues
  just "venue": a club night makes its venue a club, and otherwise words in the
  name decide ("Jazz bar …" is a bar). The name also narrows EventZeka's broad
  categories: a kafana or konoba it files as a bar, restaurant or club is a
  tavern, a café it files with the restaurants is a café, and a billiard, jazz
  or sports "klub" is not a nightclub.
- A scrape never retypes a venue the database already has: the duplicate
  checker drops it before saving. A wrong type stays until it is fixed by hand.
  On 29 November 2026, 173 of the 643 imported venues had one (the Instagram
  scraper's were all "bar", GoOut's old rows were bars or restaurants, and
  EventZeka's were mostly `event_venue`);
  `apps/api/supabase/data-fixes/20261129_venue_types.sql` fixes them and says
  how each type was chosen. It has not been applied yet.
- A venue without a position is never put at the city centre. EventZeka
  venues with a street address are placed by Nominatim (`GeocoderService`,
  1 request/s, building-level results only); the rest are skipped.

## Pictures from sources

No event or venue picture stays a link to another site. Instagram's picture
URLs expire within days, and other sites change or drop theirs, so
`ExternalPicturesService` (`external-pictures/`) stores every `picture_url`
that isn't in the R2 bucket:

- It runs at the end of each scrape run and every hour at :40 (server time),
  which tries failed downloads again and takes what a run left. A run with
  nothing to store only reads the database.
- Each picture is downloaded (5 MB at most, as a browser asks for it),
  cropped to WebP like a host's upload (events 500×375, venues 200×200) and
  stored under the row's own key: `event-images/scraped/<eventId>/picture.webp`
  or `venue-images/scraped/<venueId>/picture.webp`. The update checks that
  `picture_url` is still the source's, so a host's upload made meanwhile is
  kept (the stored copy is then deleted).
- Venues go first, as their pictures stand in for their events', then
  upcoming events, then past ones; 200 a run.
- A picture that answers 404 or 410 is gone: `picture_url` is cleared, so the
  event shows its venue's picture, and the venue picture job can fill a
  venue's. Other failures (a timeout, a 5xx, a 403, a page that isn't a
  picture) are tried again every run and cleared after a day (Redis key
  `external-pictures:failing`).

The scraper configs' `imagePolicy` only says whether a source's picture is
saved (`STORE_IN_R2`) or left out (`KEEP_EMPTY`).

On 24 November 2026 it had 144 event pictures (106 from eventzeka.com, 26
from assets.tickets.rs, 12 from firebasestorage.googleapis.com) and 8 venue
pictures (framerusercontent.com, assets.tickets.rs) to move.

Admins can check and run it by hand:

- `GET /external-pictures/pending` counts the pictures still on other sites,
  by site, and how many are failing.
- `POST /external-pictures/store` runs it now; with `?dryRun=true` it
  downloads the pictures and saves nothing.

## Venue pictures

Most imported venues had no picture: EventZeka and Guest List Serbia give
none (`imagePolicy: KEEP_EMPTY`) and GoOut's are sometimes missing. On 24
November 2026, 463 of the 643 imported venues had none, and 442 of those had
an Instagram handle. Guests see the gap as an empty circle on event details
and on map pins.

`VenuePicturesCronService` (`venue-pictures/`) fills them every hour at :20
(server time), so a venue a scrape imports gets its picture within the hour.
For each imported venue (`scraper` set) whose `picture_url` is null or empty:

1. **A venue without a handle** is searched for by name on Google Maps,
   around its position, through Apify (`compass/crawler-google-places`, with
   the contacts enrichment, which reads each place's website). A place is
   the venue when it is open, within 300 m, and has the venue's name, as
   the duplicate checker compares names or differing only in spacing; within
   150 m, one name inside the other is enough. The handle is the Instagram
   profile the listing gives as its website, or else a profile its website
   links to whose handle is like the venue's name (a footer can link the
   agency that built the site). The handle is saved on the venue's contact,
   or on a new contact, unless another venue already has it
   (`venue-picture-rules.ts`).
2. **The profile picture** comes from Apify's `apify/instagram-profile-scraper`.
   The larger picture is downloaded (Instagram's picture URLs expire, so
   pictures are stored, never linked), cropped to 200×200 WebP and stored in
   R2 at `venue-images/scraped/<venueId>/instagram-profile.webp`. Instagram's
   blank avatar is skipped.
3. **Only an empty picture is filled.** The update checks that `picture_url`
   is still empty, so a host's upload is never replaced. Venues hosts created
   themselves are left to them.

Venues with an upcoming event go first. A run looks up at most
`VENUE_PICTURES_PROFILES_PER_RUN` profiles (default 200) and
`VENUE_PICTURES_GOOGLE_MAPS_SEARCHES_PER_RUN` venues on Google Maps (default
25); 0 turns that step off.

### Staying on Apify's free plan

Apify's free plan includes $5 of usage a month, and blocks the account
when it is used up until the next billing cycle starts, the weekly
Instagram posts scrape included. So the job spends only within a budget
(`apify-budget.ts`):

- A run with no venue due, which is most hourly runs, asks Apify nothing.
- Otherwise it first reads the account's usage in its billing cycle from
  Apify (`GET /v2/users/me/limits`, free). It spends only while that is
  under `VENUE_PICTURES_APIFY_BUDGET_USD` (default $3.50, leaving $1.50 for
  the posts scrape, about $0.25 a month, and manual runs), or under the
  account's own monthly limit if that is lower. 0 stops all spending. When
  the usage can't be read, nothing is looked up.
- Each run is sized to what is left and capped at it (`maxTotalChargeUsd`):
  $0.005 a profile and $0.03 a Google Maps search, about twice the free
  plan's prices in November 2026 ($0.0026 a profile; $0.004 a place, plus
  $0.002 for its contacts and up to $0.002 for its details). The Google Maps
  actor takes no run capped below $0.50, so venues without a handle wait
  until that much is left. The usage is read again after a Google Maps run.
- What was tried waits before it is tried again (Redis key
  `venue-pictures:tried`): 30 days when nothing was found (no listing, no
  profile, no picture), 7 days after a failed download, and 6 hours after a
  failed Apify run or upload. A run stopped by its cap or timeout counts the
  venues it didn't reach as failed, not as having nothing.

The first backfill of 441 profiles and 21 searches costs about $1.70 and
takes about three hourly runs. After that the job pays only for the venues
new scrapes import and for misses tried again after 30 days, about $1 a
month at most.

Admins can check and run it by hand:

- `GET /venue-pictures/missing` counts the venues without a picture and
  shows the Apify usage against the budget (`apifyBudget`). It is free:
  nothing is looked up.
- `POST /venue-pictures/fill` runs the job now, within the same budget.
  With `?dryRun=true` it looks the venues up and downloads their pictures but
  saves nothing (no picture, handle or retry record); Apify still charges for
  the lookups.

The older manual refreshes (`POST /instagram/refresh-logos/:scraper` and a
host's `POST /venues/:id/refresh-instagram-picture`) read profiles through
storiesig.info in Puppeteer instead, and replace the picture a venue has.

## Venue capacity

Every venue has a size category that the discovery filter uses (rules in
[business-logic.md](business-logic.md)). Research classifies venues; admins
correct them on the dashboard's Capacity page, and research never changes a
venue an admin classified (`capacity_status` manual). The research runs as a
script, never against production writes: it reads Supabase and writes files,
and a person applies its data fix in the SQL editor.

```
pnpm --dir apps/api venue-capacity:research --dry-run
pnpm --dir apps/api venue-capacity:research --batch 20 --max-charge 0.5 \
  --maps-dataset <file or Apify dataset id> --instagram-dataset <…> \
  --evidence supabase/data-fixes/20261220_venue_capacity_pilot_evidence.json \
  --sql supabase/data-fixes/<date>_venue_capacity.sql
```

What it does, per run (`src/venue-capacity/research/`):

1. Picks the batch: imported venues with upcoming events, clubs first, then
   event venues, bars, taverns, restaurants and cafés, the most events first
   (`--types`, `--all-venues`, `--include-host-venues`, or `--venues <ids>`).
   It skips venues classified by hand, venues researched in the last 180 days
   (`--refresh-days`) and venues whose last run failed (`--retry-failed`).
2. Reuses what earlier Apify runs found: their datasets are read free, by id
   or from a file (`--maps-dataset`, `--instagram-dataset`), and each run's
   own dataset is kept in `out/venue-capacity/datasets/`. A venue is looked up
   on Google Maps once; the 18 Dec 2026 coordinates run gives most venues
   their place id, so the lookup reads that place instead of searching.
3. Looks the rest up in one Apify run of `compass/crawler-google-places`
   (place details, 10 most relevant reviews without reviewers' data, 8
   photos), capped with `--max-charge`, after checking the account's usage
   for the billing cycle (free). `--dry-run` shows the batch and the cost and
   does nothing else; `--no-apify` uses only what is on disk.
4. Matches the venue to its place with the venue pictures job's rules (its
   name within 300 m), comparing Cyrillic names in Latin letters, and takes
   its own search's result within 60 m whatever Google calls it ("Tram Pub").
   A result for its name farther away is reported for review (Freestyler's is
   2.9 km off: its stored position is neither of its seasonal locations), and
   two venues on one Google place are flagged as a possible duplicate.
5. Reads the venue's own website politely (robots.txt, 10 s timeout, the home
   page and three related pages), its Instagram bio and posts, the Google
   description, details and reviews, and its events' descriptions, and finds
   capacity statements in Serbian, English and Russian
   (`capacity-mentions.ts`): "kapacitet 1.200 ljudi" is a capacity, "300
   sedećih mesta" a seated one, "proslave za 100 ljudi" only a lower bound,
   and "bilo je 500 ljudi" attendance. Tables, booths, parking spaces, ages,
   prices, times and minimum groups are left out.
6. Adds the evidence file a researcher writes (`--evidence`): checked sources
   the script can't read (listings, articles), estimates from photos, the
   ids of automatic evidence to reject, notes and review reasons.
7. Classifies (`capacity-assessment.ts`): an official stated capacity is the
   verified one, HIGH (the largest hall when there are several); otherwise
   stated figures and estimates give a range classified by its lowest
   supported category, MEDIUM when two independent sources (source and site)
   agree and LOW otherwise; otherwise lower bounds give LOW; otherwise
   UNKNOWN. Sources two categories apart, a lower bound above the estimate,
   UNKNOWN with upcoming events and LOW next to the L threshold go to review
   (`needs_review`).
8. Writes `out/venue-capacity/results.json` (every venue researched so far,
   with its evidence and photos), `results.csv`, `log.jsonl` (each run's
   outcome per venue: success, uncertain or failed) and `data-fix.sql`, which
   never changes a venue classified by hand or renamed since, and is safe to
   run twice.

Follower counts, review counts and Google's popular times are never used as
a size.

**Pilot, 20 Dec 2026.** 20 venues with 147 of the 398 upcoming events (11
clubs, 5 event venues, 4 bars). Apify charged $0.294 (20 places with details,
197 reviews, 150 photos: $0.0147 a venue); the earlier datasets were reused
free. The script alone classified 3, from official sites and posts; with
checked listings and estimates from photos: XS 1, S 5, M 5, L 5, XXL 2,
UNKNOWN 2 (2 HIGH, 3 MEDIUM, 13 LOW, 2 UNKNOWN), 8 left for review.
`data-fixes/20261220_venue_capacity_pilot.sql` and its evidence file hold
them; neither is applied.

**Costs of a full run.** Apify, at the pilot's settings: about $1.95 for the
131 other venues with upcoming events and $9 for all 610 remaining imported
venues; dropping reviews makes it about $0.01 a venue. The free plan's $5 a
month is shared with the venue pictures job (which stops at $3.50) and the
Instagram posts scrape, so a big run waits for a new billing cycle or a paid
plan. The pilot's checking that the script can't do (web searches, reading
listings, looking at photos) was done by an AI agent in a Claude Code session.
Done through the Claude API, it would take an estimated 25k input and 2.5k
output tokens, two web searches and one contact sheet of photos (about 3,150
image tokens) a venue: about $0.10 a venue on Claude Sonnet 5.5 ($2/$10 per
million tokens, plus $10 per 1,000 searches), $0.02 on Claude Haiku 5.5 and
$0.17 on Claude Opus 5.5 (prices of 20 Dec 2026).

## Adding a source

1. Add the source to `ScraperSource` and `SCRAPER_CONFIGS` with a new id.
2. Write a service implementing `Scraper` under `scrapers/<source>/`, with a
   spec over saved pages (see `eventzeka-scraper.service.spec.ts`).
3. Register it in `scrape.module.ts`, `ScraperService` and the cron.
4. Check one run against the live site without saving (a dry run) before it
   runs on a schedule.
