# Deployment

Pushing to `main` deploys. There is no staging deploy of the apps yet, so
review and check before merging.

| Part            | Host     | Project / service | Builds from      | Address                                   |
| --------------- | -------- | ----------------- | ---------------- | ----------------------------------------- |
| Site and dashboard | Vercel | `tulum`           | `apps/host`      | https://tulum-app.com                     |
| Guest web app   | Vercel   | `tulum-mobile`    | `apps/mobile` (`expo export --platform web`) | https://mobile.tulum-app.com |
| API             | Railway  | `tulum-api` (production) | `apps/api` | https://api.tulum-app.com (custom domain since 24 November 2026; https://tulum-api-production.up.railway.app still answers) |
| Database, edge functions | Supabase | one project for every environment | `apps/api/supabase`, `apps/host/supabase/functions` | |
| Auth            | Clerk    | production instance (`clerk.tulum-app.com`) for the deployed apps once their keys are switched; development instance for local work | | |
| Pictures        | Cloudflare R2 | bucket `tulum-images` | uploads from the API | https://img.tulum-app.com (`R2_PUBLIC_URL`) |
| Scraping actors | Apify    | free plan, one account | runs started by the API | https://console.apify.com |
| Instagram posts | Meta     | an app with the Instagram API, Tulum's account | posts from the API | https://developers.facebook.com/apps |

## Vercel (site and web app)

- Each push to `main` builds both projects; a project the push doesn't touch
  reports "Skipped - Not affected".
- Installs run `pnpm install --no-frozen-lockfile` from the workspace
  `pnpm-lock.yaml`, over the `node_modules` of the previous build (Vercel
  restores its cache), so a dependency change must update the lockfile in the
  same commit, and which copy of a package pnpm hoists can differ from a fresh
  install.
- `@hookform/resolvers` imports `zod` without declaring it, so it used whichever
  zod pnpm had hoisted. Remotion brought zod 4.6.7 beside the site's 4.4.3, and
  on 30 November the site's build failed type-checking the forms'
  `zodResolver` calls. The root `pnpm.packageExtensions` makes zod its peer, so
  it always gets the site's own.
- The site's `next build` type-checks every `.ts` file in `apps/host`, which is
  why `apps/host/tsconfig.json` excludes the Deno edge functions.
- One `@types/react` version for the whole workspace (root `pnpm.overrides`):
  two copies broke the site's build before (BUG-053).

## Railway (API)

- Builds `apps/api` on its own, with root directory `apps/api` and the watch
  path `/apps/api/**` (watch paths match from the repository root). A push that
  changes nothing under `apps/api` is skipped.
- The start command (`node dist/main`) is set in the service settings. Config
  as Code files are not used (Railway stops reading them on 1 December 2026).
- **The workspace lockfile isn't used**: pnpm comes from `apps/api/package.json`
  (`packageManager`) and every dependency resolves to the newest version in
  its range. A local `nest build` can pass while Railway's fails (BUG-054), so
  check type changes against the newest in-range typings.

## Supabase

- **Migrations** in `apps/api/supabase/migrations/` and data fixes in
  `data-fixes/` are applied by hand, in order, by a maintainer, in the SQL
  editor. AI agents never apply them (Supabase is read-only for agents).
  Apply a migration before deploying code that needs it, or make the code
  tolerate its absence (several do: they answer 503 or fall back).
- **Venue capacity**: apply `migrations/20261220081430_venue_capacity_classification.sql`
  (venue size columns and the `feature_flags` table; the filter starts off),
  then research data fixes such as
  `data-fixes/20261220_venue_capacity_pilot.sql`. The API before the
  migration reads the filter as off, and the dashboard's Capacity page says
  the migration is missing. Turn the filter on from that page (or by SQL, see
  the migration) only once enough venues are classified: venues still
  UNKNOWN drop out unless "include unknown" is on.
- **Matches deck order**: apply
  `migrations/20261226102916_swipe_deck_late_arrivals_last.sql`. It replaces
  `get_swipe_deck` with the same signature, so the API and the apps need no
  change and work before and after it. Until it is applied, a guest who
  checks in during the same 10-minute wave as the last guest a viewer has
  loaded can stay off that viewer's deck until it loads again from the start
  (a filter change or an app restart). To roll back, run `get_swipe_deck`
  from `20261111210742_paged_swipe_deck_and_guest_list.sql` again.
