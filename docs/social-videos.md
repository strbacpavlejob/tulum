# Reels and TikTok videos

The API makes a short vertical video of upcoming events once a day, Monday
to Saturday, and publishes it as an Instagram Reel by itself, through
Instagram's API, with a trending track from Instagram's own music library
that fits the venues (Meta's Audio API). The video file is deleted from R2
as soon as Instagram has the reel. TikTok videos are made on the
dashboard whenever an admin likes, and posted by hand. A video has an
intro, a scene per event (its poster, title, venue, day and time, and a
capybara for its venue type), a card asking to send the video on, and an
outro with tulum-app.com.

- **Where:** `apps/api/src/social-videos/` (the NestJS module) and
  `apps/api/video-composition/` (the Remotion composition: React, rendered
  by Chrome, encoded by FFmpeg). Admins make TikTok videos, confirm them and
  preview the reel on the dashboard's [Videos page](#dashboard-page).
- **On by default:** wherever R2 and Instagram's token are set up (the
  `tulum-api` service on Railway), the reel is rendered at 09:00 and
  published from 12:00 Belgrade time without waiting for anyone.
  `SOCIAL_VIDEO_ENABLED=false` stops it ([settings](#settings)); without R2
  (a laptop) nothing runs.
- **Cost:** about $0.10 a month of Railway compute, nothing else, as long as
  Remotion's free license applies ([costs](#costs)).

It reuses the Instagram posts' pieces ([instagram-posts.md](instagram-posts.md)):
their event query and eligibility checks, the Stories' random picks, the
Graph API client and its token, the capybaras, Nunito and the colours.

## What the checks found

These shaped the build; the sources are in [sources](#sources).

**30 November 2026:**

- **Instagram Reels can be published automatically** with the Meta app the
  posts use (`instagram_content_publish`): a container with
  `media_type=REELS`, a status poll, then `media_publish`. A reel counts
  against the account's API posts a day (100 on Meta's page, 50 in its
  carousel section); a post, nine stories and a reel use 11.
- **TikTok can't be posted to by the API for Tulum.** TikTok's content
  sharing guidelines list "a utility tool to help upload contents to the
  account(s) you or your team manages" as not acceptable, unaudited apps
  can only post privately, and each post needs the creator's own privacy and
  consent choices in a UI. So an admin makes the video on the dashboard,
  posts it in the TikTok app and confirms it ([TikTok](#tiktok-videos-from-the-dashboard)).
  TikTok's video endpoints have no music field either.
- **Trending tracks can't go into a video file.** Chart songs carry no
  license for that, and TikTok's Commercial Music Library and YouTube's
  Audio Library can't be used off their platforms. Instagram mutes or
  removes reels with unlicensed music, and business accounts may only use
  licensed music anyway.
- **Remotion is free for companies of up to three people** (everyone counts,
  not only developers), automated rendering included. From four people it is
  the Automators license: $0.01 a render with a $100 monthly minimum.
- **Railway can render it.** The API's container (Railpack, Debian 13, glibc
  2.41) has all 14 libraries Remotion's Chrome needs, and the service may use
  8 vCPU and 8 GB.

**1 December 2026: Instagram's Audio API.** Meta's changelog of 1 June
2026 added it: a reel can carry a track from Instagram's own music library,
attached by Instagram, like one picked in the app.

- `GET /ig_audio?audio_type=music&user_id=…` lists the library's trending
  music; with `search_query` it searches it by keyword. It holds what Meta
  "authorized for third party use" (Meta's changelog: royalty-free music
  from its Sound Collection), so any of it may go on Tulum's reels. Pages of
  25 (`after` cursor; `limit=50` gives 50 at once).
- `audio_configuration={"audio_id":"…"}` on the Reels container attaches
  the track (`audio_volume` and `video_volume`, 1 to 100, default 100). It
  is on the Audio API's page, not in the `/media` reference. A reel with
  attached audio can't be previewed before it goes out, and Meta's docs say
  nothing about the track's start or a region limit.
- It works with Unified login (Tulum's token: a read-only check on 1
  December answered every search) and Facebook Login, not Instagram Login.
  No extra permission or review is listed.
- A published reel's `media_audio_type` says `MUSIC` or `ORIGINAL_SOUND`.
- **What the library holds** (searched 1 December): production music
  (Tony Dark Eyes, Giulio Cercato, Kolektivo, Global Genius…), no chart
  hits and nothing Serbian: "kafana", "tambura", "trubači" and "sevdah" find
  nothing, while "narodna" and "bulgarian" find Balkan and Eastern European
  folk (Azam Ali's "Vecherai Rado", Ljova and the Kontraband). The API has
  no genre or mood field, and a keyword with no real match returns the same
  popular tracks ("Make My Day", "Good Time", "Floods") as any other.
- **Original sounds are left out.** `audio_type=original_sound` lists users'
  audio: speech, bootleg remixes, and on 1 December political and
  nationalist clips under "srpska". Nothing safe to pick by rule.

## Schedule

| Day (Belgrade) | Video                 | Venue types             |
| -------------- | --------------------- | ----------------------- |
| Monday         | This week in Belgrade | all, groups in turn     |
| Wednesday      | Bars & taverns        | `bar`, `tavern`         |
| Friday         | Clubs & nightlife     | `club`                  |
| other days     | none                  |                         |

- Three a week since Instagram warned the account for automated behaviour
  on 14 December 2026 ([instagram-posts.md](instagram-posts.md#how-much-the-account-publishes)).
  Until then there was one Monday to Saturday: culture on Tuesday, food on
  Wednesday, bars on Thursday and tonight's on Saturday. The themes
  `culture`, `food` and `tonight` still work in `SOCIAL_VIDEO_SCHEDULE`.
- The video is rendered from 09:00 and published from 12:00
  (`SOCIAL_VIDEO_GENERATE_AT`, `SOCIAL_VIDEO_PUBLISH_AT`), plus the day's
  delay, 0 to 20 minutes (`INSTAGRAM_PUBLISH_DELAY_MINUTES`, as for the
  posts and stories), and the days come from `SOCIAL_VIDEO_SCHEDULE`
  (`mon:week,wed:bars,fri:clubs`; `off` stops them).
- A cron looks every ten minutes, so the times can change without a deploy.
  Each tick takes one Redis lock (`social-videos:lock`), so ticks never
  overlap, even with several API instances.
- A video made late (the API was down at 09:00) is published as soon as it
  is ready, with events that start an hour or more after that.

## Which events

- **Eligible:** what the Stories accept: active, at an imported venue of the
  six types, with a picture in R2 and a title once emoji are left out,
  starting an hour or more after the publishing time. The week's themes run
  to Sunday night; tonight's to 06:00 the next morning.
- **How many:** 3 to 5 (`SOCIAL_VIDEO_MIN_EVENTS`, `_MAX_EVENTS`). With fewer
  than 3 the day's reel shows the week's events instead (the `week` theme,
  "This week in Belgrade", logged as `theme-fallback`); it is given up only
  when the week has too few too (`render_status` abandoned, "too few
  events"). Three events make 17 seconds, four 20.5 and five 24.
- **Which:** picked as the Stories pick: never two at one venue or with one
  title, groups in turn, venues of the last day's videos last, the venues
  with the most Instagram followers first, then at random
  ([venue followers](instagram-posts.md#venue-followers)).
  Events with a picture of their own come before ones showing their venue's.
  An event whose poster won't download is swapped for another.
- **No repeats:** an event shown in an earlier video (in the last two weeks)
  is left out, and so is another event with its title. Saturday's tonight
  video may remind of events other videos showed
  (`SOCIAL_VIDEO_REMINDER_THEMES`), but not of its own earlier ones. Videos
  have their own history: a reel may show an event a story or carousel
  showed. Reels and TikTok videos keep apart too: a TikTok video may show
  what a reel showed, and reels don't count TikTok videos.
- **Venue limit (reels only):** a reel leaves out venues that had
  `INSTAGRAM_VENUE_WEEKLY_LIMIT` (3) stories, group posts and reels that
  week, and a reel that is up records its events in the posts' promotion
  history (channel `reel`), so they count toward that limit
  ([instagram-content-lifecycle.md](instagram-content-lifecycle.md#reels)).
  TikTok videos pick as before.

## The video

- 1080×1920, 30 fps, H.264 (High, yuv420p, TV-range BT.709) with AAC at
  48 kHz and 128 kbps, moov atom first and no edit lists: inside Instagram's
  Reels spec (which forbids edit lists) and TikTok's. FFmpeg writes edit lists
  for the encoder delay, so the worker copies the file once more without them.
- **Intro** (2 s): the brand, a title from the theme's list (never the
  previous video's), the days it covers, how many events ("5 događaja"),
  and the intro capybara. The title is on the first frame already, its last
  words still springing in: the first frame is a reel's hook, seen before
  anyone unmutes, and it used to be empty.
- **Event** (4 s each): the group's chip and "2/5", the whole poster on a
  card over a faint blur of itself (never cropped: any shape fits), the
  title, venue, day and time, and under them, bottom centre, a capybara
  dancing to suit the venue type.
- **Ask card** (2.5 s): the caption's ask in six words or fewer ("Send
  this to your crew", or "Save this for later" on the days the caption asks
  to save), under the paper plane of Instagram's share button (`AskScene`,
  `reelAskCard` in `social-video-rules.ts`). On-screen text is read at
  arm's length before it is heard, so the caption's longer ask stays in the
  caption (the instagram-agent skill's ig-reel). Sends bring a reel to
  people who don't follow the account, and the reels skill installed for
  Claude puts this ask at the end, on screen, with a beat of its own
  ([why](instagram-posts.md#what-the-social-media-skills-changed)). It
  comes before the outro, so the video still ends on the heart-hands dance.
- **Outro** (3 s): the logo, a call to action from a list ("Pronađi
  događaje. Upoznaj nove ljude."), tulum-app.com on a pill, hearts and a
  capybara.
- **Words** in `INSTAGRAM_LANGUAGE`, the posts' language: Serbian unless
  it says `EN` or `RU` ([language](instagram-posts.md#language)). The
  titles, calls to action and captions are in `social-video-copy.ts`.
- **The logo** in the host website's colours, as on the posts: purple, cut
  out in the website's dark background. The pop look, whose background is
  purple, sets it on a dark tile.
- Half-second transitions; with a library track's tempo, scene lengths
  become whole beats (the ask card about 2 s of them), every cut lands on a
  beat, the video stays between 15 and 27 seconds, and the track starts
  where its first beat meets the first cut (`video-timeline.ts`). A reel with
  Instagram's music has a silent file (Instagram adds the track), so its
  scenes keep their own lengths.
- Text stays clear of what the apps lay over a video: the top 220 px, the
  bottom 440 px and the right-hand button column.
- Two templates, `night` (the slides' night sky) and `pop` (brighter), by
  theme; `SOCIAL_VIDEO_TEMPLATES` limits them.
- The cover is the intro's frame at 1.6 s, rendered as a JPEG and given to
  Instagram as `cover_url`.

## Assets in R2

Permanent assets live under `social-media/assets/` in the `tulum-images`
bucket (`SOCIAL_VIDEO_ASSETS_PREFIX`). They are uploaded by hand; the API
only lists and reads them, through the S3 API (not the CDN), and keeps a
copy of each file it uses on local disk, named by key and ETag, so a file is
downloaded once per version while the container runs. Upload a changed file
under a new name, or wait for the next deploy.

```
social-media/
  assets/
    mascots/<category>/<name>.webm|.gif   animated capybaras
    mascots/manifest.json                  optional per-file settings
    music/<file>.mp3|.m4a|.wav             tracks (optional, see Music)
    music/library.json                     the tracks' licenses and details
  temp/
    videos/<video id>-<run>.mp4            rendered reels and TikTok videos, while needed
    covers/<video id>-<run>.jpg
    previews/<date>-<theme>.mp4|.jpg       previews and dry runs
```

### Capybaras

- **Dances shipped with the API**: `apps/api/assets/social-videos/dances`
  holds 27 looping dances (`<id>.webm`, 512 px, VP9 with alpha, 3–4 s) and
  `manifest.json`, which lists each one's categories and music genres (and
  how it was made: model, cost, BPM, energy). `preparePublicDir` copies them
  into the bundle's `mascots/dances/`, so nothing is downloaded. They were
  made on Higgsfield's API with Kling O3 from the character sheet, starting
  and ending on a relaxed idle pose; see "Making a dance" below.
- Categories: the six venue types (`bar`, `tavern`, `club`, `restaurant`,
  `cafe`, `event_venue`) plus `general`, `dating`, `intro` and `outro`. An
  event scene looks in its venue type, then `general`; the intro in `intro`,
  then `general`; the outro in `outro`, `dating`, then `general`. A dance
  can be in several categories. Only `heart-hands` is in `outro`, so every
  video ends on it, next to the call to action.
- An event scene prefers a dance that suits the event's music: the genres
  `tagGenres()` finds in its tags (techno, rock, jazz, folk…), matched
  against the dance's `genres`, so a rock concert gets air guitar or
  headbanging.
- Formats: a **WebM with an alpha channel** (VP8 or VP9, the better quality)
  or a **GIF**, up to 15 MB, looping seamlessly, the capybara standing on
  the frame's bottom edge. Where both exist under one name, the WebM is used
  (`SOCIAL_VIDEO_MASCOT_FORMAT=gif` turns that round).
- A scene picks one of its category's animations at random (bundled dances
  and any in R2 together), avoiding those of the last five videos and
  repeats within the video.
- Without any animation (or when one won't download), the still capybara of
  the Instagram slides is used (`apps/api/assets/instagram-posts`), and the
  composition makes it bounce, breathe and tilt. So videos work before any
  animation exists.
- `mascots/manifest.json` can change a file's size and side, or turn it off:

  ```json
  { "club/disco-dance": { "height": 420, "placement": "right" },
    "bar/old-cocktail": { "disabled": true } }
  ```

  Defaults: intro 560 px on the right, events 510 px bottom centre (under
  the event's details), outro 520 px bottom centre (on a 1080-wide frame).
  The placements are `left`, `right` and `center`; a bundled dance's key
  in the manifest is `<category>/<id>`, e.g. `club/robot`.

#### Making a dance

1. Start and end frame: the idle reference (Kling Image 4.0 edit of the
   character sheet's views: relaxed stance, soft knees, loose arms), cut
   out and put on #00FF00, 1024 × 1024, the capybara 60% of the height with
   its feet at 90%.
2. Generate with `kling-video/o3/image-reference` on Higgsfield's API:
   the sheet's front, three-quarter, back and face views as `image_urls`,
   the idle frame as `first_frame_url` and `last_frame_url`, `mode: std`,
   `sound: off`, 3–4 s, 1:1, about $0.07 a second. The prompt: the master
   prompt (identity, idle start, the move with weight shifts and secondary
   motion, a lead facial expression for the dance that changes with the
   rhythm, a seamless return to the idle pose, fixed full-body camera, flat
   green background without floor or shadow, no props), under Kling's
   2,500-character limit.
3. Key the green (greenness `(g − max(r, b)) / g` against the backdrop's,
   unmix the backdrop from edge pixels, cap green at `max(r, b)`), cut the
   loop at the frame that best matches the first, crop every frame alike
   with the feet on the bottom edge, encode VP9 with alpha at 512 px,
   CRF 33.
4. Add the file and its entry to `manifest.json`.

### Music

**Reels: Instagram's music.** A reel gets a track from Instagram's library
(the [Audio API](#what-the-checks-found)), trending where one fits, which
Instagram attaches when it publishes the reel. The file itself is silent,
so nothing in it needs a license (`instagram-music.ts`,
`instagram-music.service.ts`).

- **Style:** the venue type most of the video's events share, as for the
  library below (`general` when they're mixed); concerts add the genres
  their tags name.
- **Searches:** each style's keywords, tuned on 1 December 2026 against the
  live library (`SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES` replaces any, e.g.
  `{"tavern":["narodna","bulgarian"]}`):

  | Style       | Searches                                     |
  | ----------- | -------------------------------------------- |
  | club        | techno, house, edm, electronic               |
  | bar         | disco, funk, groove, hip hop                 |
  | cafe        | lofi, acoustic, chill, coffee                |
  | restaurant  | jazz, bossa nova, lounge, romantic           |
  | tavern      | narodna, bulgarian, balkan, accordion, folk  |
  | event_venue | the concerts' genres, then rock, indie, pop  |
  | general     | party, dance, upbeat, summer                 |

- **Choosing:** rules, no AI. A track fits a style by how high its
  searches rank it (the first search counts most), discounted by how many
  other styles' searches find it too (popular tracks come back for any
  keyword), plus a little for a search's word in its title and for an
  artist the style's searches find several tracks of and no other style's
  (a folk band's album). Among tracks that fit, trending ones (the trending
  list, by rank) gain; the last three videos' tracks lose a lot, older ones
  a little; a little chance varies the picks. Tracks shorter than the video
  (plus a second) and a few words that never suit a night out (sleep,
  meditation, lullaby, funeral…) are left out. With nothing fitting, the
  general style's best track; then the most trending track long enough.
- **Calls:** the trending list (50) and every style's searches, about 30
  calls, kept in Redis for six hours (`social-videos:instagram-music`), so
  a day's reel, its retries and the previews share them. A search that
  fails is asked again next time.
- **Attaching:** the track is sent with the Reels container
  (`audio_configuration`, both volumes at their default). When Instagram
  refuses it, the same container is asked for again without it, so the
  reel still goes out; when a container ends in an error about the audio,
  the next try goes without it; and the last try after failed ones goes
  without it, in case it was the trouble. Each is logged (`audio-dropped`)
  and shown on the dashboard.
- **Check:** after publishing, the reel's `media_audio_type` is read: `MUSIC`
  means Instagram plays the track (`reel-audio` log, and on the dashboard).
- **When Instagram's music doesn't answer** (no token, an Instagram Login
  token, Meta down): the reel's file carries a track from the library
  below, if one is licensed for Instagram, else it goes out silent
  (`instagram-music-unavailable`). `SOCIAL_VIDEO_INSTAGRAM_MUSIC=false`
  always does this.
- A preview of the reel shows the track it would get: its name, how it was
  found and, for about a day, Instagram's preview of it. The preview file
  is silent too.

**TikTok videos: TikTok's sounds.** TikTok's API can't add a sound, and
TikTok business accounts may only use its Commercial Music Library. So a
TikTok video carries a library track if one is licensed for TikTok, else it
is silent and its hint says to add a sound in the TikTok app: the style,
and trending commercial sounds when the optional trend refresh found any.

**The music library** (`music/library.json`), optional: tracks Tulum has
the rights to, for TikTok videos and for reels when Instagram's music
doesn't answer. A track is used only when its license allows commercial use
on the platform the video goes to; a TikTok-only license doesn't count for
Instagram.

```json
{
  "tracks": [
    {
      "id": "night-drive",
      "file": "night-drive.mp3",
      "title": "Night Drive",
      "artist": "Someone",
      "source": "https://freemusicarchive.org/…",
      "license": {
        "name": "CC BY 4.0",
        "url": "https://creativecommons.org/licenses/by/4.0/",
        "commercialUse": true,
        "attribution": "Night Drive by Someone (CC BY 4.0)",
        "platforms": ["instagram", "tiktok"]
      },
      "genres": ["house", "electronic"],
      "moods": ["energetic"],
      "bpm": 124,
      "firstBeatSeconds": 0.12,
      "energy": 0.8,
      "durationSeconds": 182,
      "highlightStartSeconds": 45,
      "loudnessLufs": -9.5,
      "regions": ["RS"]
    }
  ]
}
```

- Optional per track: `trending` (popular now), `default` (Tulum's own
  track, used when nothing else fits), `disabled`. Optional at the top:
  `styles`, which replaces any of the default styles below.
- **Choosing:** rules, no AI. A track scores for a genre and a mood of the
  video's style, a tempo in its range, its energy, being trending or Serbian,
  and loses points if the last videos used it. The style follows the venue
  type most of the video's events share; concerts also match the genres
  their tags name (techno, jazz, rock, Balkan…).

  | Style       | Genres                     | BPM     |
  | ----------- | -------------------------- | ------- |
  | club        | techno, house, EDM         | 120–145 |
  | bar         | funk, hip-hop, pop         | 95–125  |
  | cafe        | lo-fi, chill, jazz         | 65–95   |
  | restaurant  | lounge, soul, jazz         | 75–110  |
  | tavern      | Balkan, acoustic, folk     | 90–130  |
  | event_venue | from the tags, else indie, rock, pop | 100–135 |
  | general     | pop, electronic, dance     | 110–130 |

- **Order:** the best-fitting library track; Tulum's default track when no
  track fits; silence when the library has no track licensed for the
  platform.
- **Processing:** the track starts at `highlightStartSeconds` (moved to the
  next beat that lines up with the cuts), is levelled to about −14 LUFS from
  `loudnessLufs` (0.8 volume when unknown), fades in over 0.4 s and out over
  1 s, and loops if shorter than the video.
- **Credit:** a track's `attribution` goes into the caption.
- **Licenses, read on 30 November 2026** (not legal advice): Free Music
  Archive tracks under CC BY or CC0 allow commercial use in videos (credit
  CC BY ones); avoid CC BY-ND (no video), any NC license (no promotion) and
  CC BY-SA (it would make the video CC BY-SA). Pixabay's license lists
  "dating services" among uses it may refuse, which Tulum's matching could be
  taken for. Mixkit's and Uppbeat's terms couldn't be read. TikTok's
  Commercial Music Library and YouTube's Audio Library are for their own
  platforms. Tracks Tulum owns or commissions avoid all of this.
- The library is empty (1 December 2026), so TikTok videos are silent until
  a sound is added in the app.

## Publishing

The daily video is a reel: the API publishes it. A TikTok video is made on
the dashboard and posted by an admin. Each has its own render and file, so
neither waits for the other.

### Instagram Reels

1. The reel's publication is `ready` from its render, and goes out at its
   time (12:00). With `SOCIAL_VIDEO_REQUIRE_APPROVAL=true` it waits in
   `awaiting_approval` until an admin approves it (**Approve reel** on the
   dashboard's [Videos page](#dashboard-page), or
   `POST /social-videos/:id/approve`).
2. **Container:** `media_type=REELS` with the MP4's public URL, the cover,
   the caption, `share_to_feed` (`SOCIAL_VIDEO_SHARE_TO_FEED`, on by
   default) and the track from Instagram's library
   ([music](#music)). The publication moves to `processing` with the
   container's id.
3. **Status:** polled up to six times, 20 seconds apart, then again on the
   next ticks; never a fixed wait. `FINISHED` leads to `media_publish`;
   `ERROR` or `EXPIRED` (and a container still processing after 24 hours)
   counts as a failed try.
4. **Published** only when `media_publish` answers with the reel's id;
   then its link and its sound (`media_audio_type`) are read, and the MP4
   and cover are deleted from R2 in the same tick.
5. **No clear answer** (a timeout, a server error) leaves it `unknown`. The
   next tick reads the container: `PUBLISHED` means the reel is up;
   `FINISHED` means it isn't, and the same container is published again,
   which can't post twice; `ERROR` or `EXPIRED` counts as a failed try. A
   reel that is up is looked up on the account for its link, and taken only
   when exactly one reel posted since the attempt started has its caption;
   otherwise the publication is `published` without a media ID, and a
   person confirms the reel in the ledger
   ([Unclear publications](instagram-content-lifecycle.md#unclear-publications)).
6. **Failed tries** wait 30, 60, then 120 minutes, up to
   `SOCIAL_VIDEO_MAX_RETRIES` (3), then the publication is `abandoned`.
7. **Restarts:** every step is written before the next. A publication left
   `publishing` for 15 minutes (the process stopped before Instagram had a
   container) is tried again; a container alone posts nothing.

The caption opens with its one ask, as the video has hooked the viewer
already: the weekly post's asks for the same events, and for tonight's
video "Send this to whoever you're going out with tonight 🌙" or another,
in sentence case. Then what it shows and when in the words people search
with ("7 things to do in Belgrade this week (4-10 Jan)", "Where to go
tonight in Belgrade (Friday 8 January)"), a line per event with the
venue's Instagram @-mentioned while `INSTAGRAM_VENUE_TAGS` is on (a reel
has no slides to tag them on; off, the default, names the venue without
the @), how Tulum works (no link), a library track's credit when it has one
and four hashtags, chosen as the carousels' are: the city's, #tulumapp and
two per theme ([why](instagram-posts.md#what-the-social-media-skills-changed)).
TikTok's manual caption is unchanged: #beograd #belgrade #tulumapp, two
per theme and #fyp.
Instagram's own tracks need no credit: the reel names them.

### TikTok videos from the dashboard

TikTok's API can't post for Tulum ([findings](#what-the-checks-found)), so
TikTok videos are made when an admin wants one, on any day and from any
theme, whatever the reels' settings and schedule.

1. **Make a TikTok video** on the dashboard's [Videos page](#dashboard-page)
   (`POST /social-videos/tiktok?theme=`). It renders in the background like
   a preview, so the page needn't stay open; one render runs at a time,
   the daily reel's included.
2. It is recorded (`video_key` `tiktok:<date>:<run>`) with a `manual` TikTok
   publication: its caption (no @ tags: the venues' TikTok names aren't
   known) and a hint for the sound. Its events are picked like a reel's,
   leaving out only earlier TikTok videos' ones.
3. Download the video on the phone and post it in the TikTok app with the
   caption, adding a sound from TikTok's Commercial Music Library (business
   accounts may only use those); the hint suggests a style, and trending
   commercial sounds when the trend refresh runs.
4. Confirm it with **Confirm posted**, pasting the post's link if you have
   it (`POST /social-videos/:id/confirm?platform=tiktok&permalink=<link>`),
   or give it up with **Give up**
   (`POST /social-videos/:id/abandon?platform=tiktok`). Either deletes its
   files; unconfirmed after the retention period (72 hours), it is
   abandoned and its files go.

A TikTok render the API restarted under is given up, never retried (and
never turned into a reel): make another.

## Temporary files and cleanup

- Rendered videos and covers are stored under `social-media/temp/` only
  while a platform may still need them.
- **Right away:** when every publication of a video is `published` or
  `abandoned`, its files are deleted and the row's keys cleared
  (`cleanup_status` `cleaned_up`, `assets_deleted_at`). A reel has one
  publication, so its MP4 and cover go in the same tick as `media_publish`
  (or as giving it up); a TikTok video's go when it is confirmed or given up.
- **Kept:** while a publication waits for its time, an approval, a manual
  post or a retry, or Instagram is processing it (it fetches the MP4 while
  the container processes).
- **Hourly sweep** (`:35`): after `SOCIAL_VIDEO_TEMP_RETENTION_HOURS` (72)
  from the render, waiting publications (approval, manual, failed) are
  abandoned and the files deleted; a failed deletion is tried again; files
  under the temporary folder that no row names and that are older than the
  retention (a run that died after uploading, old previews) are deleted.
- Only keys under the temporary prefix are ever deleted, and the settings
  refuse a temporary prefix that overlaps the assets', so the permanent
  assets can't be. Local files of a render are deleted when it ends.
- **Lifecycle rule, recommended:** in Cloudflare, R2 → `tulum-images` →
  Settings → Object lifecycle rules, delete objects with the prefix
  `social-media/temp/` after 7 days: a backstop longer than the retention,
  so it never removes a file a publication needs.

## History

Migration `apps/api/supabase/migrations/20261130105932_social_media_videos.sql`,
applied by a maintainer in the SQL editor (agents can't); its tables were
there on 1 December 2026. Without it the job logs `not-configured` once a
day and renders nothing, and TikTok videos can't be made; previews work.

- `social_media_videos`: a row per video: theme, date, template, the
  intro's title and call to action, the events (ids and a snapshot of
  titles and venues), the capybaras, the track and its license or why there
  was none, `render_status` (`pending`, `rendering`, `rendered`, `failed`,
  `abandoned`), attempts, errors, the temporary keys, size and length, and
  `cleanup_status` (`retained`, `pending`, `cleaned_up`, `failed`).
  `video_key` is unique: one scheduled reel a day (`video:2026-12-01`);
  manual ones add their run, and TikTok videos are
  `tiktok:2026-12-01:<run>`. `music.instagram` holds a reel's track from
  Instagram's library: its id, how it was found, whether Instagram refused
  it (`dropped`) and what the published reel plays (`publishedAudio`).
- `social_media_video_publications`: a row per video and platform:
  `mode` (`api` or `manual`), `status` (`awaiting_approval`, `ready`,
  `publishing`, `processing`, `published`, `failed`, `unknown`, `manual`,
  `abandoned`), caption, the time it may go out, the container, media id
  and link, attempts, the next try, errors and times. Unique per video and
  platform.
- Every status change is a compare-and-set update that names the statuses
  it moves from, so two runs can't take the same step.
- Rows stay after their files are deleted: they are the publication history.
- A reel that is up also gets a row in the ledger of what the API
  published (`social_media_posts`), with its expiry: the night's reel the
  next morning, the others the Monday after their week
  ([instagram-content-lifecycle.md](instagram-content-lifecycle.md)).

## Settings

All on the `tulum-api` Railway service, where none was set until
14 December 2026, when `SOCIAL_VIDEO_ENABLED=false` paused the reels
([why](instagram-posts.md#how-much-the-account-publishes)); otherwise the
defaults apply. Read on every tick, so a change applies
without a deploy. `SOCIAL_VIDEO_TIKTOK_ENABLED` is gone: TikTok videos are
made on the dashboard.

| Variable | Default | What it does |
| -------- | ------- | ------------ |
| `SOCIAL_VIDEO_ENABLED` | `true` | Runs the daily reel; `false` stops it |
| `SOCIAL_VIDEO_DRY_RUN` | `false` | Renders the day's video to `temp/previews/` only: no rows, no platform calls |
| `SOCIAL_VIDEO_INSTAGRAM_ENABLED` | `true` | Publishes the daily video as a reel |
| `INSTAGRAM_ENABLED` | `true` | `false` stops the scheduled renders and reels with every other Instagram job; the hourly sweep still deletes files |
| `SOCIAL_VIDEO_REQUIRE_APPROVAL` | `false` | A reel waits for an admin's approval |
| `SOCIAL_VIDEO_INSTAGRAM_MUSIC` | `true` | Reels get a track from Instagram's library |
| `SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES` | see [music](#music) | JSON: a style's searches, e.g. `{"tavern":["narodna"]}` |
| `SOCIAL_VIDEO_SCHEDULE` | `mon:week,wed:bars,fri:clubs` | Theme per weekday; `off` stops videos |
| `SOCIAL_VIDEO_GENERATE_AT`, `_PUBLISH_AT` | `09:00`, `12:00` | Render and publish times; the reel goes out up to `INSTAGRAM_PUBLISH_DELAY_MINUTES` (20) after |
| `SOCIAL_VIDEO_TIMEZONE` | `Europe/Belgrade` | The clock those times are on |
| `SOCIAL_VIDEO_MIN_EVENTS`, `_MAX_EVENTS` | `3`, `5` | Events per video |
| `SOCIAL_VIDEO_WIDTH`, `_HEIGHT`, `_FPS` | `1080`, `1920`, `30` | Size and frame rate (the layout scales) |
| `SOCIAL_VIDEO_RENDER_CONCURRENCY` | `1` | Frames Chrome renders at once |
| `SOCIAL_VIDEO_RENDER_TIMEOUT_SECONDS` | `600` | The worker is stopped after this, then killed; Chrome's download and the bundle don't count (they have 30 minutes) |
| `SOCIAL_VIDEO_PARALLEL_ENCODING` | `false` | About a third faster, twice the memory |
| `SOCIAL_VIDEO_MAX_RETRIES` | `3` | Tries per render and per publication |
| `SOCIAL_VIDEO_TEMP_RETENTION_HOURS` | `72` | When unfinished videos' files go |
| `SOCIAL_VIDEO_ASSETS_PREFIX`, `_TEMP_PREFIX` | `social-media/assets/`, `social-media/temp/` | R2 folders |
| `SOCIAL_VIDEO_TEMPLATES` | `night,pop` | Templates allowed |
| `SOCIAL_VIDEO_REMINDER_THEMES` | `tonight` | Themes that may repeat other videos' events |
| `SOCIAL_VIDEO_MASCOT_FORMAT` | `webm` | Preferred animation format |
| `SOCIAL_VIDEO_SHARE_TO_FEED` | `true` | Reels also show in the grid |
| `SOCIAL_VIDEO_TRENDING_MUSIC_ENABLED`, `_APIFY_ENABLED` | `false`, `false` | The weekly trend refresh |
| `SOCIAL_VIDEO_MONTHLY_API_BUDGET_USD` | `0` | Its Apify budget; 0 keeps it off |
| `SOCIAL_VIDEO_TRENDS_APIFY_ACTOR`, `_TRENDS_APIFY_INPUT`, `_MUSIC_REFRESH_AT` | none, `{"country":"RS","limit":20}`, `mon 07:00` | Which actor, its input, and when |
| `SOCIAL_VIDEO_REMOTION_LICENSE_KEY` | none | A Remotion company key (`rm_sec_…`), if one is bought |
| `SOCIAL_VIDEO_CHROMIUM_GL` | none | `swangle` gives Chrome software WebGL (4× the CPU; not needed) |

The trend refresh is optional and unofficial (no TikTok or Meta API lists
trending sounds): an Apify actor reads TikTok's trending sounds, within the
budget, counted per month in Redis. Its results are names for the manual
TikTok post's hint; nothing is downloaded. Check an actor's output fields
and price before setting it; the API reads common field names
(`title`/`songName`, `author`/`artist`, `url`/`link`, `isCommerceMusic`).

## Admin routes

All need an admin's session (`AdminGuard`).

| Route | What it does |
| ----- | ------------ |
| `GET /social-videos/plan` | Settings and warnings, what is set up, whether Instagram's music answers (and what trends), today's theme and eligible events, the capybaras and tracks in R2 (and invalid ones), the last week's reels. Changes nothing (it may read Instagram's trending list once an hour). |
| `GET /social-videos` | The last month's reels and TikTok videos (`kind`) with their files' links, music and each platform's status, caption, link and errors. |
| `POST /social-videos/generate?theme=&dryRun=true` | Renders the reel now. A dry run (the default) is a preview: it answers at once (`started`, or `in-progress` while another render runs) and renders in the background into R2. `dryRun=false` records and publishes it like a scheduled reel, and waits for the render. |
| `GET /social-videos/preview` | The latest preview, made here or by the daily dry run: rendering (its stage and progress) or done (the video, too few events, or the error). Kept in Redis while its files are. Changes nothing. |
| `POST /social-videos/tiktok?theme=` | Makes a TikTok video now: answers at once (`started`, `in-progress`, or `failed` with why), renders in the background and records it with its manual TikTok publication. |
| `GET /social-videos/tiktok` | The latest TikTok video made there: rendering or done (with its row's id), too few events, or the error. Changes nothing. |
| `POST /social-videos/tick` | Runs the heartbeat's work now. |
| `POST /social-videos/:id/approve` | Approves the reel. |
| `POST /social-videos/:id/confirm?platform=tiktok&permalink=` | Marks a manual post published. |
| `POST /social-videos/:id/abandon?platform=` | Gives up a platform, or all. |
| `POST /social-videos/:id/retry?platform=` | Tries a failed or abandoned publication again from the same file, while it exists. |

The dashboard's Videos page calls all of them but `tick`, through the host's
`/api/social-videos/*` route handlers.

## Dashboard page

**Videos** in the host dashboard (`/videos`, `apps/host/app/(protected)/videos/`,
its pieces in `apps/host/components/social-videos-page/`) is the admin's view
of all this, made for a phone. The sidebar shows it to admins only, like
Guest reports; anyone else who opens it sees "Admins only" (the API answers
403).

- **Setup:** which settings are on, today's theme and the events it could
  show, what trends in Instagram's music (or why it doesn't answer), what
  isn't set up (the migration, R2, Instagram's token, capybaras, tracks
  left out of the library) and settings the API couldn't read, from
  `GET /social-videos/plan`.
- **TikTok video:** pick a theme and **Make a TikTok video**. It renders in
  the background (minutes; the page reads `GET /social-videos/tiktok` every
  5 seconds and shows the stage: Chrome's download, the template, the
  frames), can be left and opened again, and when done shows the video with
  **Download the video**, its caption with **Copy** and the sound to add,
  and joins the list below, where it is confirmed.
- **Reel preview:** renders the reel now with the track Instagram would add
  (the file is silent; Instagram's own preview of the track plays for about
  a day) and its caption. Always a dry run: the host's route sends
  `dryRun=true` whatever the page asks. It shows the latest preview, the
  daily dry run's too. Without R2 both buttons are off.
- **Videos:** the last month's reels and TikTok videos, newest first, each
  marked: the video behind its cover while the files exist (nothing loads
  until it plays), **Download the video**, the events, the track (for a
  reel: Instagram's, how it was found, whether Instagram refused it and
  whether it plays on the published reel) or why there is none, the TikTok
  sound hint, and per platform its status, caption with **Copy** (folded
  away once published or given up), publish time, link, attempts, error
  and next try.
- **Steps:** **Approve reel** (only with approvals on), **Confirm posted**
  (with an optional link), **Give up** and **Try again**, each only where
  the API allows it. Approving, giving up and trying again ask first: an
  Instagram retry goes out at the next tick without another approval.
- **Not set up:** without the migration the list says that videos show once
  it is applied; an API without this module shows "The API doesn't have the
  videos yet".

## Logs

One line per happening, `social-videos.<name> {json}`, like the Stories'.
Search Railway's logs for `social-videos.`. Among them: `rendered` (events,
capybaras, track, length, size, render time, the worker's and the whole
render's peak memory), `render-progress`, `video-ready`, `too-few-events`,
`render-failed`, `render-interrupted`, `render-abandoned`,
`theme-fallback`, `instagram-music` (the track picked),
`instagram-music-unavailable`, `instagram-music-unread` (searches that
failed), `container-created` (with the track's `audioId`), `audio-dropped`,
`reel-audio` (what the published reel plays), `publication-published`,
`publication-failed`, `publication-abandoned`, `publication-expired`,
`status-unread`, `files-deleted`, `files-not-deleted`, `orphans-deleted`,
`preview-ready`, `tiktok-ready`, `tiktok-failed`, `not-configured` and
`settings` (warnings). Tokens and keys are never logged.

## Rendering

- `VideoRendererService` forks `render-worker.ts` for each render: Remotion,
  Chrome Headless Shell and FFmpeg run there, off the API's event loop.
  Getting ready (Chrome's download, the bundle) has 30 minutes of its own;
  the render's timeout starts when the worker says the render started. The
  worker stops itself at that timeout; the API sends it SIGTERM 15 seconds
  later (Remotion then closes Chrome and FFmpeg) and SIGKILL 15 seconds after
  that. One render runs at a time.
- **Bundle:** the composition is bundled with webpack on the first render
  after a deploy (about 15 seconds) and reused while its sources don't
  change; a broken video build can't fail an API deploy.
- **Chrome:** Remotion downloads Chrome Headless Shell (about 100 MB,
  243 MB unpacked) into `node_modules/.remotion` on the first render after a
  deploy. Its system libraries are already in the API's image. On Railway the
  download took 9.5 minutes (30 November 2026): with the render's timeout
  counting it then, the first render after that deploy was killed.
- **Measured** on a laptop (i7-11800H, 8 cores, 30 November 2026), five events with
  music, 24.5 seconds of video: 178 s to render, about 3 CPU-minutes, peak
  memory 1.2 GB for the worker, Chrome and FFmpeg together, a 9 MB file.
  With `SOCIAL_VIDEO_PARALLEL_ENCODING` it took 124 s but 2.9 GB. On Railway
  (a preview on 1 December 2026: five events, 22 seconds, silent) it took
  116 s after a 12-second bundle, with 1.5 GB for the worker and 2.5 GB for
  the whole render at peak, and a 9.1 MB file; the `rendered` log line
  reports each render's.

## Costs

| Item | Per month | Basis |
| ---- | --------- | ----- |
| Railway compute | about $0.10 | 26 renders of about 3 CPU-minutes and 1.2 GB for 3 minutes, at $0.000463 per vCPU-minute and $0.000231 per GB-minute |
| R2 | $0 | A few MB kept under 72 hours, inside the free tier |
| Remotion | $0 | Free license at three people or fewer; otherwise $0.01 a render, $100 a month minimum |
| Music, capybaras | $0 | Instagram's library through its API; animations made once, outside the pipeline |
| OpenAI, Apify, AI video | $0 | Not used; the trend refresh stays off without a budget |

## Local development

From `apps/api`:

- `pnpm video:studio` opens Remotion Studio with presets (themes, event
  counts, still, WebM and GIF capybaras, with and without music, both
  templates). Its fixtures are generated by
  `video-composition/scripts/prepare-studio.ts` into
  `video-composition/public/` (ignored by git): made-up posters, a
  synthesised 120 BPM beat and two looping capybaras, so they carry no
  third-party rights.
- `pnpm video:sample [preset]` renders a preset to
  `video-composition/out/<preset>.mp4` through the same worker the API uses,
  and prints its time and memory. Nothing is uploaded or read from the
  database.
- `pnpm video:typecheck` type-checks the composition and the scripts (the
  API's own `tsc` leaves `video-composition/` out: it is bundled by Remotion,
  never compiled into `dist/`).
- The folder isn't called `remotion/`: with the API's `baseUrl`, TypeScript
  would take it for the `remotion` package.

## Before it goes live

The reel is on by default, so it starts with the first deploy of this code
to Railway (main). Before that:

1. Confirm the Remotion license applies (three people or fewer), or buy the
   company license and set `SOCIAL_VIDEO_REMOTION_LICENSE_KEY`.
2. The migration: applied (checked 1 December 2026).
3. Optional: `SOCIAL_VIDEO_REQUIRE_APPROVAL=true` for the first days, to
   approve each reel on the Videos page, or **Preview the reel** there first.
4. After the first reel (12:00 on a weekday): its `reel-audio` log line, or
   the Videos page, says whether Instagram plays the track (`MUSIC`). If it
   says `ORIGINAL_SOUND`, or `audio-dropped` appears, Meta took the reel
   without the track; set `SOCIAL_VIDEO_INSTAGRAM_MUSIC=false` to use the R2
   library instead, or tell a developer.
5. Add the R2 lifecycle rule above.
6. Optional: animated capybaras in `social-media/assets/mascots/`, and
   licensed tracks for TikTok videos in `social-media/assets/music/`.

## Not built yet

- Collaborators and a location on reels (the posts have them off by default).
- Approval of the titles, calls to action and captions, in all three
  languages.
- Reading reels' insights.
- Pinning chosen Instagram tracks to a style (only searches can be set).
- Setting where Instagram's track starts: the Audio API has no field for it.

## Sources

Read on 1 December 2026: Meta's Instagram Audio API page (content
publishing), the Instagram Platform changelog (1 June and 30 July 2026),
the IG User Media reference, the Content Publishing and error codes pages;
and a read-only look at the live Audio API with Tulum's token (trending
music, about 40 searches, paging, original sounds).

Read on 30 November 2026: Remotion's license FAQ and pricing, `renderMedia`,
Linux dependencies, `@remotion/gif`, `@remotion/media` and transitions docs;
Meta's Instagram Platform content publishing guide and IG User Media
reference (Graph API v27.0); TikTok for Developers' Content Posting API
reference and content sharing guidelines; the license pages of Pixabay, the
Free Music Archive, Kevin MacLeod (incompetech) and YouTube's Audio Library;
Railway's pricing; and a read-only look inside the running API container.
