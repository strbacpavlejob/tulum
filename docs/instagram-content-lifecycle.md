# Instagram content lifecycle

What becomes of everything the API publishes on @tulum_app: how long it
stays up, the ledger that records it, how publications without a clear
outcome are settled, and the posts from before the ledger. The publishing
jobs themselves are in [instagram-posts.md](instagram-posts.md) and
[social-videos.md](social-videos.md); the code is in
`apps/api/src/instagram-posts/instagram-content-*.ts`.

Built in phases, one pull request each:

| Phase | What | State |
| ----- | ---- | ----- |
| 1 | The ledger, lifecycles and expiries, recovery of unclear publications, the snapshot of older posts | PR #73 |
| 2 | Cleanup job: a manual removal list by default, API deletion behind a flag that is off, dry run, `INSTAGRAM_ENABLED` for every Instagram job | [Cleanup](#cleanup) |
| 3 | Evergreen venue features, three a week | [Venue features](#venue-features) |
| 5 | Promotion history per channel and week, 3 promotions per venue a week | [Promotion history](#promotion-history) |
| 4 | The weekly overview, grouped by venue, 10 slides | [Weekly overview](#weekly-overview) |
| 6 | Reels: their lifecycle through the cleanup, their events in the promotion history and the venue limit (reels stay off in production) | [Reels](#reels) |
| 7 | Seasonal campaigns in general | after 15 January 2027 |
| 8 | Remaining tests and rollout | |

## Lifecycles

Each job sets its content's lifecycle when it makes it
(`instagram-content-lifecycle.ts`). The ledger keeps it, and it never
changes afterwards.

| Lifecycle | Content | Expires | Taken down |
| --------- | ------- | ------- | ---------- |
| `evergreen` | Venue features (phase 3) | Never | Never |
| `weekly` | The weekly carousels (Monday's week post and the groups' posts), the week's and the groups' reels | The Monday after its Belgrade week (Monday to Sunday), at 06:00 | When due (phase 2) |
| `seasonal` | The New Year campaign's carousels | When the campaign ends, plus 6 hours: 2 January 06:00 | When due (phase 2) |
| `daily` | The night's reel (`tonight`) | 06:00 the next day, or when its last event ends if that is later, by 12:00. Without the events' end times (the reels have none yet), 12:00 | When due (phase 2) |
| `ephemeral` | Stories, daily and the campaign's | Instagram removes them after 24 hours | Never by the API |

- **Settings:** `INSTAGRAM_WEEKLY_EXPIRES_AT` (a Belgrade time, `06:00`
  by default) and `INSTAGRAM_SEASONAL_GRACE_HOURS` (0 to 72, `6` by
  default). They are read when content is made; changing them doesn't move
  the rows already written.
- **Clocks:** expiries are Belgrade wall-clock times, so they stay right
  across summer time. The week of 22–28 March 2027 expires on 29 March at
  06:00 CEST (04:00 UTC), the week of 25–31 October 2027 on 1 November at
  06:00 CET (05:00 UTC). Clocks change on Sundays, so a Monday 06:00 always
  exists.
- **Campaign IDs:** the New Year campaign's content is `new-year-2026`.
  The Serbian New Year (PR #72, not merged on 30 December 2026) extends the
  same campaign to 14 January: its carousels then expire on 15 January at
  06:00, from the campaign's own end. Phase 1 names both `new-year-2026`;
  rebasing on PR #72 gives the Serbian night its own ID.

## The ledger

`social_media_posts`
(`apps/api/supabase/migrations/20261230134017_social_media_posts.sql`, not
applied on 30 December 2026) has a row per media item the API publishes:
a carousel's row is its parent, a story or a reel is its own.

- **What a row keeps:** the account, content type (`weekly_post`,
  `campaign_post`, `story`, `campaign_story`, `reel`), kind or theme,
  campaign, format, lifecycle, expiry, the Belgrade date it is for, the run
  (as in the publishing history), caption, number of items, a snapshot of
  its events (no foreign keys, so the row outlives them), the container,
  the media ID and where it came from, the link, the publication's status
  and error, what recovery found, and the removal's status.
- **When it is written:** the carousels and stories write their row
  (`publishing`) before `media_publish` and record Instagram's answer on
  it: `published` with the media ID, `failed`, or `unknown`. The reels write
  theirs once they are up, from their own steps.
- **It only records.** A post goes out exactly as before whether or not its
  row can be written: until the migration is applied, or while Supabase
  doesn't answer (each write is tried three times), posts go out
  unrecorded. An unrecorded post is never taken down, which is the safe
  side. The log says `instagram-content.ledger-missing` once per process,
  or `instagram-content.ledger-not-written` with what Instagram answered.
- **Never in it:** dry runs, posts made by hand in the app, and posts from
  before the table ([below](#posts-from-before-the-ledger)). Its `source`
  check allows only `publisher` rows; adding older posts would take its own
  migration and approval.

The database refuses, whatever writes to it:

- a weekly, seasonal or daily row without an expiry, or an evergreen or
  ephemeral one with one; a seasonal row without its campaign;
- an evergreen or ephemeral row in any removal state;
- `published` without a media ID; a removal of anything not published;
- a deletion through the API (`removing`, or `removed` by `api`) of a media
  ID that only matching found (`recovered`): only IDs from Instagram's
  answer (`publish_response`) or a person (`confirmed`) can be deleted
  that way;
- changing a row's content type, kind, campaign, format, lifecycle, date,
  run or start; changing a known account or media ID (a recovered ID may
  give way to a confirmed one); moving `expires_at` earlier or clearing it;
  undoing `published` or `removed`;
- deleting the row of a post that is, or may be, up;
- a second row for the same media item, and a second active row for the
  same `dedupe_key` (venue features, phase 3).

`apps/api/supabase/tests/social-media-posts.test.sql` checks each of these
on a throwaway Postgres (`pnpm --filter tulum-api test:sql`).

## Unclear publications

`media_publish` without a clear answer (a timeout, a server error) leaves
a row `unknown`, with the container it was given. A run that stopped
before it recorded Instagram's answer leaves its row `publishing`. Every
hour at :40 Belgrade (`instagram-content-recovery`), the recovery looks at
up to 10 of them, each at most 6 times, an hour apart:

1. A row still `publishing` an hour after it started becomes `unknown`
   ("the run stopped before Instagram's answer was recorded").
2. **The container** says whether anything went out. `FINISHED`, `EXPIRED`
   or `ERROR`: it was never published, so the row becomes `failed`.
   `IN_PROGRESS`, or no answer: looked at again later.
3. **`PUBLISHED`**: the post is up, and the account's 25 newest posts are
   read once a run. A post is taken (`recovered`) only when exactly one
   post of the same kind, made from a minute before the attempt to an hour
   after it, has the exact caption; a carousel's must also have the same
   number of items, and no other row may have it. A post whose caption
   can't be read counts as a possible match, which blocks the rest.
   Otherwise the row stays `unknown`, with the posts that could be it, for
   a person.
4. **Without a container** (a run that stopped), the posts that could be
   it are listed, and a person confirms one even when only one matches: a
   caption and a time alone aren't enough.
5. **Stories** aren't in the account's list (Instagram removes them after
   24 hours): a story whose container was published stays `unknown` for a
   person to note, and is looked at no more.

A recovered media ID is never deleted through the API; a person confirms
it first (`POST /instagram-content/posts/:id/media`). The recovery only
reads Instagram and writes the ledger: a post's Redis record and the
publishing history stay as their jobs left them, so an `unknown` weekly
post still waits for its Redis key to be deleted before it can post again
([Publishing](instagram-posts.md#publishing-posts-and-stories)).

The reels follow the same rule in their own reconciliation: a reel whose
container says `PUBLISHED` is taken only when exactly one reel on the
account, posted since the attempt started, has its caption (before, the
newest video whose caption began the same way was taken). Otherwise the
reel's publication is `published` without a media ID, and its ledger row
`unknown` with the reels that could be it.

## Cleanup

`instagram-content-cleanup.service.ts` takes expired posts down. It is
**off** until `INSTAGRAM_CLEANUP_ENABLED=true`, and with it on it only
lists posts for a person until `INSTAGRAM_CLEANUP_METHOD=api`.

- **When:** a 5-minute tick runs it once each
  `INSTAGRAM_CLEANUP_INTERVAL_MINUTES` (60, 5 to 1440), marked in Redis
  (`instagram-content:cleanup-run`), which also keeps two runs apart;
  while Redis doesn't answer it doesn't run. `INSTAGRAM_ENABLED=false`
  stops it with the other Instagram jobs.
- **What:** up to `INSTAGRAM_CLEANUP_MAX_PER_RUN` (3, 1 to 10) posts that
  are `scheduled` and past `expires_at`, oldest expiry first. Only weekly,
  seasonal and daily posts that are up can be scheduled (the ledger's
  checks); evergreen posts, stories and posts outside the ledger never get
  here.
- **The manual list (`manual`), the default:** each due post goes on it
  with the reason. A person archives it in the Instagram app (open the
  post, ⋯, Archive: it keeps its likes and insights, and comes back from
  Your activity → Archived) or deletes it there, then records it with
  `POST /instagram-content/posts/:id/removed`. `GET /instagram-content/posts?removal=manual`
  is the list.
- **Deleting through the API (`api`)** happens only when everything holds:
  `INSTAGRAM_DELETE_ACCESS_TOKEN` is set
  ([below](#deleting-through-instagrams-api)); the media ID came from
  Instagram's answer or a person (a `recovered` one goes on the list); the
  post was published on the current account (`INSTAGRAM_USER_ID`); and
  just before the deletion Instagram shows the post to Tulum's token with
  @tulum_app's username. Otherwise the post goes on the list, with why.
- **Claims:** a run claims a post (`removing`, with a token) before it
  deletes it, so two runs can't both take it. A claim older than 15
  minutes lost its run: whether the deletion went through is unclear, so
  the post goes on the list for a person to check.
- **Instagram's answers:**
  - deleted: `removed`, by `api`;
  - "doesn't exist or can't be loaded" (code 100): the list. The same error
    comes for a post the token can't read, so it never counts as removed
    by itself;
  - "Media Type Not Supported" (2207073), or another refusal: the list;
  - a rate limit (4, 17, 32, 613), a server error or no answer: tried
    again after 30 minutes, then 60, 120, … at most a day, up to
    `INSTAGRAM_CLEANUP_MAX_ATTEMPTS` (5) tries, then the list;
  - the delete token expired or lacks a permission (190, 10, 200,
    2207005/6): the run stops, and the post is tried again later like a
    rate limit.
- **Dry run:** `GET /instagram-content/cleanup/plan` shows the settings
  and what a run now would do with each due post. It changes nothing.
- **By hand:** `POST /instagram-content/posts/:id/keep` keeps a post up
  for good; `POST /instagram-content/posts/:id/delete?confirm=<media id>`
  deletes one post through the API now, whether or not the cleanup is on,
  for the first test.

## Venue features

`instagram-venue-features.service.ts` publishes one venue per post, as a
single 1080×1350 picture that stays up for good (`evergreen`).

- **When:** on the days of `INSTAGRAM_VENUE_FEATURES_SCHEDULE` (`tue,thu,sun`
  by default, three a week; `off` stops them), at 13:05 Belgrade plus the
  day's delay (0 to 20 minutes), retried hourly until 16:05; once a day
  (Redis `instagram-venue-features:published:<date>`). Not on the New Year
  campaign's carousel days. `INSTAGRAM_ENABLED=false` stops it too.
- **The budget:** it gives way to everything else. It goes out only while
  the day's limit (`INSTAGRAM_DAILY_LIMIT`, 10) leaves 5 or more, so a
  carousel, two stories and a reel still fit; otherwise the next hourly
  run, or the next feature day, tries again.
- **Which venue:** imported venues (with a scraper) with a name, an
  address, a picture and a type a post shows, never featured before, the
  most Instagram followers first (once the followers' migration is applied;
  until then by name). A venue whose picture won't download, or is smaller
  than 150 px, is passed over and logged.
- **Once ever:** the ledger's `dedupe_key` holds the venue's Instagram
  handle (`venue:ig:<handle>`, else its row), and a second row with the
  same key is refused while the first is up or may be. So without the
  ledger nothing goes out: the plan route says `ledger: false`, and runs
  answer `not-configured`. The key outlives the venue's row.
- **The picture:** the venue's profile picture, round, over a blur of it,
  the Tulum logo, the venue type's chip and capybara, "A place to know"
  over its name, its address by a pin, and tulum-app.com. No dates. No
  photos the venue didn't publish as its profile picture are used.
- **The caption:** "📍 Meet <venue>", its kind and address, how Tulum shows
  its events and who's going, a question and five hashtags (the city's,
  #tulumapp and three by its group). The venue is @-mentioned only while
  `INSTAGRAM_VENUE_FEATURE_MENTIONS` is on (off by default).
  Collaborator posts aren't sent: Meta documents them for Facebook Login
  only.
- **Look first:** `GET /instagram-venue-features/plan` shows the days,
  whether today is a campaign day, what is set up, how many venues were
  featured and the next ten; `POST /instagram-venue-features/publish?dryRun=true`
  draws the next one and returns its link, posting nothing.
- **Venue names** are the ones the scrapers keep, which are sometimes an
  Instagram profile's long name ("speakeasy bar on the 2nd floor of a
  strange building"); look at the plan's next ten before turning it on.

## Weekly overview

Monday's post lists the rest of the week by venue
(`instagram-overview-rules.ts`), in place of the picks an event a slide it
showed before. It is a `weekly` post, so it comes down the Monday after,
at 06:00, like the groups' posts, and its events are `overview`
promotions ([Promotion history](#promotion-history)).

- **Slides:** the week's cover, then list slides, then a closing slide:
  "Otkrij još 42 događaja ove nedelje na Tulumu" ("Discover 42 more events
  this week on Tulum"), the number counted when it publishes. When every
  event fits, the usual closing slide instead. The cover counts the whole
  week's events.
- **The list:** each venue with its group's icon and name, then its events
  in date order with their day and time, at most three (then "+ još 2").
  The same title twice at a venue counts once. A venue is never split
  across slides; one that doesn't fit goes whole onto the next slide.
- **Order:** the venues with the most Instagram followers first, then those
  with more events that week, then the soonest. Without the followers'
  migration every venue has none, and busier venues come first.
- **Events:** those of the rest of the week (Monday 18:05 to Sunday) at the
  posts' venues, less the New Year campaign's reserved days. Unlike the
  other posts, they need no picture in R2: the list shows none. The
  overview is never limited by the venues' weekly limit and doesn't count
  toward it.
- **Size:** `INSTAGRAM_POSTS_MAX_SLIDES` (10 by default) less the cover and
  the closing slide: eight list slides, about 50 events. 20 only once a
  20-slide post has gone through, after you approve a test post; the
  variable stays at 10 until then.
- **Venues aren't tagged** on the list slides, and the caption lists the
  shown events by date, as the other posts' captions do, up to Instagram's
  2,200 characters.
- **Back to the old post:** `INSTAGRAM_WEEKLY_OVERVIEW=off`.
- **Copy:** the Serbian closing line is yours; the English and Russian
  ones (and "+ još N" / "+N more" / "ещё N") need approval.

## Reels

The daily reels (`SOCIAL_VIDEO_SCHEDULE`, off in production) follow the
same lifecycle as the posts; nothing here publishes one or turns them on.

- **Lifecycle:** the week's and the groups' reels are `weekly`, the night's
  (`tonight`) `daily` ([Lifecycles](#lifecycles)). The ledger gets a reel's
  row once it is up, with Instagram's media ID, or once a reel with an
  unclear result is found by matching (then a person confirms it before any
  API removal). The cleanup takes them down like the posts, by the same
  rules and methods.
- **Seasonal and brand reels:** the API makes neither. The New Year
  campaign has no reels, and brand reels (the capybara ones) are uploaded by
  hand: they have no ledger row, so nothing ever takes them down. A
  campaign's reels would be `seasonal`, a brand reel made by the API
  `evergreen`, once such reels exist.
- **Promotion history:** a reel's events get `reel` rows once it is up
  (`published`, with its media) or once it may be (`unknown`, when its
  result was unclear and no single reel matched). Reels claim nothing before
  they publish: their own history (`social_media_videos`) already keeps a
  reel from repeating an event. A failed write is logged
  (`social-videos.promotion-not-recorded`) and the reel is left as it is.
  Before the channels' migration nothing is written.
- **Venue limit:** a reel leaves out venues at `INSTAGRAM_VENUE_WEEKLY_LIMIT`,
  and its events count toward their venues' limit.
- **TikTok unchanged:** TikTok videos come from the same generator, but
  pick as before, aren't limited, and write no promotion rows; the manual
  TikTok workflow is as it was.

## Promotion history

Which events were promoted, and where, is kept apart from the ledger in
`social_media_publications`
([instagram-posts.md](instagram-posts.md#publishing-history)). Migration
`20261230203512_social_media_publications_channels.sql` adds a channel and
a week to each row (`instagram-promotion-rules.ts`):

| Channel | What | Counts toward the venue limit |
| ------- | ---- | ----------------------------- |
| `story` | The daily Stories | Yes |
| `feed` | A group's weekly post (Tuesday's culture, ...) | Yes |
| `overview` | Monday's week post, the weekly overview from phase 4 | No |
| `reel` | The daily reels ([Reels](#reels)) | Yes |

The New Year campaign's stories and carousels are `story` and `feed` rows
but count toward nothing: the campaign shows events again and keeps its own
rules.

- **Once per channel.** An event is promoted once in each channel, so an
  event in Monday's overview can still have its story and be in its group's
  post. Another event with a promoted event's title stays out of that
  channel too. The database's unique key is (event, platform, channel,
  week), the week being the Monday, Belgrade time, of the week the
  promotion was made in; the API is stricter and leaves out an event its
  channel promoted in any week. A run whose result was unclear (`unknown`)
  still keeps its events out, and nothing is retried.
- **3 promotions per venue a week.** The Stories and the groups' posts
  leave out the venues that already had `INSTAGRAM_VENUE_WEEKLY_LIMIT`
  promotions (1 to 20, default 3) that week, Monday to Sunday in Belgrade:
  stories and group posts together, whatever their status. The overview and
  the campaign don't count and aren't limited. A run adds at most one
  promotion per venue (never two of a venue's events in one post or story
  run), so a venue can't go over the limit; two runs at the same moment
  could, by one. Venue features (phase 3) are about the venue, not its
  events, and aren't counted.
- **Stories: the soonest first.** A story run takes tonight's events before
  tomorrow's (an event before 05:00 belongs to the night before), then the
  most-followed venues, then a group and a venue at random, as before.
- **Reels** write their events once the reel is up and leave out venues at
  their limit; TikTok videos do neither ([Reels](#reels)).
- **Before the migration** the API claims and reads rows as it did:
  without a channel, an event is promoted once, in any channel, and the
  venue limit tells the week's post apart by its run key
  (`feed:<date>:week:`). Deploy the API first, then apply the migration:
  the API before this one claims with the old key, which the migration
  removes, so its stories and posts would fail.

## Admin routes

| Route | What it does |
| ----- | ------------ |
| `GET /instagram-content/posts?status=&limit=` | The ledger, newest first (50 rows; 1 to 200). `status=unknown` lists the publications waiting for a person, with the container's status and the posts that could be theirs. Changes nothing. |
| `POST /instagram-content/posts/:id/media?mediaId=` | A person names the post a publication made, or replaces a recovered one. Instagram must show the post to Tulum's token with @tulum_app's username, of the publication's kind, made after it started, and no other row may have it. It is then `confirmed`. |
| `POST /instagram-content/posts/:id/not-published` | A person checked the account: an `unknown` or unfinished publication put nothing on it. It becomes `failed`. |
| `GET /instagram-content/posts?removal=manual` | The manual list (also `scheduled`, `removed`, `kept`, …). Changes nothing. |
| `GET /instagram-venue-features/plan` | The venue features' days, setup and the next ten venues. Changes nothing. |
| `POST /instagram-venue-features/publish?dryRun=true` | Draws the next venue feature and stores it to look at; without `dryRun`, publishes it now, once a day. |
| `GET /instagram-content/cleanup/plan` | The cleanup's dry run: its settings and what a run now would do with each due post. Changes nothing. |
| `POST /instagram-content/posts/:id/removed` | A person archived or deleted the post in the app. Touches nothing on Instagram. |
| `POST /instagram-content/posts/:id/keep` | A person keeps the post up: no run takes it down. |
| `POST /instagram-content/posts/:id/delete?confirm=<media id>` | Deletes one weekly, seasonal or daily post through Instagram's API now, with its media ID repeated. Permanent. |

## Logs

One line per happening, `instagram-content.<name> {json}`:
`ledger-missing` (once per process), `ledger-not-written` (with
Instagram's answer, to put the row right by hand), `invalid-lifecycle`,
`row-not-settled` (the recovery had settled it first), `recovery-run`,
`recovery-failed`, `media-confirmed`, `marked-not-published`,
`cleanup-run` (each post's outcome, and why a run stopped),
`cleanup-setting` (a value left at its default), `deleted-by-hand` and
`removal-by-hand`.

## Posts from before the ledger

The API published on @tulum_app from 26 November 2026. Before the ledger,
a post's media ID was kept only in the publishing history, whose rows go
with their events: `CleanupService` deletes events once they are over,
after the Monday and Thursday scrapes (10:30 UTC), so a carousel's media ID
is lost a few days after its events end. Only 29 were left on 30 December
2026: 18 New Year carousels (3 to 29 December), the week post of 28
December and 10 reels (2 to 12 December).

- **Kept in the repo:** `apps/api/instagram-history/media-snapshot.json`,
  with what the ledger's rules would give each post, and
  `apps/api/instagram-history/README.md`, the list to archive by hand, with
  links.
- **Nothing removes them automatically**, and the ledger never gets rows
  for them. Archive each one in the Instagram app once its expiry has
  passed (open the post, ⋯, Archive): archiving keeps its likes, comments
  and insights, and Your activity → Archived brings it back.
- **Take the snapshot again on 2 or 3 January 2027.** The New Year
  carousels' history rows go with their events on Monday 4 January, after
  the 10:30 UTC scrape; the snapshot then adds the carousels of 30 and 31
  December and 1 January. Run it on a branch that has the script: from the
  main checkout (which has `apps/api/.env`), or from a worktree with
  `--env` pointing at that file. On a branch without it, pnpm answers
  `Command "apps/api" not found`.

  ```bash
  pnpm --dir apps/api instagram:media-snapshot
  ```

  It only selects (never writes to Supabase), reads only `SUPABASE_URL`
  and `SUPABASE_SERVICE_ROLE_KEY` from the file, never drops an entry, and
  rewrites the report. A carousel whose events had all been shown before
  leaves no history row; to catch one, export the API's logs first and
  pass them:

  ```bash
  railway logs -s tulum-api -d --since 4d --json -n 5000 > /tmp/tulum-api-logs.jsonl
  ```

  ```bash
  pnpm --dir apps/api instagram:media-snapshot --railway-logs /tmp/tulum-api-logs.jsonl
  ```

  Commit the two changed files.

## Deleting through Instagram's API

Built behind two switches that are off: `INSTAGRAM_CLEANUP_ENABLED` and
`INSTAGRAM_CLEANUP_METHOD=api` ([Cleanup](#cleanup)). Until a test
deletion of a post you choose has worked, keep the method `manual`.

**Why Tulum's token can't delete.** `DELETE /<media-id>` is documented
only for Instagram API with Facebook Login: a Facebook *user* access
token with `instagram_basic` and `instagram_manage_contents`, whose user
has access to the Facebook Page connected to the account. Tulum publishes
with Unified login's system-user token, and system-user tokens can't have
`instagram_manage_contents` (it isn't among their supported scopes). Meta
has no API to archive or hide a post, or to edit its caption. Deleting
removes a post with its likes, comments and insights, and its links stop
working; a whole carousel goes at once.

**Setting it up** (a few steps on Facebook, done by you: they change your
accounts, and the token must never reach chat, files or the repo):

1. **A Facebook Page for Tulum.** Signed in to Facebook with the account
   that owns the Tulum Posts app, create a Page at
   https://www.facebook.com/pages/create (name Tulum). Keep it under your
   profile; it needn't join the Tulum business portfolio.
2. **Connect @tulum_app to it.** On the Page: Settings → Linked accounts
   → Instagram → Connect account, and sign in as tulum_app (Meta moves this
   menu now and then; Instagram's Settings → Accounts Center does the same
   from the app). The account must stay professional. Publishing keeps
   using the system-user token, which this doesn't change; check
   `GET /instagram-posts/plan` afterwards anyway.
3. **Add Facebook Login to the app.** At https://developers.facebook.com/apps
   → Tulum Posts → Use cases, open the Instagram use case and add **API
   setup with Facebook login** (the overview lists Facebook Login for
   Business and "Instagram API setup with Facebook login"). Standard Access
   is enough for your own account: no App Review and no Business
   Verification. If the dashboard doesn't offer it for this app (it already
   refused Instagram Login to newer apps), stop here: the manual list stays
   the way to take posts down.
4. **A user token.** In the Graph API Explorer,
   https://developers.facebook.com/tools/explorer, pick the app Tulum
   Posts and User Token, add the permissions `instagram_basic`,
   `instagram_manage_contents` and `pages_show_list`, then Generate Access
   Token, and allow the Tulum Page and tulum_app in Facebook's dialog.
5. **Check it reaches the account,** with reads only: in the Explorer,
   `GET me/accounts` lists the Tulum Page; `GET <page-id>?fields=instagram_business_account`
   should answer `17841480074391437`. Don't send a DELETE from the
   Explorer.
6. **Make it last 60 days.** Paste the token into the Access Token
   Debugger, https://developers.facebook.com/tools/debug/accesstoken/, and
   use Extend Access Token at the bottom. (Meta's other way,
   `GET oauth/access_token?grant_type=fb_exchange_token`, needs the app
   secret.) A long-lived token lasts about 60 days and has to be made again
   before then.
7. **Set it on Railway** yourself, as `INSTAGRAM_DELETE_ACCESS_TOKEN` on
   the `tulum-api` service. `INSTAGRAM_ACCESS_TOKEN` stays as it is for
   publishing. Only deletions read the new variable.
8. **One test deletion** of a post you name: an expired weekly post from
   `GET /instagram-content/posts?removal=manual`, through
   `POST /instagram-content/posts/:id/delete?confirm=<its media id>`. Check
   on the account that it is gone, and that the row says `removed` by
   `api`.
9. **Only then** set `INSTAGRAM_CLEANUP_METHOD=api`, if you want runs to
   delete by themselves. Make the token again before its 60 days are up:
   once it expires, each run stops at its first deletion and logs
   `instagram-content.cleanup-run` with "make a new
   INSTAGRAM_DELETE_ACCESS_TOKEN".

This Page and token would also allow collaborator posts and a location on
posts, which Meta documents for Facebook Login only
([Not built yet](instagram-posts.md#not-built-yet)).

## Sources

- IG Media, deleting: https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/#delete
- Instagram API with Facebook Login, requirements and access levels: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/overview
- Its first token and the account from a Page: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/get-started
- Long-lived tokens: https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived
- `instagram_manage_contents`: https://developers.facebook.com/docs/permissions/
- System-user scopes: https://developers.facebook.com/docs/marketing-api/system-users/install-apps-and-generate-tokens
- Publishing and container statuses: https://developers.facebook.com/docs/instagram-platform/content-publishing/
