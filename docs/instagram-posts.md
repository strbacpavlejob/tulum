# Instagram posts and Stories

The API promotes events on Tulum's Instagram account in three ways:

- **Weekly posts:** the week's events as carousels, Monday to Saturday
  evenings. A carousel has a cover, one slide per event (its picture, title,
  day and time, venue and a capybara), a list slide with every event on it
  and a closing slide with tulum-app.com.
- **Stories:** one or two events of the next 48 hours, once a day, one
  story per event ([Stories](#stories)).
- **The New Year campaign:** carousels and stories of New Year's Eve's and
  Day's events from 3 December, then of Serbian New Year's (13 and 14
  January) from 5 January, with the capybaras in Santa hats
  ([New Year campaign](#new-year-campaign)).

All of them stay within [how much the account publishes](#how-much-the-account-publishes),
which Instagram's warning of 14 December 2026 set.

They share a [publishing history](#publishing-history) in the database,
so an event is promoted once in each channel (a story, its group's post,
the week's post), and a venue at most three times a week
([Promotion history](instagram-content-lifecycle.md#promotion-history)).
The campaign may show an event again after a cooldown. The
code is in `apps/api/src/instagram-posts/`.

Every post, story and reel the API publishes also gets a row in a ledger,
with how long it stays up: weekly content until the Monday after its week,
the campaign's until it is over, stories never taken down
([instagram-content-lifecycle.md](instagram-content-lifecycle.md)).

The daily Reels and TikTok videos reuse these pieces but keep their own
history, so a reel may show an event a story showed:
[social-videos.md](social-videos.md).

All of them write in one language, Serbian unless `INSTAGRAM_LANGUAGE`
says otherwise ([Language](#language)), and put the venues with the most
Instagram followers first ([Venue followers](#venue-followers)).

## How much the account publishes

On Monday 14 December 2026 at 07:53 the Instagram app showed @tulum_app's
owner "We suspect automated behavior on your account", warning that the
account could be restricted or disabled. Nothing had posted overnight, and
Meta's API had refused nothing. The account was three weeks old, with few
followers. Everything on it goes through Meta's official API (no password
or cookie logins anywhere), but Instagram judges what an account does, not
the tool. From 9 December it had published 11 to 13 times a day (2
carousels, 8 to 10 stories, 1 reel), always at the same minutes. Each day
it also tagged or mentioned 19 to 23 venues, 79 different ones in a week,
most of which didn't follow it. A carousel's venue got two notifications,
its slide's tag and its caption's mention. Others posting 1 to 3 times a
day through the official API (with Make.com) have had the same warning.
Meta publishes no threshold.

That morning the jobs were paused on Railway (`INSTAGRAM_POSTS_SCHEDULE`,
`INSTAGRAM_STORIES_SCHEDULE`, `INSTAGRAM_NEW_YEAR_POSTS` and
`INSTAGRAM_NEW_YEAR_STORIES` set to `off`, `SOCIAL_VIDEO_ENABLED` to
`false`). Delete those variables to start again, once the lighter
defaults below are deployed (before that, the old ones would run). Since
phase 2 of the [content lifecycle](instagram-content-lifecycle.md#cleanup),
`INSTAGRAM_ENABLED=false` alone stops every scheduled Instagram job, and
removing it starts them again with their own schedules. From then on:

- **About one feed post a day:** a weekly carousel, or on the campaign's
  days its carousel instead ([the weekly post steps aside](#schedule)).
- **3 or 4 stories a day:** the daily stories once at 17:00, of 1 or 2
  events, and during the campaign 2 more at 19:00.
- **A venue feature three times a week**, on Tuesday, Thursday and
  Sunday at about 13:00, and only while the day's limit leaves room for
  everything else ([venue features](instagram-content-lifecycle.md#venue-features)).
- **Reels three times a week**, on Monday, Wednesday and Friday
  ([social-videos.md](social-videos.md#settings)).
- **No venue tags unless switched on:** since 18 December 2026,
  `INSTAGRAM_VENUE_TAGS` turns every tag and mention on or off at once.
  It is off when unset; `on` (or `true`, `1`, `yes`) turns them on. With it
  off, carousel slides tag nobody, stories mention nobody and reel
  captions name their venues without the @.
- **One notification per venue, when on:** a carousel tags a venue on its
  slide and only names it in the caption. A story mentions no venue unless
  `INSTAGRAM_STORY_MENTIONS` lists it: the venues' usernames separated by
  commas (list the ones that follow @tulum_app), or `all`. A reel's caption
  @-mentions its 3 to 5 venues.
- **Not at the same minute every day:** a slot goes out 0 to 20 minutes
  after its time (`INSTAGRAM_PUBLISH_DELAY_MINUTES`, 0 to 30, 0 for
  none). The delay comes from the slot's key (`instagram-publish-delay.ts`),
  so every run agrees on it. The cron ticks every five minutes (the reels'
  every ten), so a story goes out at the first tick after its delay. The
  weekly post's run waits its delay before it starts.
- **At most 10 in any 24 hours** (`INSTAGRAM_DAILY_LIMIT`, 1 to 100):
  carousels and stories check it before they publish
  ([the limit](#api-use-and-the-publishing-limit)). Reels, three a week,
  don't check it, but they count toward it.

The plan is about 5 or 6 a day, and 8 on New Year's Eve, against 25
before. Raise the numbers slowly once the account has followers and no
new warning. Don't add a follow or like bot, or anything that logs in with
the account's password: Meta's API can't follow anyone or list followers,
so a follow-back bot (asked for on 27 November 2026) was left out. Keep
venue DMs from the dashboard's Outreach page to a few a day, each written
for its venue.

## Weekly posts

### Schedule

| Day (Belgrade) | Post                                          | Venue types            |
| -------------- | --------------------------------------------- | ---------------------- |
| Monday         | This week in Belgrade: the [weekly overview](instagram-content-lifecycle.md#weekly-overview), every venue by followers | all below              |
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
- The cron runs at 18:05 Belgrade time and again every hour until 21:05.
  Each run waits the day's delay first, 0 to 20 minutes
  ([why](#how-much-the-account-publishes)). A day's post goes out once: the
  runs after it find it recorded and stop.
- **On a day the [New Year campaign](#new-year-campaign) posts a carousel,
  the weekly post steps aside** (outcome `campaign-day`; the log says
  "steps aside"), so that the feed gets one post a day. With the campaign's
  default days, from 15 December the weekly posts go out on Mondays,
  Thursdays and Fridays; the culture, food and taverns events then appear
  in Monday's week post.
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
- Events an earlier post of the same channel promoted are left out, and so
  are other events with their title ([publishing history](#publishing-history)).
  Monday's week post is the overview, the groups' posts are another
  channel, and the stories a third: Tuesday's culture post may show culture
  events Monday's post or a story showed, but two group posts never show
  the same event. The groups' posts also leave out venues at their weekly
  limit (`INSTAGRAM_VENUE_WEEKLY_LIMIT`, default 3); the week's post
  doesn't ([Promotion history](instagram-content-lifecycle.md#promotion-history)).
- Events at venues with more Instagram followers come first
  ([Venue followers](#venue-followers)), then events more guests are going
  to; among equals, events on days the post has fewer events on, so that a
  post isn't all Thursday while nobody has joined anything yet. A venue
  appears once, and so does a title.
  The week's post takes the groups in turn, so the bars, which have about two
  thirds of a week's events, don't fill it.
- A post has at most `INSTAGRAM_POSTS_MAX_SLIDES` slides (6 to 20, default
  10: the cover, 7 events, the list slide and the closing slide), and goes
  out only with at least 3 events. Meta's publishing guide allows 20
  slides, but its error table still says 10, so raise it only after one
  post with more has gone through.
- An event whose picture won't download is swapped for the next pick.

### Slides

- Monday's post is the weekly overview: a cover, list slides of venues and
  their events, and a closing slide with the week's other events
  ([Weekly overview](instagram-content-lifecycle.md#weekly-overview)). With
  `INSTAGRAM_WEEKLY_OVERVIEW=off` it is a post like the groups', below.
- 1080×1350 JPEGs (4:5), sRGB, 150–300 KB each.
- Every slide's header has Tulum's logo, @tulum_app and the slide's number
  ("3/10"): a screenshot of a slide travels without the post, and the
  handle says where it is from.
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
- **The list slide**, before the closing one, when a post has 3 to 8
  events: "Save [the list]" with a bookmark, the cover's heading ("Bars in
  Belgrade this week 7 – 13 Dec"), and a line per event: its group's icon,
  its title, and its day, time and venue (`recapSlide` in
  `instagram-slides.ts`). Up to 5 events, the lines are bigger. It is the
  summary the social media skills say people save and screenshot to send
  on, and it goes with the caption's "Save the list" ask. The ticket
  capybara sits in its corner; the New Year look makes it gold, with
  confetti and the Santa hat.
- The logo is drawn in the host website's colours (`brand.ts`): purple
  (`#6747f7`) hearts and eyes, cut out in the website's dark background
  (`#18181b`), as `apps/host/components/common/logo.tsx` draws it.
- Event pictures are the stored 500×375 copies, shown at 840×630, so they are
  a little soft, and posters are cropped to 4:3 as they were at import.
- The slides are stored in R2 under `instagram-posts/<date>-<kind>-<run>/`
  while Instagram fetches them, and deleted after. A dry run's stay under
  `instagram-posts/preview/` until the next dry run.

### Caption

Modelled on [@belgradish](https://www.instagram.com/belgradish/)'s venue
lists and on the venues' own posts ([why](#where-the-caption-style-comes-from)),
and shaped since 2 January 2027 by the instagram-agent skill
([what changed](#what-the-social-media-skills-changed)):

- A first line that says what the post lists, how many and when, in the
  words people search Instagram with, so the feed shows it whole before
  "more": "Clubs & nightlife in Belgrade this week: 7 picks (4-6 Dec)",
  "Gde izaći u Beogradu ove nedelje: 56 događaja (4-10. jan)" for Monday's
  overview, which counts the whole week (`weekHook`, `groupHook` in
  `instagram-copy.ts`). No emoji in front of it.
- A line per event with its day and venue ("Fri 4 Dec - Jazz Night at
  KPTM"), without an emoji bullet in front of each. The venue is tagged on its
  event's slide while `INSTAGRAM_VENUE_TAGS` is on (it is off by default,
  [why](#how-much-the-account-publishes)); until 14 December 2026 the
  caption @-mentioned it as well,
  which notified it twice ([why that stopped](#how-much-the-account-publishes)).
  Meta's docs don't say whether a carousel's slides take user tags, so a
  slide whose tags are refused is posted untagged; the slides of the first
  posts showed the tags.
- A line on how Tulum works, which says what it does instead of asking,
  and no link: a caption's links can't be tapped, and the profile has it.
- One ask, to send the post to someone or save it, in sentence case
  ("Send this to the friend who never leaves before 5 🪩"). Each kind has
  two send asks and a save ask (`captionHooks`), which take turns by day.
  A send ask names whom to send the post to: a reader who can picture
  that person sends it more often than one asked to send it to "your
  crew", and sends are what brings a post to people who don't follow the
  account. There is no second ask: until 2 January a question for the
  comments and a "join" line followed it, and two asks work as none. It
  never asks for tags: Instagram ranks "tag a friend" down as bait.
- Four hashtags: the city's (#beograd in Serbian, #belgrade in English and
  Russian), #tulumapp, the kind's own (#belgradebars, #kafana,
  #belgradenightlife, #belgradefood, #koncert; #beogradnocu for the week)
  and one more from its list (`HASHTAGS` in `instagram-post-rules.ts`),
  which moves along each Monday, so that no set repeats on every post.

It keeps within Instagram's limits: 2,200 characters (event lines past it
are left to the slides; the ask stays) and 5 hashtags (Instagram has
allowed 5 since December 2025). A title's own @ and # are dropped, so the
caption tags nobody. Its characters are the ones a phone keyboard types:
straight quotes, a hyphen in date ranges ("4-10 Jan"), three dots
(`plainTypography`); the slides keep their typography.

Each slide also has alt text, which screen readers read out and Instagram's
search reads: the cover's heading and count ("Bars in Belgrade this week
30 Nov – 6 Dec: 8 picks"), an event's title, day, time and venue ("Jazz
night, Fri 4 Dec 22:00, Bitef Art Cafe"), the list slide's ask, heading
and events, and the closing slide's lines (`slideAltText` in
`instagram-slides.ts`). Instagram has taken alt text on
image posts and carousel slides since March 2025 (not on stories or
reels); a slide whose alt text is refused is posted without it.

#### What the social media skills changed

On 3 December 2026 the captions and slides were checked against five
published sets of Instagram agent skills: vyralcontent's
[content-skills](https://github.com/vyralcontent/content-skills)
(viral-instagram-reels, viral-captions-and-ctas),
[sergebulaev/instagram-skills](https://github.com/sergebulaev/instagram-skills),
[Jakeschincariol/instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill),
[coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills)
(social) and
[ScrapeAtlas/social-media-agent-skills](https://github.com/ScrapeAtlas/social-media-agent-skills).
They agree that sends, then saves and comments, decide a post's reach to
non-followers, and that hashtags are labels rather than reach. What changed
then (the third pass, on 2 January 2027, is below):

- Send asks name a recipient ("the friend who never leaves before 5")
  instead of "your crew" or "your group chat".
- The last question asks for a comment instead of a tag.
- One broad hashtag instead of two (#beograd and #belgrade), and a set that
  changes week to week.
- Alt text on every slide.

What they suggest that the posts already did: an ask and the heading
before "more", numbered slides, the 4:5 size, the venues tagged, the
keyword in the reels' first frame (the intro's title) and 3–5 hashtags at
the caption's end. Left out: Trial Reels (in the API since December 2025
with `trial_params`, but only for accounts with 1,000 followers), a first
comment from the account (Instagram's API can only reply to comments) and
stickers (the API has none). ScrapeAtlas's skills research other accounts
through its paid API, which Tulum doesn't use.

On 5 December 2026 the same sets were installed for Claude Code (as plugins
and skills) and checked again, for what the first pass didn't change:

- **The list slide** before the closing one ([Slides](#slides)).
  sergebulaev's carousel planner ends a carousel on "a one-slide summary
  (the saveable artifact) and one ask", and Jake Schincariol's on a recap
  slide, "the one people screenshot and send". Posts show 7 events instead
  of 8 to keep 10 slides.
- **Reels end on the send ask**, on a card of its own before the outro, in
  the caption's words ([social videos](social-videos.md#the-video)):
  vyral's reels skill puts the named-person send ask at the end, on
  screen, with its own beat, since sends bring a reel to people who don't
  follow the account.
- **A reel's title is on its first frame**: the skills call the first three
  seconds a cliff and the first frame the hook, read before anyone
  unmutes. The title used to spring in over its first half-second, so the
  first frame was empty.

Left as they are: the stories already follow what the skills ask of one
that the API can make (one idea a frame, text below the top band, the
venue mentioned, until 14 December); what else they ask for, stickers, polls, links and
reshares of a post, needs the app. Posting times stay as they are: the
[insights job](#insights) reads each post's numbers once the token has the
insights permission, but when the audience is online (`online_followers`)
needs 100 followers and isn't read.

On 2 January 2027 the captions, slides, stories and reels were checked
against Jake Schincariol's
[instagram-agent skill](https://github.com/Jakeschincariol/instagram-agent-skill)
alone (its ig-caption, ig-carousel, ig-story, ig-reel and ig-human), with
its own linters (`caption.py`, `detect.py`, `humanize.py`) on the
generated captions. Its ig-comment, ig-dm and ig-reply automate replies
and messages, which Tulum's API doesn't do ([why](#how-much-the-account-publishes)).
What changed:

- **A carousel's caption opens with what it lists**, in the words people
  search with (the skill's "job B": the caption is the content), and ends
  on its one ask. Search reads the caption: "Bars in Belgrade this week: 7
  picks (4-6 Dec)" is found by "bars in Belgrade", a capitals ask was not.
- **One ask.** The question for the comments and the imperative "join"
  line with tulum-app.com went: two asks work as none, and a caption's
  link is dead text. The "how Tulum works" line stays, as a description.
- **No shouting, no emoji bullets, no typeset characters**: the asks are
  in sentence case, the event lines lost their emoji, the ✨ in the heading
  went, and quotes, dashes and ellipses are typed ones. The skill's
  ig-human names these the most template-looking things in a caption.
- **Four hashtags**, not five: up to five are allowed, and five or more
  reads as a wall.
- **Reels** (the skill's "job A": the video hooks the viewer) keep the ask
  as their first line and get the same second line as the carousels; the
  card before the outro says the ask in six words or fewer ("Send this to
  your crew", "Save this for later"), as on-screen text is read before it
  is heard ([social videos](social-videos.md#the-video)).
- **Venue features** open with "Meet {venue}" without the pin emoji in
  front, then "Bars in Belgrade, {address}".
- **@tulum_app on every slide**, in the header by the slide's number: a
  screenshot travels without the post.
- **A story's text ends above y = 1600**, where the reply field starts on
  many phones; the picture card is a little smaller to make room.

Measured with the skill's `detect.py` on the English samples (70 or more
with no check under 55 passes): a group's post 72 (it was 57), a venue
feature 92 (57), a reel 64 (52) and the week's post 61 (55); every
structural tell it flags (capitals, emoji bullets, the ✨, the hashtag
wall) is gone. What holds the last two under 70 is "burstiness": a list of
events reads as even sentences, and it is data, not prose. `caption.py`
passes them on length, the first line, hashtags, links, emoji and the
search words; it reports "no call to action" because its patterns know
"save this" and "share this" but not "send this".

Left for later: the reels' safe area (the skill keeps text above y = 1440
and out of the right 230 px; the reels use 1480 and 150, and moving them
needs every scene re-rendered) and the closing slide's three short lines
("Discover events. Meet people. Find your vibe."), which the skill's
ig-human flags as a rule-of-three but which are Tulum's own words.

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
  again. While Redis doesn't answer, nothing is posted. The ledger's row
  says the same (`unknown`), and the hourly recovery reads the post's
  container to tell whether it went out
  ([Unclear publications](instagram-content-lifecycle.md#unclear-publications));
  it never touches the Redis record.
- **Token.** Unified login's system-user token never expires, so the API
  never renews it; it stops working only if the app loses the account (the
  tester role or the business portfolio's access is removed). An Instagram
  Login token lasts 60 days: before a post, the API renews it once a week
  (`refresh_access_token`) and keeps the new one in Redis
  (`instagram-posts:token`), tied to the `INSTAGRAM_ACCESS_TOKEN` it came
  from, so setting a new token on Railway replaces it. A token that stopped
  working shows in the logs as "set a new INSTAGRAM_ACCESS_TOKEN".
- **Limits:** 50 posts a day through the API (one page says 100, and so
  does Tulum's account; stories and reels count too, a carousel once) and
  400 containers a day. Tulum keeps to 10 in any 24 hours
  (`INSTAGRAM_DAILY_LIMIT`, [why](#how-much-the-account-publishes)). The
  busiest day, New Year's Eve, plans 8
  ([the campaign's API use](#api-use-and-the-publishing-limit)). Before
  publishing, a run reads the account's last 24 hours
  (`content_publishing_limit`, a free read): a weekly post that would go
  over waits for the next hourly run.
- **Cost:** nothing. No Apify (its only Instagram poster logs in with a
  browser cookie and posts one picture per run), no paid API.

## Stories

### When

- At 17:00 Belgrade time (`INSTAGRAM_STORIES_SCHEDULE`, e.g.
  `9:30,13:00,18:00`; `off` stops them). Until 14 December 2026 they went
  out at 10:00, 15:00 and 18:00
  ([why that changed](#how-much-the-account-publishes)).
- A slot goes out its delay after its time, 0 to 20 minutes, a different
  delay each day (`INSTAGRAM_PUBLISH_DELAY_MINUTES`).
- The cron looks every five minutes, so the times can change without a
  deploy. A time's run (a *slot*) can go out until 45 minutes after it (after
  its delay), which also covers a restart during a deploy. A slot runs once:
  its record in Redis (`instagram-stories:slot:<date>T<time>`) stops the
  later ticks, and so does the history, should the record be lost.
- A slot whose run published nothing because Instagram or the database
  failed is tried again 10 and 30 minutes after its time (after its delay),
  then left until the next slot. Only one story run publishes at a time, the
  New Year campaign's carousels included (`instagram-stories:lock` in
  Redis); while Redis doesn't answer, nothing is posted.
- Near the daily limit the daily stories give way first: a run leaves 2
  posts of the 24 hours for the day's carousel and reel, shows fewer stories
  when it must, and none at the limit (the slot is then done, `over-budget`,
  and the log says `publishing-limit`).

### Which events

- **Eligible:** active (the Instagram venue scraper's unchecked events are
  drafts) and starting between an hour after the run (a story stays up for a
  day, so one for an event starting sooner would outlive it) and 48 hours
  after it (`INSTAGRAM_STORIES_WINDOW_HOURS`, 2 to 168). The same checks as
  the posts' make an event fit to promote: an imported venue of one of the
  six venue types, a picture in R2, a title with text once emoji are left
  out. The schema has no other validation flag.
- **Not in a story yet:** an event a story showed is left out, and so is
  another event with its title; one in a post can still have its story. So
  are the events of venues at their weekly limit (`INSTAGRAM_VENUE_WEEKLY_LIMIT`,
  default 3: [Promotion history](instagram-content-lifecycle.md#promotion-history)).
  With nothing left the slot is skipped: stories never repeat an event.
- **How many:** one or two, at random each run (`INSTAGRAM_STORIES_EVENTS`:
  `1-2`, or one number such as `3`; at most 10). It was two or three until
  14 December 2026.
- **Picked by night, then followers, then at random, for variety:** never
  two events at one venue or with one title; each pick from a group (bars,
  taverns, clubs, food, culture) the run hasn't shown yet when there is one,
  and at a venue the last day's stories didn't show when there is one.
  Among those, a pick takes tonight's events before tomorrow's (an event
  before 05:00 belongs to the night before), then the events of the venues
  with the most Instagram
  followers ([Venue followers](#venue-followers)), then a group at random,
  then a venue in it, then one of its events, so the bars, which have most
  of the events, don't fill the stories, and a venue with ten events has
  the chance of one with a single event. While no venue's followers are
  known, every venue ranks alike and the picks are at random.
- **Supply:** a weekend has about 140 eligible events in 48 hours; weekdays
  before Monday's scrape have 7 to 11 (26 November 2026). Nine stories a
  day, as there were until 14 December, used the weekday ones up within a
  day or so; one or two a day last.

### The picture

- 1080×1920 JPEG (9:16, what Instagram recommends for stories), drawn like
  the slides: the event's picture on a card over a blur of it, a
  *Tonight*/*Today*/*Tomorrow*/weekday label, the group, title, day and time
  and venue, the venue type's capybara, and a *Join on tulum-app.com* button.
- Instagram covers a story's top 250 px with the account and the progress
  bars, so the text starts below them (`STORY_SAFE_TOP` in
  `instagram-slides.ts`), and on many phones the reply field covers its
  bottom, so the text, the button included, ends at y = 1600
  (`STORY_SAFE_BOTTOM`); a three-line title still fits. The capybara may go
  lower, into the bottom band: it is a picture, not text.
- Instagram's API can't add stickers (a link, a poll, a location), so the
  call to action is part of the picture. A story mentions its venue's
  account (a mention takes no position on a story) only while
  `INSTAGRAM_VENUE_TAGS` is on and `INSTAGRAM_STORY_MENTIONS` lists it, or
  says `all`: a mention notifies the
  venue, and until 14 December 2026 every story mentioned one
  ([why that stopped](#how-much-the-account-publishes)).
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

New Year's Eve is the night Tulum expects to be used most, so for about a
month before it the account shows the events on 31 December and 1 January:
first as many different events as it can, then the ones shown longest ago
again. It was planned to come more and more often as the night came
closer, up to 25 publications on the eve; after Instagram's warning of
14 December 2026 it keeps to [the account's limits](#how-much-the-account-publishes). The
campaign goes out through the same code as the weekly posts and the daily
stories, in a look of its own. Its dates are worked out from the day, so it
comes back every December without a change. The rules are in
`instagram-new-year-rules.ts`, its history and overview in
`instagram-new-year.service.ts`, and the cron is
`instagram-new-year-cron.service.ts`.

### Serbian New Year

Belgrade celebrates again on the night of 13 to 14 January, the Julian
calendar's New Year. From 2 January the campaign is about that night:
everything below applies to it as to 31 December, with 13 January as the
eve and 14 January as the day after. The same Santa-hat capybaras, the
same themes and cooldowns (one day from 10 January), its own words ("Serbian
New Year in Belgrade", "Srpska Nova godina u Beogradu", in Russian "Старый
Новый год") and hashtags (`#srpskanovagodina #pravoslavnanovagodina
#beogradnocu`, unchecked). The weekly posts and daily stories leave 13 and
14 January's events to it from 2 January. Its showings are kept apart
(`instagram-new-year:<year>:serbian-new-year:showings`), so an act listed
on both nights isn't held back on the second.

### Campaign times

Belgrade time, by default:

| Days | Carousels | Events a carousel | Stories |
| --- | --- | --- | --- |
| 3–10 December | every day at 20:00 | up to 5 | 2 events at 19:00 |
| 11–14 December | every day at 20:00 | up to 5 | 3 events at 19:00 |
| 15–30 December | at 20:00 on 15, 16, 19, 20, 22, 23, 26, 27, 29 and 30 December (Tuesdays, Wednesdays, Saturdays and Sundays) | up to 5 | 2 events at 19:00 |
| 31 December | 12:00 | up to 5 | 2 events a run at 13:00 and 18:00 |
| 1 January | 13:00 | up to 5 | 2 events at 16:00 |
| 5–12 January | at 20:00 on 5, 6, 9, 10 and 12 January (2027's Tuesdays, Wednesdays, Saturdays and Sundays) | up to 5 | 2 events at 19:00 |
| 13 January | 12:00 | up to 5 | 2 events a run at 13:00 and 18:00 |
| 14 January | 13:00 | up to 5 | 2 events at 16:00 |

That is 31 carousels (155 places for events) and 42 runs of stories (88
stories), 7 and 11 (22 stories) of them for Serbian New Year. Each slot goes out 0 to 20 minutes after its time. The weekly
post steps aside on a campaign carousel's day, and the daily stories go
out at 17:00. Until 14 December the defaults were every evening, with 47
runs of stories; the table above keeps what ran to then.

- `INSTAGRAM_NEW_YEAR_POSTS` and `INSTAGRAM_NEW_YEAR_STORIES` change the
  times and how many events each run shows: entries separated by
  semicolons, each the days, the times on them and, after an `x`, the
  events, e.g. `12-03..12-10@19:00x2; 12-31@11:00,16:00x5`. Days run from
  1 December (`12-01`) to Serbian New Year's Day (`01-14`), and a range may
  cross the new year (`12-30..01-01`). Setting either variable replaces its
  whole default, January's times included. Without an `x` a carousel shows 5 events
  and a run of stories 3; a run shows 1 to 10 (a carousel also no more than
  `INSTAGRAM_POSTS_MAX_SLIDES` allows). `off` stops either one; entries
  that don't read are left out and logged.
- The cron (`instagram-new-year`) looks every five minutes, like the daily
  stories'. A time's run (a slot) goes out once, until 45 minutes after its
  time; its record in Redis (`instagram-posts:new-year-slot:<slot>` and
  `instagram-stories:new-year-slot:<slot>`) stops the later ticks. A failed
  slot is tried again 10 and 30 minutes after its time. A carousel also has
  its own record, as the weekly posts do
  (`instagram-posts:published:<slot>:new-year`).
- The campaign's carousels and stories, and the daily stories, publish one
  run at a time (`instagram-stories:lock`), so that the campaign's runs read
  and add to its history one after another. A run that finds another one
  publishing waits for the next tick.

### Which events the campaign shows

- **The night's events:** active events at imported venues with a picture
  in R2, as for the weekly posts, that start on 31 December or 1 January
  in Belgrade (from 2 January, on 13 or 14 January). A carousel shows events still to come; a story, events an
  hour or more ahead. Cancelled events (no longer `active`) and events that
  have started are never shown. Events the scrapers bring in are candidates
  from the next run on.
- **The campaign's own:** while it is on, the weekly posts and the daily
  stories leave New Year's Eve's and Day's events to it, so that they are
  shown with its look and words. With both its schedules `off`, they show
  them like any others, once.
- **In this order** (each run, for its format):
  1. events never shown, in either format;
  2. events never shown in this format, shown only in the other one;
  3. events this format showed before, once their cooldown is over, those
     shown longest ago first, then those at venues with more followers.

  An act listed at two venues counts as one: an event whose title another
  shown event has counts as shown.
- **Never twice a day:** an event shown today, in a carousel or a story, is
  left for another day.
- **A carousel** takes up to its slot's events, a venue and an act once,
  the venues with more followers first. When enough never-shown events fit
  one theme, it is that theme's (see
  below); otherwise it takes every group in turns, like the week's post,
  and spreads its picks over the eve's afternoon matinées (before 17:00),
  the eve's night (to 05:00 on New Year's Day), live music and New Year's
  Day. A theme never costs a never-shown event its place. With fewer events
  to show it goes out smaller, down to 2; with fewer still the slot is
  skipped (`not-enough-events`, not a failure).
- **Stories** take each tier as the daily ones do: the most-followed
  venues first, then at random, preferring groups the run hasn't shown and
  venues the last day's stories didn't.
  With nothing to show, the slot is skipped (`nothing-to-publish`).
- **Supply:** on 2 December 2026 the database had no events after 20
  December. EventZeka listed 107 events on New Year's Eve, 64 of them
  nightlife or live music with a time, which its scraper imports, at 47
  venues, and 5 on New Year's Day. Many of the eve's are afternoon
  matinées.

### Showing events again

Unlike the weekly posts and the daily stories, which show an event once,
the campaign shows events again once every event has had its turn:

| Format | Cooldown | From 28 December |
| --- | --- | --- |
| Carousel | 7 days | 1 day |
| Story | 3 days | 1 day |

- `INSTAGRAM_NEW_YEAR_POST_COOLDOWN_DAYS` and
  `INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS` (1 to 30) change the cooldowns,
  and `INSTAGRAM_NEW_YEAR_LAST_MINUTE_FROM` (`12-28`) the day from which
  both are a day, for last-minute plans. It counts back from either eve:
  `12-28` is also 10 January.
- Days are Belgrade's: an event in a carousel on the 5th can be in one again
  from the 12th.
- Reels keep their own history and aren't counted
  ([social-videos.md](social-videos.md)).
- **Where the showings are kept.** The publishing history has one row per
  event (its unique key lets the weekly posts and the stories claim an event
  at once), so it keeps an event's first showing, whichever job made it.
  The campaign keeps every showing of its own in Redis
  (`instagram-new-year:<year>:showings`, until a month after New Year's
  Day) and reads both. No migration is needed. If Redis lost the record,
  the campaign would still know every event's first showing from the
  history, and could only show an event again sooner than its cooldown.

**Coverage**, from a simulation of the default schedule:

| Events | All imported by 3 Dec: every event shown by | Carousels alone | Shown by 20 Dec | Showings (repeats) |
| --- | --- | --- | --- | --- |
| 50 | 10 Dec | 12 Dec | 50 | 269 (219) |
| 70 | 12 Dec | 16 Dec | 70 | 271 (201) |
| 100 | 16 Dec | 22 Dec | 100 | 271 (171) |
| 150 | 22 Dec | 31 Dec | 136 | 274 (124) |

When the events arrive with the scrapes instead (60% by 3 December, then
on the 7th, 10th, 14th and 28th), each is shown within a day of arriving;
the last ones, on the 28th, the same day.

### Themes

A carousel tries the themes in turn, a different one first each day, and
takes the first one with enough never-shown events:

| Theme | Its events |
| --- | --- |
| New Year's Eve: Club Edition 🪩 | clubs, on the eve |
| New Year's Dinner & Drinks 🥂 | restaurants, cafés, bars and taverns, on the eve |
| New Year's Matinée ☀️ | the eve's afternoon events |
| Live Music & Concerts 🎤 | concert venues, and bands by their title or tags |
| New Year's Day & Afterparties 🎉 | New Year's Day's events |
| Last-Minute New Year's Eve Plans ⏰ | any of the eve's; first on 30 December and from 14:00 on the eve |

On the eve's morning the matinées come first, and on New Year's Day its
own. A carousel without a theme is "New Year's Eve in Belgrade".

### Look and words

- **Capybaras in Santa hats:** the same ones as everyday, from
  `apps/api/assets/instagram-posts/xmas/`.
- **Cover:** the theme, or "New Year's Eve in Belgrade", over "Ring in
  2027" in gold ("Hello 2027" on New Year's Day), the days ("31 Dec – 1
  Jan", then "1 Jan"), a countdown ("28 days to go", "Tomorrow",
  "Tonight"), the ticket capybara, confetti and the groups. The years come
  from the date.
- **Closing slide:** "New year. New people. Find your vibe." with the phone
  capybara and tulum-app.com.
- **Stories:** the daily stories' picture with confetti, and "New Year's
  Eve" or "New Year's Day" in gold where they say Tonight or Tomorrow.
- **Caption:** like the weekly posts', with one of three asks, which take
  turns by the hour ("SAVE THIS FOR NEW YEAR'S EVE 📌", "SEND THIS TO
  WHOEVER STILL HAS NO NYE PLANS 🥂", "WHERE ARE YOU RINGING IN 2027? 🎆";
  on New Year's Day "THE PARTY ISN'T OVER 🥂"), the heading with the theme and the countdown
  ("New Year's Eve: Club Edition 🪩 31 Dec – 1 Jan · 26 days to go"), each
  event with its time and its venue tagged, a question for the comments
  ("Tell us where you're ringing it in 👇"), Tulum's line for the night
  ("Going out for New Year's? Join your party on Tulum…") and the city's
  tag, `#tulumapp #novagodina #doceknovegodine #beogradnocu`. The two New
  Year hashtags haven't been checked against what Belgrade's venues use.
- In `INSTAGRAM_LANGUAGE`, Serbian by default ([Language](#language)):
  "Dočekaj 2027", "Još 28 dana", "Doček u klubu", "Nova godina. Novi
  ljudi. Pronađi svoj vajb."; the words await approval, like the rest.

### API use and the publishing limit

From 15 December each campaign day publishes at most (the daily stories
at two, a reel every day, though reels go out three days a week):

| Day | Campaign carousels | Campaign stories | Daily stories | Weekly post | Reel | Total |
| --- | --- | --- | --- | --- | --- | --- |
| Tue, Wed, Sat, Sun to 30 Dec | 1 | 2 | 2 | 0 | 1 | 6 |
| Mon, Thu, Fri to 30 Dec | 0 | 2 | 2 | 1 | 1 | 6 |
| 31 Dec | 1 | 4 | 2 | 0 | 1 | 8 |
| 1 Jan | 1 | 2 | 2 | 0 | 1 | 6 |

Until 14 December the plan went up to 21 a day from 28 December and 25 on
the eve, and the days from 9 December published 11 to 13; Instagram warned
the account that morning ([what changed](#how-much-the-account-publishes)).

Instagram allows 50 a day (Tulum's account reads 100); Tulum keeps to 10
in any 24 hours (`INSTAGRAM_DAILY_LIMIT`). The 24 hours before a run hold
the evening before's posts as well, so the limit sits above a day's plan.
Before publishing, a run reads the account's last 24 hours
(`content_publishing_limit`, a free read; when it can't be read, the run
goes ahead) and keeps room for more important content:

- carousels, weekly and the campaign's, publish while there is room for
  one; a campaign carousel at the limit is tried again 10 and 30 minutes
  after its time, a weekly post at the next hourly run;
- the campaign's stories leave 1 post for the carousel;
- the daily stories leave 2, for the carousel and the reel.

A story run with less room shows fewer stories, and none at the limit (the
slot is done, `over-budget`). Reels aren't held back, but they count.

### Looking first, and the logs

`GET /instagram-new-year/plan` shows:

- `campaign`: the slots with their events, the next ten, the cooldowns,
  the coverage (New Year's events available, shown, left, the share shown,
  repeats, and each format's events and showings), each day's estimated
  API use with the busiest, and the account's last 24 hours;
- `post` and `stories`: the slot running now and its record, the next one,
  the candidates, how many were never shown, those held back (shown today,
  or cooling down), and what a carousel (with its theme and caption) and a
  run of stories now would show.

`POST /instagram-new-year/publish?format=post&dryRun=true` (or
`format=story`) draws them and stores them in R2 to look at: it writes no
history and uses no slot. Without `dryRun` it publishes now under the same
rules: a carousel once a day, stories as often as asked.

The campaign logs one line per happening, `instagram-new-year.<name>`
followed by its fields as JSON: `published` (format, slot, events, repeats,
theme, link), `slot-skipped` (with its reason), `not-enough-events`,
`cooldown` (events held back), `publishing-limit` and `quota-not-read`. Its
stories also log the stories' own lines, with slots named
`new-year:<slot>`.

## Language

`INSTAGRAM_LANGUAGE` sets the language of the weekly posts' slides and
captions, the stories, the New Year campaign and the daily videos (their
titles, calls to action, Reels captions and TikTok captions): `RS` (or
`SR`) for Serbian, `EN` for English and `RU` for Russian, the keys the
app's language setting uses, in any case. Unset, or anything else, means
Serbian.

- Serbian is written in Latin script and says "ti" to the reader, Russian
  says "вы", as the app does.
- The words are in `instagram-copy.ts` (posts, stories and the campaign)
  and `apps/api/src/social-videos/social-video-copy.ts` (the videos').
- Dates follow the language: "Pet 4. dec", "26–29. nov" and "30. nov –
  6. dec" in Serbian, "Пт, 4 дек." and "26–29 нояб." in Russian. Counts
  take the word's right form: "1 događaj", "5 događaja"; "1 событие",
  "3 события", "5 событий".
- Captions put 📍 between an event and its venue in Serbian and Russian,
  where English says "at". The hashtags are the ones Belgrade's venues use
  in every language, but for the city's: #beograd in Serbian, #belgrade in
  English and Russian.
- Satori can't measure text, so the slides estimate it (`textEms` in
  `instagram-slides.ts`): the lines that are longer in Serbian or Russian
  (the week's cover, the campaign cover's greeting, the closing slide and
  the group chips) take a smaller size to stay on one line, and a story's
  button takes two lines ("Pridruži se na / tulum-app.com") when one would
  reach the capybara.
- Titles and venue names stay as the sources wrote them.
- The Serbian and Russian words, like the English ones, await approval.

## Venue followers

`venue_contacts.instagram_followers`
(`migrations/20261202201116_venue_contacts_instagram_followers.sql`) holds
how many followers a venue's Instagram account had when it was last read,
and `instagram_followers_updated_at` when. Null while unknown, which
counts as none.

- **First:** a weekly post and the campaign's carousels rank their
  candidates by the venue's followers, then by guests going; a run of
  stories, the campaign's stories and the daily video take the
  most-followed venues of each tier first, then pick at random among them.
  Every run still shows a venue once, and an act once.
- **Filled once** on 2 December 2026 by
  `data-fixes/20261202_instagram_followers.sql`, from Apify's Instagram
  profile scraper (`apify/instagram-profile-scraper`): of the 589 accounts
  of 590 venue contacts, 239 came from the venue picture job's runs of 24
  November to 2 December and 332 from a run on 2 December ($0.90); 18 gave
  nothing (renamed, removed or private) and stay null. Lafayette has the
  most, 112,322.
- **To apply:** run the migration, then the data fix, in the SQL editor
  (agents can't). Until the migration is applied, the API reads the events
  without the column and logs a warning on each read, so every venue ranks
  alike.
- **Not refreshed yet:** a job will update the counts; until then they
  stay as read on 2 December.

## Publishing history

`social_media_publications`
(`migrations/20261126213507_social_media_publications.sql`) has a row per
event a story or a post promoted: the event, the platform (`instagram`), the
format (`story` or `feed`), the channel (`story`, `feed` for a group's post,
`overview` for the week's post) and the week, the run (`story:<slot>:<run>`
or `feed:<date>:<kind>:<run>`), the status, and once published the media
id, link and time.

- **Once per channel.** Its unique key (event, platform, channel, week)
  lets an event be promoted once in each channel and week; the posts and
  stories leave out an event their channel promoted in any week
  ([Promotion history](instagram-content-lifecycle.md#promotion-history),
  from `migrations/20261230203512_social_media_publications_channels.sql`;
  before it the key was (event, platform): once on Instagram, in any
  channel). Runs claim their events by inserting rows that skip events
  already there, so two runs can't take the same event in a channel,
  whichever job they belong to. The New Year campaign's runs claim the same way, but only to record
  an event's first showing: they show an event again after its cooldown,
  and keep those showings in Redis
  ([Showing events again](#showing-events-again)).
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
- **Not the ledger.** These rows record which events were promoted and go
  with them; the media themselves, with their lifecycle and expiry, are in
  `social_media_posts`, which keeps them after the events are gone
  ([The ledger](instagram-content-lifecycle.md#the-ledger)).

## Insights

Instagram's own numbers for each post, so that posts can be compared by
how many people they reached, sent them on, saved them or followed,
rather than by likes. The audit of 2 January 2027 had only likes to go on
(0 to 6 a post) and the dashboard's totals.

- **What is read.** Every feed post and reel on the account, whether the
  API or a person made it: for a feed post (a carousel or an image)
  `views`, `reach`, `saved`, `shares`, `likes`, `comments`,
  `total_interactions`, `follows` and `profile_visits`; for a reel the
  same without the last two, plus `ig_reels_avg_watch_time`
  (milliseconds) and `reels_skip_rate`. Stories aren't read: Meta keeps
  their numbers for 24 hours. Meta gives no follower and non-follower
  split per post.
- **When.** Daily at 05:20 (`instagram-insights` in
  `instagram-content-cron.service.ts`), each post twice: 50 hours after it
  went up (`day2`; Instagram's numbers lag up to 48 hours) and a week after
  (`day7`). A post already a week old when first seen is read once, as
  `day7`, so the first run reads every post so far: Meta keeps a post's
  insights for two years. A run reads at most 60 posts, oldest first, and
  leaves the rest to the next. A post with too few viewers for Instagram
  to show any (under 5) gets an empty capture.
- **Where.** `social_media_post_insights`
  (`migrations/20270102150000_social_media_post_insights.sql`): a row per
  post and capture, with the post's kind, link and time and the metrics
  as JSON. Each capture is written once and never changed; the API may
  add and read rows, not change or delete them.
- **What it needs.** The token's configuration must include
  `instagram_manage_insights` ([Setup](#setup), step 4), and the migration
  must be applied. Without the permission every read is refused with
  `(#10) Application does not have permission for this action`, and a run
  stops at the first with `instagram-insights.no-permission` in the logs;
  without the migration it does nothing and asks Instagram nothing.
- **It only reads.** The job reads Instagram and writes only its own
  table: nothing is published, changed or taken down.
  `INSTAGRAM_INSIGHTS=off` stops it, and so does `INSTAGRAM_ENABLED=false`.
- **Logs.** `instagram-insights.run {"checked":…,"stored":…,"left":…}`,
  `.read-failed`, `.store-failed` and `.no-permission`.

Comparing posts, in the SQL editor:

```sql
SELECT published_at::date, media_product_type, capture,
  (metrics->>'reach')::int AS reach, (metrics->>'shares')::int AS shares,
  (metrics->>'saved')::int AS saved, (metrics->>'follows')::int AS follows,
  round((metrics->>'shares')::numeric / nullif((metrics->>'reach')::int, 0), 3) AS shares_per_reach,
  permalink
FROM social_media_post_insights
WHERE capture = 'day7'
ORDER BY shares_per_reach DESC NULLS LAST;
```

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
   `instagram_basic`, `instagram_content_publish` and
   `instagram_manage_insights` (for the [insights job](#insights)); the
   template also asks for ads, comments and messages. Its token is a
   system-user token that never expires. Until 2 January 2027 the
   configuration had only the first two: adding the third takes a new
   token (step 6) in `INSTAGRAM_ACCESS_TOKEN`.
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
   `INSTAGRAM_LANGUAGE` (`RS` by default, `EN` or `RU`),
   `INSTAGRAM_POSTS_SCHEDULE`, `INSTAGRAM_POSTS_MAX_SLIDES`,
   `INSTAGRAM_GRAPH_API_VERSION`, `INSTAGRAM_DAILY_LIMIT` (10) and
   `INSTAGRAM_PUBLISH_DELAY_MINUTES` (20)
   ([How much the account publishes](#how-much-the-account-publishes)).
   Apply the followers' migration and data
   fix ([Venue followers](#venue-followers)) for the most-followed venues
   to come first.
9. **Stories.** Apply the publishing history's migration (see above); the
   stories use the same token and start at the next slot. Optional:
   `INSTAGRAM_STORIES_SCHEDULE`, `INSTAGRAM_STORIES_EVENTS`,
   `INSTAGRAM_STORIES_WINDOW_HOURS`, `INSTAGRAM_VENUE_TAGS` (off: no venue
   tags anywhere) and `INSTAGRAM_STORY_MENTIONS` (the
   venues a story may mention). `GET /instagram-stories/plan` shows
   whether everything is set up, and
   `POST /instagram-stories/publish?dryRun=true` draws a run's stories to
   look at.
10. **New Year campaign.** Nothing to set: it starts at its first time in
    December with the same token and the history. Optional:
    `INSTAGRAM_NEW_YEAR_POSTS`, `INSTAGRAM_NEW_YEAR_STORIES`,
    `INSTAGRAM_NEW_YEAR_POST_COOLDOWN_DAYS`,
    `INSTAGRAM_NEW_YEAR_STORY_COOLDOWN_DAYS` and
    `INSTAGRAM_NEW_YEAR_LAST_MINUTE_FROM`; `off` in both schedules stops
    it.
11. **Insights.** Apply
    `migrations/20270102150000_social_media_post_insights.sql`, with the
    token from a configuration that has `instagram_manage_insights`
    (step 4). The job runs at the next 05:20, or now with
    `POST /instagram-content/insights/run`; `GET /instagram-content/insights`
    shows what it stored ([Insights](#insights)).

## Admin routes

| Route | What it does |
| ----- | ------------ |
| `GET /instagram-posts/plan?kind=` | The events and caption of a post (by default today's), the schedule, whether Instagram and R2 are set up, and today's record. Changes nothing. |
| `POST /instagram-posts/publish?kind=&dryRun=true` | Draws the post and stores its slides to look at; posts nothing. Without `dryRun`, publishes now, once a day per kind. |
| `GET /instagram-stories/plan` | The stories' schedule and settings, whether Instagram, R2 and the history are set up, the slot running now and its record, the events a run now could show with a random pick from them, and the last day's stories. Changes nothing. |
| `POST /instagram-stories/publish?dryRun=true` | Draws a run's stories and stores them to look at; posts nothing. Without `dryRun`, publishes a run now, outside the schedule, under the same rules (no event twice). |
| `GET /instagram-new-year/plan` | The New Year campaign: its slots and the next ten, cooldowns, coverage (events available, shown, left, repeats, showings by format), each day's estimated API use and the account's last 24 hours, and what a carousel and a run of stories now would show and why. Changes nothing. |
| `POST /instagram-new-year/publish?format=post\|story&dryRun=true` | Draws a campaign carousel or run of stories and stores it to look at; posts nothing, writes no history and uses no slot. Without `dryRun`, publishes now (a carousel once a day), under the same rules. |
| `GET /instagram-content/posts` and the routes after it | The ledger of what the API published, and a person's answers for unclear publications ([instagram-content-lifecycle.md](instagram-content-lifecycle.md#admin-routes)). |
| `GET /instagram-content/insights?limit=` | The newest insights captures (50 by default, 200 at most): each post's metrics two days and a week after it went up ([Insights](#insights)). Reads the database only. |
| `POST /instagram-content/insights/run` | Reads the insights that are due now, as the 05:20 run does. Reads Instagram and writes only `social_media_post_insights`. |

## Not built yet

- Events at venues made in the dashboard (see above).
- Collaborator posts with venues: not tried. Meta's overview documents
  collaborators for Facebook Login. Among the venues' own posts, collab
  posts had 1.9 times the engagement of the rest. Forum reports say an
  invite made through the API stays pending without notifying the venue,
  and that a private or age-restricted (18+) account, as many clubs are,
  refuses it, so it was left out of the 2 January 2027 changes.
- A location on posts: @belgradish tags one on nearly every post. The API
  takes a `location_id`, the ID of a Facebook Page with a location, which
  hasn't been looked up.
- A job that refreshes the venues' followers ([Venue
  followers](#venue-followers)).
- Approval of the caption, slide and story text, in all three languages.
- Link stickers on stories: Instagram's API doesn't publish stickers.
- Story metrics (views, link taps): not read yet. Meta keeps them for 24
  hours only.
- Sharper pictures: storing a larger copy of event pictures at import.