- **Instagram ledger**: apply
  `migrations/20261230134017_social_media_posts.sql` (the
  `social_media_posts` table and its guard trigger). The API works before
  it: posts, stories and reels go out unrecorded, and the log says
  `instagram-content.ledger-missing` once per process. To roll back, the
  migration's last lines drop the table and its function.
- **Edge functions** `create-user` and `delete-user` (Clerk webhooks) live in
  `apps/host/supabase/functions` and are deployed by a maintainer with the
  Supabase CLI (`pnpm exec supabase functions deploy <name>`, the CLI is a root
  dev dependency), after setting their secrets: each endpoint has its own
  Clerk signing secret, and `CLERK_FRONTEND_API` is the host name without
  `https://`. Both Clerk instances send to the same two functions, so
  `CLERK_CREATE_USER_SIGNING_SECRET` and `CLERK_DELETE_USER_SIGNING_SECRET`
  each hold the development and the production endpoint's secret, separated
  by a space; a request signed with either passes.

## Clerk

The Clerk app `tulum-demo` has two instances:

| Instance    | Used by                                         | Frontend API                          |
| ----------- | ----------------------------------------------- | ------------------------------------- |
| Development | local work and debug builds; caps at 100 users  | `useful-serval-81.clerk.accounts.dev` |
| Production  | the deployed site, web app and API              | `clerk.tulum-app.com`                 |

Production keys only work on `tulum-app.com` and its subdomains, so local
`.env` files keep the development keys.

