# Instagram posts and Stories

The API promotes events on Tulum's Instagram account in three ways:

- **Weekly posts:** the week's events as carousels, Monday to Friday
  evenings. A carousel has a cover, one slide per event (its picture, title,
  day and time, venue and a capybara) and a closing slide with
  tulum-app.com.
- **Stories:** two or three events of the next 48 hours, three times a day,
  one story per event ([Stories](#stories)).
- **The New Year campaign:** carousels and stories of New Year's Eve's and
  Day's events, from mid-December, more often as the night comes closer,
  with the capybaras in Santa hats ([New Year campaign](#new-year-campaign)).

They share a [publishing history](#publishing-history) in the database,
so an event is promoted once: in a story or in a post. The code is in
`apps/api/src/instagram-posts/`.

The daily Reels and TikTok videos reuse these pieces but keep their own
history, so a reel may show an event a story showed:
[social-videos.md](social-videos.md).

## Weekly posts

### Schedule

| Day (Belgrade) | Post                                          | Venue types            |
| -------------- | --------------------------------------------- | ---------------------- |
| Monday         | This week in Belgrade: every group, in turns  | all below              |
| Tuesday        | Concerts & culture                            | `event_venue`          |
| Wednesday      | Restaurants & cafés                           | `restaurant`, `cafe`   |
| Thursday       | Bars                                          | `bar`                  |
| Friday         | Clubs & nightlife                             | `club`                 |
| Saturday       | Taverns                                       | `tavern`               |

- The scrapers run on Monday and Thursday mornings, and Monday's brings in
  most of the week's events: on a Wednesday only 18 of the next week's events
  were known (25 November 2026). So the week's post waits for Monday evening,
  the clubs for Friday, after Thursday's scrape, and the taverns for
  Saturday, their busiest night.
- Taverns have had a post and a group of their own since 29 November 2026,
  when the database had 3 tavern venues and no events at any of them: most
  kafanas were typed "bar". `apps/api/supabase/data-fixes/20261129_venue_types.sql`
  makes 16 venues taverns, two of them with events ([scrapers](scrapers.md#venue-types-and-positions)).
  While there are fewer than 3 tavern events in its window, Saturday's run
  posts nothing (the log says "too few to post").
- The cron runs at 18:05 Belgrade time and again every hour until 21:05. A
  day's post goes out once: the runs after it find it recorded and stop.
- `INSTAGRAM_POSTS_SCHEDULE` changes the days, e.g. `mon:week,fri:clubs`
  (kinds: `week`, `bars`, `taverns`, `clubs`, `food`, `culture`); `off`
  stops the posts.

### Which events

- Active events that start between the run and Sunday midnight, at venues the
  scrapers imported, with a picture in R2. Venues made in the dashboard are
  left out: so far every one of them is a test venue (Tulum Test Venue, Mock
  Club Tulum, Tulum Swipe Club), and development and production share the
  database. When real venues sign up in the dashboard, test venues need a
  marker before their events can be posted.
- Events a story or an earlier post promoted are left out, and so are other
  events with their title ([publishing history](#publishing-history)). So
  Tuesday's culture post doesn't repeat the culture events of Monday's week
  post, and a post doesn't repeat what the morning's stories showed.
- Events more guests are going to come first; among equals, events on days
  the post has fewer events on, so that a post isn't all Thursday while
  nobody has joined anything yet. A venue appears once, and so does a title.
  The week's post takes the groups in turn, so the bars, which have about two
  thirds of a week's events, don't fill it.
- A post has at most `INSTAGRAM_POSTS_MAX_SLIDES` slides (default 10: 8
  events), and goes out only with at least 3 events. Meta's publishing guide
  allows 20 slides, but its error table still says 10, so raise it only
  after one post with more has gone through.
- An event whose picture won't download is swapped for the next pick.

### Slides

- 1080×1350 JPEGs (4:5), sRGB, 150–300 KB each.
- [Satori](https://github.com/vercel/satori) lays a slide out and turns its
  text into shapes, and sharp draws it, so Railway needs no fonts installed.
  The font is Nunito (`@fontsource/nunito`), one file per alphabet. Each
  file is registered under its own name, because Satori only falls back to a
  font with a different name, and Serbian Latin and Cyrillic titles need the
  fallback. Emoji are left out of slide text; the caption keeps them.
- The capybaras are in `apps/api/assets/instagram-posts/`, one per venue
  type, and an event's slide shows its venue's: a martini for bars, a beer
  for taverns, a disco ball for clubs, a knife and fork for restaurants, a
  latte for cafés and headphones for event venues. A post's cover shows its
  first venue type's (the bars' cover has the martini, the taverns' the
  beer). The week's cover (the ticket) and the closing slide (the phone)
  have the landing page's (`apps/host/public/images/mascots`). They are
  WebPs with transparency, named `mascot-<venue type>.webp` and listed in
  `MASCOT_FILES` (`instagram-slides.ts`). Most are 720 px wide; larger
  ones, such as the ticket capybara since 2 December 2026, are scaled down
  to fit 800 px when they load. `xmas/` has the same capybaras in Santa
  hats, under the same names, for the [New Year campaign](#new-year-campaign).
- Event pictures are the stored 500×375 copies, shown at 840×630, so they are
  a little soft, and posters are cropped to 4:3 as they were at import.
- The slides are stored in R2 under `instagram-posts/<date>-<kind>-<run>/`
  while Instagram fetches them, and deleted after. A dry run's stay under
  `instagram-posts/preview/` until the next dry run.

### Caption

Modelled on [@belgradish](https://www.instagram.com/belgradish/)'s venue
lists and on the venues' own posts ([why](#where-the-caption-style-comes-from)):

- An ask in capitals to send or save the post, with the heading under it,
  so the feed shows both before "more": "SEND THIS TO YOUR CREW 👯",
  "Bars in Belgrade this week 🍸 26 – 29 Nov". Three asks take
  turns by day.
- A line per event with the venue's Instagram tagged. Each venue is also
  tagged on its slide. Meta's docs don't say whether a carousel's slides
  take user tags, so a slide whose tags are refused is posted untagged.
- "Made it to the last slide? Tag who you're going with 👇"
- A line on how Tulum works, with tulum-app.com.
- Five hashtags: #beograd #belgrade #tulumapp and two for the post's
  kind (`HASHTAGS` in `instagram-post-rules.ts`).

It keeps within Instagram's limits: 2,200 characters, 20 @ tags and 5
hashtags (Instagram has allowed 5 since December 2025; the API still took
the first post's 8, but past 5 they may not count). A title's own @ and #
are dropped, so only the venues are tagged.

#### Where the caption style comes from

Looked at on 27 November 2026 through Apify:

- **@belgradish** (a Belgrade guide with 99k followers), its last 100
  posts, 30 July to 26 November: 90 are carousels of 17–20 slides, nearly
  all with a place tagged. Its lists of venues, with
  every venue @-tagged, had a median of 1,233 likes against 857 for its
  other posts. The best of them (7.1k likes, 90 comments) opens with "send
  this to your crew" in capitals and ends by asking whoever made it to the
  last slide to leave an emoji. Its best fifth had the shortest captions
  (median 242 characters, against 622 for the worst fifth), 3–5 hashtags
  (#beograd #belgrade #belgradish and one on the topic), and nearly all end
  with the same sign-off line.
- **The venues' accounts**: 4,161 recent posts of the 363 venue accounts in
  the database with 1,000 followers or more (from the venue picture job's
  lookups on 24–25 November). Posts tagging 3–7 accounts had 2.6 times the
  engagement of posts tagging none, and collab posts 1.9 times that of the
  others. Three in four used no hashtags and did no worse. Carousels had the
  most engagement (median 1.1% of followers liked or commented), then Reels
  (0.9%) and single photos (0.7%); posts selling tickets or tables had the
  least (0.55%). #beograd, #belgrade, #livemusic, #beogradnocu and
  #belgradenightlife were the tags most accounts used.
- **Tulum's first post** (26 November, 8 hashtags, 5 followers): 11 views
  from 3 accounts in its first 17 hours, none of them from hashtags. Until the account
  has followers, its reach is the tagged venues sharing a post and people
  sending it on.

### Publishing (posts and stories)

- Before publishing, a post claims its events in the
  [publishing history](#publishing-history). An event a story claimed in
  the meantime drops out of the post (with fewer than 3 left, the post waits
  for the next hourly run).
- Through Instagram's API (Graph API v27.0, or
  `INSTAGRAM_GRAPH_API_VERSION`): a container per slide, one for the
  carousel with the caption, a wait until Instagram has processed them, then
  `media_publish`.
- **Two setups, told apart by the token.** Tulum's app uses Unified login,
  the only setup Meta's dashboard gives new apps since late 2026: its
  system-user token (it starts with `EAA`) is used at `graph.facebook.com`,
  and the account comes from `/me/assigned_instagram_accounts`. A token from
  the older Instagram Login setup (it starts with `IG`) is used at
  `graph.instagram.com`, with the account from `/me`.
- **Once per day and kind.** Before publishing, a run claims the day's
  record in Redis (`instagram-posts:published:<date>:<kind>`). A published
  post is recorded for 8 days. A failed one releases the claim, and the next
  hourly run tries again. If `media_publish` gives no clear answer (a
  timeout or a server error), the post may have gone out: the record stays,
  so nothing posts twice. Look at the account, and delete the key to post
  again. While Redis doesn't answer, nothing is posted.
- **Token.** Unified login's system-user token never expires, so the API
  never renews it; it stops working only if the app loses the account (the
  tester role or the business portfolio's access is removed). An Instagram
  Login token lasts 60 days: before a post, the API renews it once a week
  (`refresh_access_token`) and keeps the new one in Redis
  (`instagram-posts:token`), tied to the `INSTAGRAM_ACCESS_TOKEN` it came
  from, so setting a new token on Railway replaces it. A token that stopped
  working shows in the logs as "set a new INSTAGRAM_ACCESS_TOKEN".
- **Limits:** 50 posts a day through the API (one page says 100; stories
  count too, as far as the docs tell) and 400 containers a day. A day's post
  and 9 stories stay far below; so does the New Year campaign's busiest day
  ([Campaign times](#campaign-times)).
- **Cost:** nothing. No Apify (its only Instagram poster logs in with a
  browser cookie and posts one picture per run), no paid API.

## Stories

### When

- At 10:00, 15:00 and 18:00 Belgrade time (`INSTAGRAM_STORIES_SCHEDULE`,
  e.g. `9:30,13:00,18:00`; `off` stops them).
- The cron looks every five minutes, so the times can change without a
  deploy. A time's run (a *slot*) can go out until 45 minutes after it, which
  also covers a restart during a deploy. A slot runs once: its record in
  Redis (`instagram-stories:slot:<date>T<time>`) stops the later ticks, and
  so does the history, should the record be lost.
- A slot whose run published nothing because Instagram or the database
  failed is tried again 10 and 30 minutes after its time, then left until
  the next slot. Only one story run publishes at a time
  (`instagram-stories:lock` in Redis); while Redis doesn't answer, nothing is
  posted.

### Which events

- **Eligible:** active (the Instagram venue scraper's unchecked events are
  drafts) and starting between an hour after the run (a story stays up for a
  day, so one for an event starting sooner would outlive it) and 48 hours
  after it (`INSTAGRAM_STORIES_WINDOW_HOURS`, 2 to 168). The same checks as
  the posts' make an event fit to promote: an imported venue of one of the
  six venue types, a picture in R2, a title with text once emoji are left
  out. The schema has no other validation flag.
- **Not promoted yet:** an event in the history, from a story or a post, is
  left out, and so is another event with its title. With nothing left the
  slot is skipped: stories never repeat an event.
- **How many:** two or three, at random each run (`INSTAGRAM_STORIES_EVENTS`:
  `2-3`, or one number such as `3`; at most 10).
- **Picked at random, for variety:** never two events at one venue or with
  one title; each pick from a group (bars, taverns, clubs, food, culture)
  the run hasn't shown yet when there is one, and at a venue the last day's
  stories didn't show when there is one. A pick takes a group at random,
  then a venue in it, then one of its events, so the bars, which have most
  of the events, don't fill the stories, and a venue with ten events has
  the chance of one with a single event.
- **Supply:** a weekend has about 140 eligible events in 48 hours; weekdays
  before Monday's scrape have 7 to 11 (26 November 2026). Nine stories a day
  use the weekday ones up within a day or so, and the stories then skip
  until the next scrape.

### The picture

- 1080×1920 JPEG (9:16, what Instagram recommends for stories), drawn like
  the slides: the event's picture on a card over a blur of it, a
  *Tonight*/*Today*/*Tomorrow*/weekday label, the group, title, day and time
  and venue, the venue type's capybara, and a *Join on tulum-app.com* button.
- Instagram covers a story's top 250 px with the account and the progress
  bars, so the text starts below them (`STORY_SAFE_TOP` in
  `instagram-slides.ts`). The button and the capybara sit at the bottom: on
  today's tall phones Instagram shows the reply field under the story, not
  over it. A 16:9 phone, such as the iPhone SE, still lays it over the
  story's bottom, and the button with it.
- Instagram's API can't add stickers (a link, a poll, a location), so the
  call to action is part of the picture, and the story mentions the venue's
  account (a mention takes no position on a story).
- The pictures are stored in R2 under `instagram-stories/<slot>-<run>/`
  while Instagram fetches them, and deleted after; a dry run's stay under
  `instagram-stories/preview/` until the next dry run.

### Publishing a story

1. The run claims its events in the history (status `publishing`). An event
   another run claimed meanwhile, or whose picture won't download, is
   swapped for another pick.
2. For each event, in date order: draw the picture, store it, make a
   container (`media_type=STORIES`), wait until Instagram has fetched it,
   then `media_publish`.
3. Only when Instagram confirms the story (`media_publish` answers with its
   id) is the event marked `published`, with the media id and link. If
   Instagram refused the story, the claim is deleted and the event can be
   promoted later; the run stops there, as the next story would most likely
   fail the same way, and lets its other claims go. If `media_publish` gave
   no clear answer (a timeout or a server error), the story may be up: the
   event is marked `unknown` and not promoted again, and the slot isn't
   tried again.
4. A container call that gets a server error or no answer is tried again
   after 2 and 5 seconds; `media_publish` never is, as a second call could
   post twice.

### Logs

Each happening is one line, `instagram-stories.<name>` followed by its
fields as JSON, e.g.
`instagram-stories.story-published {"slot":"2026-11-27T10:00","eventId":"…","mediaId":"…","permalink":"…"}`.
The names: `story-published`, `story-failed`, `story-unknown`,
`run-finished` (counts per run), `nothing-to-publish`, `event-taken`,
`picture-not-downloaded`, `slot-retrying`, `slot-given-up`,
`not-published` (Redis or the database failed), `not-configured`,
`history-not-written` and `pictures-not-deleted`. Search Railway's logs for
`instagram-stories.`.

## New Year campaign

New Year's Eve is the night Tulum expects to be used most, so from mid-December
the account posts carousels and stories of the events on 31 December and 1
January, more and more often as the night comes closer. They go out like the
weekly posts and the daily stories, through the same code and the same
publishing history, in a look of their own. The dates are worked out from
the day, so the campaign comes back every December without a change. The
rules are in `instagram-new-year-rules.ts`; the cron is
`instagram-new-year-cron.service.ts`.

### Campaign times

Belgrade time, by default:

| Days         | Carousels                        | Stories (3 each)             |
| ------------ | -------------------------------- | ---------------------------- |
| 18 December  | 20:00                            |                              |
| 21–27 Dec    | 20:00 on the 21st, 24th and 27th | 21:00                        |
| 28 Dec       |                                  | 12:00, 17:00, 21:00          |
| 29 and 30 Dec | 20:00                           | 12:00, 17:00, 21:00          |
| 31 Dec       | 11:00, before the matinées       | 10:00, 13:00, 16:00, 19:00   |
| 1 January    | 13:00                            | 13:00, 18:00                 |

That is 8 carousels and 22 runs of stories. The daily stories keep 10:00,
15:00 and 18:00, and the weekly posts 18:05.

- `INSTAGRAM_NEW_YEAR_POSTS` and `INSTAGRAM_NEW_YEAR_STORIES` change the
  times: entries separated by semicolons, each the days and the times on
  them, e.g. `12-18,12-21..12-23@20:00; 12-31@11:00,16:00`. Days run from 1
  December (`12-01`) to New Year's Day (`01-01`), and a range may cross the
  new year (`12-30..01-01`). `off` stops either one; entries that don't read
  are left out and logged. `INSTAGRAM_NEW_YEAR_STORY_EVENTS` is how many
  stories a run shows (default `3`, or a range such as `2-3`).
- The cron (`instagram-new-year`) looks every five minutes, like the daily
  stories'. A time's run (a slot) goes out once, until 45 minutes after its
  time; its record in Redis (`instagram-posts:new-year-slot:<slot>` and
  `instagram-stories:new-year-slot:<slot>`) stops the later ticks. A failed
  slot is tried again 10 and 30 minutes after its time. A carousel also has
  its own record, as the weekly posts do
  (`instagram-posts:published:<slot>:new-year`), and the campaign's stories
  share the daily stories' lock, so two runs of stories never publish at
  once.
- The busiest day, 30 December, has the weekly post, a campaign carousel, up
  to 9 daily and 9 campaign stories and the reel: about 21 of the 50 posts a
  day the API allows.

### Which events the campaign shows

- **The night's events:** active events at imported venues with a picture
  in R2, as for the weekly posts, that start on 31 December or 1 January
  in Belgrade. A carousel shows events still to come; a story, events an
  hour or more ahead, as the daily stories do.
- **Once, like every event:** an event a story or a post has promoted is
  left out, whichever job showed it, and so is another event with its
  title.
- **The campaign's own:** while it is on, the weekly posts and the daily
  stories leave New Year's Eve's and Day's events to it, so that they are
  shown with its look and words. With both its schedules `off`, they show
  them like any others.
- **Some left for the eve:** until 31 December, a run leaves 12 of the
  events it could show unshown (`KEPT_FOR_THE_EVE`), so that the run-up
  can't use them all up and leave the eve's own post and stories with
  nothing. The Thursday scrape on the morning of 31 December 2026 brings in
  the last ones.
- **A carousel** takes up to 8 events (as `INSTAGRAM_POSTS_MAX_SLIDES`
  allows) and needs at least 3. It takes every group in turns, like the
  week's post, and spreads its picks over the eve's afternoon matinées
  (before 17:00), the eve's night (to 05:00 on New Year's Day) and New
  Year's Day, where the weekly posts spread theirs over days.
- **Stories** are picked at random, like the daily ones.
- **Supply:** on 2 December 2026 the database had no events after 20
  December. EventZeka listed 107 events on New Year's Eve, 64 of them
  nightlife or live music with a time, which its scraper imports, at 47
  venues, and 5 on New Year's Day. Many of the eve's are afternoon
  matinées. If the events run out, later runs skip (`not-enough-events`,
  `nothing-to-publish`); thin the run-up's times to keep more for the last
  days.

### Look and words

- **Capybaras in Santa hats:** the same ones as everyday, from
  `apps/api/assets/instagram-posts/xmas/`.
- **Cover:** "Ring in 2027" in gold ("Hello 2027" on New Year's Day), the
  days ("31 Dec – 1 Jan", then "1 Jan"), a countdown ("13 days to go",
  "Tomorrow", "Tonight"), the ticket capybara, confetti and the groups.
- **Closing slide:** "New year. New people. Find your vibe." with the phone
  capybara and tulum-app.com.
- **Stories:** the daily stories' picture with confetti, and "New Year's
  Eve" or "New Year's Day" in gold where they say Tonight or Tomorrow.
- **Caption:** like the weekly posts', with one of three asks, which take
  turns by the hour ("SAVE THIS FOR NEW YEAR'S EVE 📌", "SEND THIS TO YOUR
  NYE CREW 🥂", "WHERE ARE YOU RINGING IN 2027? 🎆"; on New Year's Day
  "THE PARTY ISN'T OVER 🥂"), the heading with the countdown ("New Year's
  Eve in Belgrade 🎆 31 Dec – 1 Jan · 2 days to go"), each event with its
  time and its venue tagged, an ask to tag who you're celebrating with,
  Tulum's line for the night ("Going out for New Year's? Join your party on
  Tulum…") and `#beograd #belgrade #tulumapp #novagodina #doceknovegodine`.
  The two New Year hashtags haven't been checked against what Belgrade's
  venues use.
- English, and awaiting approval, like the rest.

### Looking first

`GET /instagram-new-year/plan` shows both schedules, the slots running now
and next with their records, the events a carousel and a run of stories now
would show and how many are kept for the eve.
`POST /instagram-new-year/publish?format=post&dryRun=true` (or
`format=story`) draws them and stores them in R2 to look at. Without
`dryRun` it publishes now: a carousel once a day, stories as often as asked,
under the same rules.

## Publishing history

`social_media_publications`
(`migrations/20261126213507_social_media_publications.sql`) has a row per
event a story or a post promoted: the event, the platform (`instagram`), the
format (`story` or `feed`), the run (`story:<slot>:<run>` or
`feed:<date>:<kind>:<run>`), the status, and once published the media id,
link and time.

- **Once per event.** Its unique key (event, platform) lets an event be
  promoted once on Instagram, in a story or in a post, whichever comes
  first. Runs claim their events by inserting rows that skip events already
  there, so two runs can't take the same event, whichever job they belong
  to.
- **Statuses.** `publishing` while a run publishes; `published` once
  Instagram confirmed; `unknown` when `media_publish` gave no clear answer.
  All three keep the event from being promoted again. Rows of failed posts
  are deleted. A run that dies between claiming and publishing leaves its
  rows `publishing`: those events stay out, which errs on the side of no
  repeats. To promote such an event again, delete its row.
- **Rows go with their event** (`ON DELETE CASCADE`).
- **Before the migration is applied** the weekly posts go out as before,
  without the history, and the stories don't go out (each slot logs
  `not-configured` once, and the plan route says what to apply). Agents
  can't apply it; a maintainer runs it in the SQL editor.

## Setup

Done on 26 November 2026: the Meta app **Tulum Posts**, owned by the
business portfolio **Tulum**, with tulum_app as its Instagram tester. To do
it again, or for another account:

1. **Instagram.** The account must be a professional account (Business or
   Creator): Settings → Account type and tools → Switch to professional
   account. tulum_app already is.
2. **Meta app.** Register at https://developers.facebook.com with a Facebook
   account in good standing (Meta confirms it with a phone number), then
   create an app with the use case "Manage messaging & content on
   Instagram", without a business portfolio for now.
3. **Business portfolio.** In the app, Use cases → Customize → API setup
   with Unified login asks for one: create it there. Verification isn't
   needed for your own account.
4. **Configuration.** In step 1 of that page, create the configuration from
   the template. Then, under Facebook Login for Business → Configurations →
   Edit, keep only the Instagram accounts asset and the permissions
   `instagram_basic` and `instagram_content_publish`; the template also asks
   for ads, comments and messages. Its token is a system-user token that
   never expires.
5. **Tester.** App roles → Roles → Add People → Instagram Tester → the
   account. Then, in Instagram, Settings → Apps and websites → Tester
   invites → Accept. Meta's docs say an app that serves only your own
   account needs Standard Access, which every app gets: no App Review and
   no Business Verification.
6. **Token.** Back on the Unified login page, step 2 (Generate access
   tokens) lists the account with its ID. Click Generate token and copy it.
7. **Look first.** With an admin account, `GET /instagram-posts/plan` shows
   today's events and caption, and
   `POST /instagram-posts/publish?kind=week&dryRun=true` draws the slides and
   returns their links. Neither needs the token.
8. **Railway.** In the `tulum-api` service's Variables, set
   `INSTAGRAM_ACCESS_TOKEN`, and `INSTAGRAM_USER_ID` to the account ID from
   step 6 (without it, the API asks Meta for it). From then on the schedule
   posts by itself; the first post goes out at the next scheduled 18:05, or
   now with `POST /instagram-posts/publish?kind=<kind>`. Optional:
   `INSTAGRAM_POSTS_SCHEDULE`, `INSTAGRAM_POSTS_MAX_SLIDES` and
   `INSTAGRAM_GRAPH_API_VERSION`.
9. **Stories.** Apply the publishing history's migration (see above); the
   stories use the same token and start at the next slot. Optional:
   `INSTAGRAM_STORIES_SCHEDULE`, `INSTAGRAM_STORIES_EVENTS` and
   `INSTAGRAM_STORIES_WINDOW_HOURS`. `GET /instagram-stories/plan` shows
   whether everything is set up, and
   `POST /instagram-stories/publish?dryRun=true` draws a run's stories to
   look at.
10. **New Year campaign.** Nothing to set: it starts at its first time in
    December with the same token and the history. Optional:
    `INSTAGRAM_NEW_YEAR_POSTS`, `INSTAGRAM_NEW_YEAR_STORIES` and
    `INSTAGRAM_NEW_YEAR_STORY_EVENTS`; `off` in both schedules stops it.

## Admin routes

| Route | What it does |
| ----- | ------------ |
| `GET /instagram-posts/plan?kind=` | The events and caption of a post (by default today's), the schedule, whether Instagram and R2 are set up, and today's record. Changes nothing. |
| `POST /instagram-posts/publish?kind=&dryRun=true` | Draws the post and stores its slides to look at; posts nothing. Without `dryRun`, publishes now, once a day per kind. |
| `GET /instagram-stories/plan` | The stories' schedule and settings, whether Instagram, R2 and the history are set up, the slot running now and its record, the events a run now could show with a random pick from them, and the last day's stories. Changes nothing. |
| `POST /instagram-stories/publish?dryRun=true` | Draws a run's stories and stores them to look at; posts nothing. Without `dryRun`, publishes a run now, outside the schedule, under the same rules (no event twice). |
| `GET /instagram-new-year/plan` | The New Year campaign: its post and story times, the slots running now and next with their records, and the events a carousel and a run of stories now would show, with how many are kept for the eve. Changes nothing. |
| `POST /instagram-new-year/publish?format=post\|story&dryRun=true` | Draws a campaign carousel or run of stories and stores it to look at; posts nothing. Without `dryRun`, publishes now (a carousel once a day), under the same rules. |

## Not built yet

- Events at venues made in the dashboard (see above).
- Collaborator posts with venues: not tried. Meta's overview documents
  collaborators for Facebook Login. Among the venues' own posts, collab
  posts had 1.9 times the engagement of the rest.
- A location on posts: @belgradish tags one on nearly every post. The API
  takes a `location_id`, the ID of a Facebook Page with a location, which
  hasn't been looked up.
- English only; the caption, slide and story text await approval.
- Link stickers on stories: Instagram's API doesn't publish stickers.
- Story metrics (views, link taps): not read yet. Meta keeps them for 24
  hours only.
- Sharper pictures: storing a larger copy of event pictures at import.
