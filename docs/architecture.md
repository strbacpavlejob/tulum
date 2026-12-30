# Architecture

## Monorepo

A pnpm workspace (`pnpm-workspace.yaml`) with Turborepo for `dev`, `build`,
`lint` and `test` across apps. Node 22, pnpm 10.

| Path            | What it is                                                                 |
| --------------- | -------------------------------------------------------------------------- |
| `apps/api`      | NestJS API (`tulum-api`): every read and write of app data, scrapers, chat |
| `apps/mobile`   | Expo app (`tulum-app`) for guests; launched as a web app, native later     |
| `apps/host`     | Next.js site (`tulum-host`): landing pages and the venue host dashboard    |
| `loadtest/`     | k6 load-test kit and staging seed SQL ([README](../loadtest/README.md))    |
| `scripts/`      | Test browser and emulator launchers, read-only API proxy, poster kit       |
| `docs/`         | This documentation                                                         |
| `knip.jsonc`    | Dead-code check for the whole workspace ([refactoring.md](refactoring.md)) |
| `eslint-rules/` | The shared ESLint rule for file and folder names ([conventions.md](conventions.md)) |

## How the parts talk

```
 guests ──► apps/mobile (Expo web / native) ──┐  Clerk session token
                                              ├─► apps/api (NestJS) ──► Supabase Postgres (service role)
 hosts ───► apps/host (Next.js) ──► /api/* ───┘        │   │   └──► Redis (feed cache, socket.io adapter)
            route handlers (Clerk check,               │   └──────► Cloudflare R2 (pictures)
            then forward to the API)                   └──────────► GoOut, Guest List Serbia, Apify/Instagram,
                                                                     EventZeka, OpenAI, Nominatim (scrapers),
                                                                     Apify/Google Maps (venue pictures)
 Clerk ──webhooks──► Supabase edge functions (apps/host/supabase/functions: create-user, delete-user)
```

- **Auth.** Clerk everywhere. The apps send `Authorization: Bearer <Clerk
  session token>`; `ClerkAuthGuard` (global) verifies it and `@UserId()` reads
  the verified id. `@Public()` routes accept anonymous callers. Admin routes use
  `AdminGuard`. The chat socket verifies the token in its handshake. See the
  `tulum-clerk-api-auth` skill before touching any of this.
- **Data.** Only the API talks to Supabase, with the service-role key. The host
  dashboard's `app/api/*` route handlers check the Clerk session and forward to
  the API with `callTulumApi` (`apps/host/lib/nestjs-client.ts`, `TULUM_API_URL`).
  The schema and migrations live in `apps/api/supabase/` (`schema.sql`,
  `migrations/`, `data-fixes/`).
- **Users.** Clerk's webhooks create and delete the `users` row through the two
  edge functions; the API also provisions a missing row on first use
  (`UserProvisioningService`).
- **Realtime.** Chat runs on socket.io (`ChatsGateway`) with a Redis adapter so
  several API instances share rooms; the inbox gets pushed updates.
- **Observability.** Sentry in the API and the app; Swagger JSON is public at
  `/api-json` on the API.

## apps/api

NestJS 11, one module per feature under `src/`:

| Module            | Responsibility                                                         |
| ----------------- | ---------------------------------------------------------------------- |
| `events`          | `EventsFeedService` (public feed and details, cached), `EventsCrudService` (host dashboard CRUD), check-in sessions (`EventsController`) |
| `tickets`         | Joining events, guest lists (paged)                                    |
| `guests`          | `GuestsService` (profile, onboarding, photos), `SwipeDeckService` (the Matches deck) |
| `matches`         | Swipe decisions (atomic RPC with the like limit), matches              |
| `chats`           | Chats, messages, the socket gateway, inbox push, Redis adapter         |
| `guest-safety`    | Blocks, reports, visibility rules                                      |
| `reports`         | Admin view of guest reports                                            |
| `retention`       | Consent log (launch email), attribution (first event, QR poster, sticker) |
| `users`           | `/users/me`, provisioning, account deletion                            |
| `venues`, `favorites`, `settings`, `statistics` | What their names say                     |
| `cleanup`         | Archiving expired matches, deleting past events and their pictures (admin and after scrapes) |
| `scrape`, `instagram`, `duplicate-checker`, `geocoder` | Imports, see [scrapers.md](scrapers.md) |
| `venue-capacity`  | Venue size categories, the discovery filter (a feature flag the feed reads), admins' overrides, and the research script (`research/`), see [business-logic.md](business-logic.md) and [scrapers.md](scrapers.md#venue-capacity) |
| `venue-pictures`  | The hourly job that gives imported venues their Instagram profile picture within an Apify budget, see [scrapers.md](scrapers.md#venue-pictures) |
| `external-pictures` | Stores in R2 the event and venue pictures scrapers link from other sites, after each scrape and hourly, see [scrapers.md](scrapers.md#pictures-from-sources) |
| `instagram-posts` | Posts the week's events on Tulum's Instagram as carousels, Monday to Friday evenings, and the next 48 hours' events as Stories three times a day; an event is promoted once per channel and a venue at most three times a week, through a history in `social_media_publications`. See [instagram-posts.md](instagram-posts.md) |
| `social-videos`   | Renders a short video of upcoming events daily with Remotion (`apps/api/video-composition`), publishes it as an Instagram Reel with a track from Instagram's music library, then deletes its file; renders TikTok videos an admin asks for on the dashboard, to post by hand. See [social-videos.md](social-videos.md) |
| `supabase`        | `SupabaseService` (the client), `ScrapedDataService` (scraper reads and writes), `scraped-rows.ts` (pure row mapping) |
| `r2`, `redis`     | Storage and cache clients                                              |
| `seed`            | Development seed data                                                  |
| `common`          | Guards, decorators, shared rules (`like-limit.ts`, `checkin-radius.ts`, `paging.ts`, time helpers), `in-chunks.ts` (long `.in()` id lists in slices: PostgREST echoes the URL in a response header, which fails past Node's 16 KB limit) |

Conventions: business rules live in the API (and in Postgres functions for
atomic ones), not in the clients. Controllers stay thin; a service per
responsibility; pure rules in plain modules with their own specs.

## apps/mobile

Expo SDK 58, React Native 0.88, Expo Router, NativeWind 4, Zustand
(`src/store/use-store.ts`), Clerk (`@clerk/expo`). Shipped first as a static
web export on Vercel (mobile.tulum-app.com); Android and iOS builds follow.

The code is in `src/`; `assets/`, `scripts/` and the configs stay at the app
root ([conventions.md](conventions.md#folder-structure)).

- `src/app/`: routes only. `(auth)/` sign-in, email and password, sign-up, onboarding;
  `(tabs)/` the feed (`index`), tickets, matches, inbox, profile;
  `event-details/[id]`; `e/[id]` (the QR join link); `v/[id]` (a venue
  sticker's link: the venue's event that is on, or its events on the map).
- `src/components/<screen>/`: pieces of one screen (`profile/`, `matches/`,
  `inbox/`, `event-details/`, `onboarding/`, `birthday-picker/`,
  `listings-map/`, `profile-info/`, `welcome/`). `src/components/sign-in-prompt/`
  is the one sign-in prompt for guests without an account, opened from
  anywhere with the store's `openSignInPrompt`. `src/components/ui/` is the
  shared UI kit (react-native-reusables); keep it, even where a component is
  unused.
- `src/components/map/`: native maps are Leaflet pages in WebViews;
  `*.web.tsx` / `*.native.tsx` files are picked by platform. The web maps draw
  their basemap with MapLibre GL in a Leaflet layer
  (`listings-map/leaflet-web.ts`) from OpenFreeMap's OpenStreetMap tiles,
  which need no key; `map/styles/{light,dark}.json` are Tulum's styles (from
  OpenFreeMap's Positron and Dark, recolored to MapTiler Dataviz). The native
  maps still load MapTiler raster tiles (`EXPO_PUBLIC_MAPTILER_KEY`).
- `src/lib/api.ts`: the API client (all fetches). `src/lib/geo.ts`: distance
  helper. `src/lib/current-position.ts`: every position read goes through it
  (on the web, expo-location alone returns the first position again).
  `src/lib/i18n.ts`: EN, SR and RU strings.
- Never put a non-route file under `src/app/`: Expo Router would make it a
  route.

## apps/host

Next.js 16 (App Router), Tailwind 4, shadcn/ui, Clerk (`@clerk/nextjs`),
i18next (`locales/{en,sr,ru}`), MapLibre maps (CARTO's Positron and Dark
Matter styles with water, land and road tints from OpenFreeMap's tiles,
`lib/map-styles/`).

- Public pages: `/` and `/guest`, `/host`, `/support`, privacy, terms,
  `/delete-account`, `/child-safety`. Copy lives in `lib/public-pages-copy.ts`
  and the locale files. A venue's sticker page, `/venue-stickers/{venueId}`
  (`components/venue-stickers-page/`, its own copy in three languages), is
  public too and renders on the server from the API's public
  `GET /venues/:id/public`.
- Dashboard (`app/(protected)/`): dashboard, events, venues, map, and for
  Tulum admins reports, videos ([social-videos.md](social-videos.md#dashboard-page)),
  QR stickers, venue outreach and venue capacity ([business-logic.md](business-logic.md)).
  `proxy.ts` puts these behind Clerk sign-in.
- `components/<feature>/` holds a dashboard feature's pieces:
  `venue-dialog/`, `event-dialog/`, `events-table/`, `event-stats/`,
  `events-map/`, `venues-page/`, `reports-page/`, `social-videos-page/`,
  `stickers-page/`, `outreach-page/`, `capacity-page/`,
  `venue-stickers-page/` (the public sticker page).
  `components/common/` holds shared form pieces (`image-upload`,
  `location-picker`, `use-image-file`, `venue-picker`). `components/ui/` is the shadcn kit;
  keep it.
- `lib/api-client.ts`: browser calls to the site's own `/api/*` routes.