**Keep the two instances alike.** Their settings were identical when
production was set up (27 November 2026): sign-up with an email address and
a password, the address confirmed with an email code; first and last name
required; username turned off (the same day: a required username sent first
Google sign-ups to Clerk's hosted page, which then went to the site); Google;
Device Trust, so a password sign-in on a new device asks for an email code.
In the browser, Google sign-in redirects in the same tab and comes back to
`/sso-callback`, which also finishes a sign-up Clerk still needs a field for
(`apps/mobile/src/app/(auth)/sso-callback.tsx`). Change a setting in both dashboards. The one
deliberate difference is Apple: on in development (Clerk's shared
credentials), off in production until it has Apple credentials, so Clerk's
sign-in form on the site shows no Apple button there. The guest app hides
its Apple button in both (`apps/mobile/src/lib/sign-in-options.ts`); turn
both back on together. Production also has:

- **DNS:** five CNAME records in Cloudflare, all DNS only: `clerk`,
  `accounts`, `clkmail`, `clk._domainkey` and `clk2._domainkey` (targets in
  Clerk → Domains). Clerk issues the certificates once they verify.
- **Google:** its own OAuth client, "Clerk production (tulum-app.com)", in
  the Google Cloud project Tulum (`tulum-483210`), with the consent screen
  published (External, In production; basic scopes need no Google review).
  Redirect URI `https://clerk.tulum-app.com/v1/oauth_callback`, origins
  `https://tulum-app.com` and `https://mobile.tulum-app.com`. Its client ID
  and secret go in Clerk → SSO connections → Google (Use custom credentials).
  The development instance uses Clerk's shared Google credentials.
- **Webhooks:** `create-user` (`user.created`) and `delete-user`
  (`user.deleted`), pointing at the same Supabase functions as development's.
- **Native apps:** `tulumapp:///(auth)/sso-callback` in the redirect
  allowlist (production refuses SSO redirects to unlisted app URLs).
- **Supabase integration** turned on, as in development.

Not copied: users (production started empty, so everyone signs up again and
gets a new user ID) and development's `supabase` JWT template, which no code
uses and which would need the Supabase JWT secret.

**Switching the deployed apps to production.** In each service, replace the
development keys with production's (Clerk → API keys, production instance),
then redeploy:

- Railway `tulum-api`: `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
- Vercel `tulum` (site and dashboard): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and
  `CLERK_SECRET_KEY`.
- Vercel `tulum-mobile` (web app): `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`, read
  at build time.

Until all three run with the new keys, the API refuses the other instance's
sessions. Signed-in people are signed out and sign up again; an admin flags
their new account in Supabase (`users.is_admin`).

## Apify

The API runs three public Apify actors with one account's token
(`APIFY_API_TOKEN`): `apify/instagram-scraper` for the weekly Instagram posts
scrape, and `apify/instagram-profile-scraper` and
`compass/crawler-google-places` for venue pictures. All three charge per
event, and the free plan can run them: no actor needs renting or turning
on. The free plan includes $5 of usage a month, needs no card, and blocks
the account until the next cycle once it is used up, so the venue picture
job keeps to a budget ([scrapers.md](scrapers.md#staying-on-apifys-free-plan)).

Setting it up, or checking it:

1. **Account.** Sign in at https://console.apify.com. The token in Railway
   belongs to one account; that account's plan and usage are what count.
2. **Token.** Settings → API & Integrations
   (https://console.apify.com/settings/integrations) → Personal API tokens.
   Use the default token, or "Create a new token" (it is shown only once).
   A token with "Limit token permissions" turned on must still be able to
   run actors, read their runs' default datasets and read the account's
   usage; check the last with
   `curl -H "Authorization: Bearer <token>" https://api.apify.com/v2/users/me/limits`.
   Without usage, the job looks nothing up.
3. **Railway.** In the `tulum-api` service's Variables set `APIFY_API_TOKEN`,
   with `APIFY_API_POSTS_LIMIT` and `APIFY_API_ONLY_POSTS_NEWER_THAN_IN_DAYS`
   for the posts scrape; the API doesn't start without these three. The
   venue picture job's settings are optional:
   `VENUE_PICTURES_APIFY_BUDGET_USD` (default 3.5),
   `VENUE_PICTURES_PROFILES_PER_RUN` (200) and
   `VENUE_PICTURES_GOOGLE_MAPS_SEARCHES_PER_RUN` (25). Saving variables
   redeploys the service.
4. **Limit.** Billing → Limits (https://console.apify.com/billing#/limits)
   shows the account's monthly usage limit. The job stays under it and under
   its own budget, whichever is lower, so lowering the limit there also
   lowers what the job spends.
5. **Check.** After a deploy, `GET /venue-pictures/missing` (admin) shows
   `apifyBudget`: the usage, the ceiling and when the cycle ends. If it is
   null, the token can't read the usage. Billing → Current period, and each
   run under Runs, show what was spent.

## Instagram

The weekly posts and the Stories need `INSTAGRAM_ACCESS_TOKEN` on the
`tulum-api` service: a token for Tulum's professional Instagram account
(tulum_app) from the Meta app Tulum Posts, plus `INSTAGRAM_USER_ID`, the
account's ID. Without the token both are off. The Stories also need the
publishing history's migration
(`20261126213507_social_media_publications.sql`); until it is applied they
don't go out, and the posts go out without the history. Posts, stories
and reels are in Serbian unless `INSTAGRAM_LANGUAGE` is `EN` or `RU`, and
put the venues with the most Instagram followers first once the followers'
migration (`20261202201116_venue_contacts_instagram_followers.sql`) and its
data fix are applied. Setting it up, the optional variables
(`INSTAGRAM_POSTS_*`, `INSTAGRAM_STORIES_SCHEDULE`, `_EVENTS`,
`_WINDOW_HOURS`, `INSTAGRAM_VENUE_TAGS`, `INSTAGRAM_STORY_MENTIONS`,
`INSTAGRAM_DAILY_LIMIT`,
`INSTAGRAM_PUBLISH_DELAY_MINUTES`) and the checks before the first post are
in [instagram-posts.md](instagram-posts.md#setup). The app's Unified login
token never expires; a token that stops working is reported in the logs.
Everything published gets a row in the ledger (its migration above), whose
expiries `INSTAGRAM_WEEKLY_EXPIRES_AT` (06:00) and
`INSTAGRAM_SEASONAL_GRACE_HOURS` (6) set, and an hourly job settles the
publications without a clear outcome; it only reads Instagram. Taking
expired posts down is off until `INSTAGRAM_CLEANUP_ENABLED=true`, and then
only lists them for a person until `INSTAGRAM_CLEANUP_METHOD=api` (with
`INSTAGRAM_DELETE_ACCESS_TOKEN`, a Facebook Login user token; optional
`INSTAGRAM_CLEANUP_INTERVAL_MINUTES`, `_MAX_PER_RUN`, `_MAX_ATTEMPTS`).
Venue features (one evergreen post per venue, three a week by default,
`INSTAGRAM_VENUE_FEATURES_SCHEDULE`, `off` to stop) need the ledger's
migration and go out only then; apply the followers' migration and data
fix first for the most-followed venues to come first.
The promotion history's channels
(`20261230203512_social_media_publications_channels.sql`) go after the API
that knows them is deployed, never before: the API before it claims with
the key the migration removes. Until it is applied an event is promoted
once in any channel, as before. `INSTAGRAM_VENUE_WEEKLY_LIMIT` (1 to 20,
default 3) caps a venue's stories and group posts a week. Monday's post is
the weekly overview, venues and their events on list slides, unless
`INSTAGRAM_WEEKLY_OVERVIEW=off`
([instagram-content-lifecycle.md](instagram-content-lifecycle.md#weekly-overview)).
Each post's insights (reach, shares, saves, follows) are read daily at
05:20 into `social_media_post_insights` once its migration
(`20270102150000_social_media_post_insights.sql`) is applied and the
token comes from a configuration with `instagram_manage_insights`; until
then a run stops at Instagram's first refusal. `INSTAGRAM_INSIGHTS=off`
stops it ([instagram-posts.md](instagram-posts.md#insights)).
`INSTAGRAM_ENABLED=false` stops every scheduled Instagram job at once:
posts, stories, the New Year campaign, reels, venue features, the
insights and the cleanup; the admin routes still work
([instagram-content-lifecycle.md](instagram-content-lifecycle.md)).

Instagram warned the account for automated behaviour on 14 December 2026,
and the Instagram jobs were paused that morning with
`INSTAGRAM_POSTS_SCHEDULE`, `INSTAGRAM_STORIES_SCHEDULE`,
`INSTAGRAM_NEW_YEAR_POSTS` and `INSTAGRAM_NEW_YEAR_STORIES` set to `off`
and `SOCIAL_VIDEO_ENABLED` to `false`. Delete those variables to start
them again, after the lighter defaults
([how much the account publishes](instagram-posts.md#how-much-the-account-publishes))
are deployed.

The reels use the same token and are on by default: rendered at 09:00 on
Monday, Wednesday and Friday and published from 12:00, up to 20 minutes
later, with a track from Instagram's music library
(`SOCIAL_VIDEO_ENABLED=false` stops them). They need their migration
(`20261130105932_social_media_videos.sql`, applied). The first render
after each deploy downloads Chrome Headless Shell (about 100 MB) and bundles
the composition; a render then takes about 1.2 to 2.5 GB for two or three
minutes, in a child process of the API. See
[social-videos.md](social-videos.md).

## DNS

tulum-app.com's DNS is on Cloudflare since 24 November 2026 (registered at
Namecheap, nameservers `guss` and `jacqueline.ns.cloudflare.com`). The apex,
`www` and `mobile` point at Vercel, `api` at Railway (DNS only, with Railway's
`_railway-verify.api` TXT record), and `img` is the R2 bucket's custom domain
(proxied, managed by R2). Clerk production's five CNAME records (`clerk`,
`accounts`, `clkmail` and two `_domainkey`) are DNS only: proxied, Clerk
can't verify them or issue their certificates.

## Checking that a push went live

No logins are needed:

1. **Statuses.** `https://api.github.com/repos/strbacpavlejob/tulum/commits/<sha>/status`
   lists "Vercel – tulum", "Vercel – tulum-mobile" and "tulum-api - tulum-api".
   A Railway "Success" alone isn't proof: a skipped deploy reports it too.
2. **API.** Swagger JSON at `/api-json` is built from the running code: a new
   route or DTO name there proves the deploy. With the Railway CLI linked,
   `railway deployment list --json` shows each deployment's status and skip
   reason.
3. **Site.** The `age` header on https://tulum-app.com/guest shows how old the
   cached page is; a new route answers 404 until it deploys.
4. **Web app.** The page at https://mobile.tulum-app.com/ lists its
   `/_expo/static/js/web/*.js` bundles; search them for a string from the change.

Expect the site in about 3 minutes, the web app in about 5 and the API in 1–6.

## Rolling back

- Vercel: promote the previous deployment of the project (instant).
- Railway: redeploy the previous deployment from the service's history.
- A migration has no automatic rollback: write the reverse SQL with it.
