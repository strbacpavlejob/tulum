# Business logic

The rules the product follows, and where each one is enforced. The API is the
authority; the apps repeat some checks only to show the right screen early.
Values below are as of November 2026: check the named file before relying on
one.

## People

- **Guests** use the app. They sign in with Google or with an email and a
  password (Clerk; a new account confirms its address with an emailed code,
  and "Forgot password?" resets it with one). Apple is hidden until Clerk
  production has Apple credentials
  (`apps/mobile/src/lib/sign-in-options.ts`). Signed out, the app opens on a
  welcome carousel of three slides (find events, swipe on the people at the
  event, match and meet; `apps/mobile/src/components/welcome/`) that move on
  by themselves until the guest swipes or taps. Under them, "Get started"
  and "I already have an account" each offer Google and email; the email
  form opens on the step they chose. They then finish a short
  onboarding: first name, birthday, gender, who
  they want to meet, and at least one photo
  (`apps/mobile/src/components/onboarding/onboarding-steps.ts`). Onboarding counts
  as complete once gender and "interested in" are set
  (`GuestsService`, `isOnboardingComplete`).
- **Looking around without an account.** The welcome screen's third, smaller
  choice, "Try Tulum without an account" (`apps/mobile/src/lib/guest-mode.ts`),
  opens the map from the public feed: its events, search, tag chips,
  filters, a venue sticker's focus and the locate button, with the same tab
  bar as when signed in. Whatever needs an account opens a sign-in prompt
  instead (`components/sign-in-prompt/`, a capybara for each): an event's
  card, a heart, the filters' "Only favorites", and the Tickets, Matches,
  Inbox and Profile tabs, whose screens stay unmounted (an address of one,
  such as `/tickets`, goes to the map with its prompt). The prompt offers
  "Create an account" and "I already have an account", which open the
  welcome screen's Google and email step, and "Not now". An event tapped
  before signing in opens once they are in (`lib/pending-event.ts`, for an
  hour; a QR join comes first). The web app keeps the choice, so a reload
  stays on the map; signing in drops it, so signing out opens the welcome
  screen. It keeps the language picked with the flag too, until sign-in
  (`lib/signed-out-language.ts`), which also carries it through Google's
  sign-in to onboarding. An event page opened from a link shows the event,
  and a tap on it opens the same prompt (`components/auth-guard.tsx`).
- **Age.** Tulum is 18+. The API refuses a younger birthday
  (`guests/dto/onboarding.dto.ts`) and the app's picker stops 18 years back.
- **Photos.** Up to 3, stored as 800×600 WebP (`guests.service.ts`); see
  [images-and-storage.md](images-and-storage.md).
- **Hosts** run venues and publish events from the dashboard (apps/host).
  A host owns their venues; event routes check that ownership
  (`EventsCrudService.assertVenueOwnership`).
- **Tulum admins** (`AdminGuard`) review reports and run maintenance routes.

## Events and joining

- An event belongs to a venue and has a status: `draft`, `active` or
  `cancelled`. Only active events appear in the guest feed.
- **Feed** (`GET /events/active`, public): active events in the requested date
  range, with map pins per venue. What is the same for every caller is cached
  in Redis for 45 seconds; favorites, "seen" and attending are read per request
  (`EventsFeedService`). Opening event details as a signed-in guest records a
  "seen" engagement. The venue capacity filter (below) decides which venues'
  events it lists; `venue_id` asks for one venue's events whatever the filter.
- **Joining** an event creates a ticket (free). When the venue takes
  reservations (`venues.requires_reservation`) and has contacts, the guest is
  going first: once the ticket is saved, a sheet offers the venue's contacts
  (an Instagram DM through `ig.me/m/<handle>`, a call, WhatsApp, Viber, SMS),
  and Done closes it, also for guests who already reserved. So a guest who
  leaves for Instagram and never comes back is still going. While going,
  event details keeps the contacts above Cancel attendance. The contacts are
  the channels the venue names for reservations. A new imported venue starts
  by type (clubs, restaurants and taverns take reservations); existing ones
  were set one by one from their Instagram profiles and events (see
  [scrapers.md](scrapers.md)). A host switches it per venue on the dashboard.
- **Capacity** is how many guests a venue holds. It is switched off by the
  API's Disable Capacity flag, which stays on until `CAPACITY_DISABLED=false`
  is set on the API (planned for 1,000 users); the API reads it per request,
  and the app reads it from `GET /config` when it launches
  (`common/capacity.ts`). While it is on, anyone can join a full event, and
  the app leaves capacity out: the cards on the map and in Tickets don't say
  "Be the first" or "N going", the filters have no capacity slider, event
  details shows only the heads of the guests going (none while no one is),
  and the guest list keeps its numbers by gender, average age and guests
  but not its capacity card. With the flag off, all of that shows, and
  `POST /tickets/attend` refuses a guest without a ticket once the guests
  going reach the venue's capacity: a 403 with the reason `event_full`. A
  venue without a capacity never fills. The guests are counted without a
  lock, so two guests taking the last spot at once can both get in.
- **Venue size and discovery.** Every venue has a size category
  (`venues.capacity_category`): XS under 50 people, S 50–149, M 150–299,
  L 300–599, XL 600–999, XXL 1,000 and more, or UNKNOWN, where every venue
  starts. The API compares categories in that order
  (`venue-capacity/venue-capacity.ts`), never alphabetically. The venue
  capacity filter, a feature flag (`feature_flags.venue_capacity_filter`)
  that Tulum admins set on the dashboard's Capacity page (`/capacity`), can
  leave the smaller venues' events out of discovery: at L, the feed and its
  map pins and counts list only L, XL and XXL venues' events, and UNKNOWN
  venues' only with "include unknown" on. Everything guests discover goes
  through the feed (the app's list, map, search, tag chips and nearby
  prompt, the guest site's map), so the filter is applied once, in the
  feed's venue query. It is off until an admin turns it on; the API reads it
  per request (cached for 30 seconds, cleared when saved), so a change needs
  no app build. It never takes an event from someone who reaches it another
  way: event details (a link, a QR poster), a venue sticker's QR code
  (`venue_id`), tickets, check-in, matches, chats and the dashboard ignore
  it, and no event is changed. Research and admins classify venues, never
  hosts (the venue routes drop those fields); see
  [scrapers.md](scrapers.md#venue-capacity). An admin's classification is
  marked manual, and research never changes it. `venues.capacity` (spots
  left) is another number. The Instagram posts, stories and reels don't
  follow the filter.
- **QR posters** link to `https://mobile.tulum-app.com/e/{eventId}?src=pNN`.
  The page joins the event after sign-in, and the poster code is kept as the
  guest's first source (attribution, recorded once).
- **Stickers** are made on the dashboard's Stickers page (`/stickers`, Tulum
  admins): one code per venue (`v-{name}`, with "tulum × {venue}" and the
  capybara for its type) or per spot (`etf`), a hook in Serbian, English or
  Russian (for anywhere, hand-outs, a venue's bathroom mirror or its entrance
  door), printed 90 × 110 mm by default (or 60 × 68 or 120 × 136 mm) on A4
  sheets of 4 (12 small, 2 big) or as a print shop PDF with 3 mm bleed. The
  same page makes a notice-board poster for faculties: its own code (such as
  `etf-tabla`, so its sign-ups count apart from the stickers'), a line of its
  own (for a faculty's board, the door sticker's, or a cheeky one for exam
  season), the app's three steps with its welcome screens' capybaras and the QR
  code, on A4 or A3 for a copy shop. It keeps 7 mm from the paper's edges, so
  any printer prints it whole, and can have tear-off tabs that carry the QR
  code.
  QR codes always open the production web app. A venue's opens
  `https://mobile.tulum-app.com/v/{venueId}?src=s-{code}` (`app/v/[id]`): when
  one of the venue's events is on (from 5 minutes before its start, as
  Matches opens), the guest goes on to that event's page and joins it, at once
  when signed in and after sign-in otherwise; when none is on, the map shows
  only the venue's events for the next 30 days, after sign-in if need be
  (`lib/pending-venue.ts`), with a chip that clears it. A spot's opens
  `https://mobile.tulum-app.com/?src=s-{code}`, where the guest signs up. The app keeps the tag from the moment it loads, through
  sign-in, for 30 days (`lib/signup-source.ts`; the first tag kept wins), and
  onboarding sends it as `first_source`. The API keeps it as the guest's first
  source. A QR poster's code becomes the first source on the guest's first
  join only when onboarding recorded none, so the sticker that brought someone
  stays credited. Count sign-ups per code with `select first_source, count(*)
  from guests where first_source like 's-%' group by 1 order by 2 desc;`.
- **Venue outreach** starts on the dashboard's Outreach page (`/outreach`,
  Tulum admins). Pick a venue and it writes a first Instagram message, a
  follow-up and an email in Serbian, English or Russian: what Tulum is, what
  the venue's guests do on it (find its events, see who's coming, match with
  the people there while an event is on), that it's free for venues and
  guests, and the venue's free door and mirror stickers, with a link to see
  them and the ask to bring them. It fills in the venue's name and how many
  events it has on Tulum in the next 30 days, with the number's noun form in
  Serbian and Russian (every venue's, also those the capacity filter hides); a
  venue without any gets an invitation to list theirs instead. The link opens
  the venue's public sticker page, `https://tulum-app.com/venue-stickers/{venueId}`
  (`?lang=en|ru` for those messages; a switch at the top changes the page's
  and the stickers' language and keeps it in the address): its door and mirror stickers in the
  standard size (90 × 110 mm), in any of the three languages, close up or at their real size
  on photos of a bar's glass entrance door and its bathroom mirror
  (`public/images/venue-stickers/`; the mirror's in perspective), where a
  magnifier shows the sticker closer. The page's QR codes open the venue's link with
  `src=sticker-preview` instead of `s-{code}`, so a venue trying them isn't
  counted as a sticker's sign-up. Anyone with the link sees the venue's name
  and type (`GET /venues/:id/public`, which returns only those); search
  engines are told not to index it. It links to the venue's Instagram profile
  and messages (`ig.me/m/{username}`, from the venue's contact). Instagram
  takes no message text in a link, so the message is copied and pasted.
- **At the event without the link** (QR-8): on the feed, the app compares the
  guest's position with the events that are on (from 5 minutes before the
  start) and offers "You're at {event}. Join?", which opens the QR join page
  with `src=nearby`. It reads the position only once location is allowed;
  until then it offers to look ("Find my event") when people are going to an
  event that is on. It uses the default 300 m radius with the accuracy
  allowance, the position stays on the phone, and "Not now" keeps an offer
  away for 12 hours (`components/nearby-event/`).
- **Arrival check** (web only): when the web app opens on its plain address
  (`mobile.tulum-app.com/`, no `?src=`), before the welcome and before the
  app, it looks whether the guest is at a venue whose event is on, signed in
  or not. `GET /events/on-now` (public, cached 30 s) lists the venues with an
  event on now, with their picture and position, and the check-in radius; the
  venue capacity filter applies, as on the map. The app compares the position
  with them on the phone, with the check-in's radius and accuracy allowance;
  the position never goes to the API here. Nothing on: the usual start, and
  the location isn't asked for. Location already allowed: the loading logo
  while it reads it (giving up after 10 s), then "Are you at {venue}?" for
  one venue or "Where are you right now?" with a button per venue (its picture
  in a circle, its name and its event). Not yet allowed: a screen with
  "Enable location" and "Continue without location", with the browser's own
  prompt over it; a browser that asks only after a tap refuses the first
  request at once, and the screen waits for the button. Blocked in the
  browser, "Continue without location" or a refused prompt: the usual start,
  and the check doesn't ask again for 7 days. "I'm somewhere else" keeps
  those events from it and from the feed's offer for 12 hours. Picking a
  venue saves its event as a pending join (`src=arrival`): signed out, the
  guest goes straight to the ways to create an account; then onboarding if
  new, and the QR join page joins the event and opens Matches, whose
  check-in checks the position again. Links to an event, a venue or a QR
  code, and a join, venue or event saved from one, go first: the check
  doesn't run (`lib/arrival-entry.ts`, `components/arrival/`). The native
  app doesn't run it.
- **Event details** loads the numbers and the first page of the guest list
  when it opens, then the numbers alone (`GET /tickets/attendees?limit=0`)
  every 30 seconds while it is shown and the app is in the foreground
  (BUG-042). Pages of the guest list already loaded stay as they are.

## Check-in

Matches and chat are for guests who are at the event. A check-in
(`POST /events/sessions`, `EventsController` with `events/check-in-rules.ts`)
needs all of:

1. a ticket for the event;
2. the event on now: from 5 minutes before its start (`PRE_EVENT_GRACE_MS`)
   until its end;
3. a position within the check-in radius of the venue: 300 m by default, set
   with `CHECKIN_RADIUS_METERS` on the API (50–5000). The phone's reported
   accuracy is allowed for, up to the radius itself.

A refusal is a 403 with a reason (`no_ticket`, `not_live`,
`no_venue_location`, `too_far`). The position is compared and never stored.
There is one open session per guest and event; a parallel check-in returns the
session that won.

## The Matches deck

- Shows the other guests checked in at the same event, filtered by the
  caller's gender choice and age range (`SwipeDeckService`, Postgres function
  `get_swipe_deck`). It is paged: 25 profiles per page by default, with a cursor.
- **Order, and guests who arrive later.** Guests who were already there when
  you checked in (up to a minute before) come first, shuffled per viewer
  within the 10-minute wave in which they checked in, so early arrivals
  aren't on top of every deck. Everyone who checks in after you follows in
  the order they arrive, and so does a guest shown only to guests they liked,
  from when they like you. A guest who arrives later therefore always comes
  after the part of the deck you have loaded, and the app picks them up by
  asking for what follows it: every 30 seconds while the Matches tab is shown and the app is in
  front, and at once when you come back to either (`matches.tsx`). The order
  is migration `20261226102916_swipe_deck_late_arrivals_last.sql`; in the
  older one, a guest checking in during the same wave as the last guest you
  had loaded could stay off your deck.
- **Visibility** (`guest-safety/guest-visibility.ts`): `everyone` (every guest
  going), `liked` (only guests you liked at that event) or `hidden` (nobody;
  Matches is paused for you). A block hides two guests from each other
  whatever their settings.
- **Like limit** (`common/like-limit.ts`): 20% of the eligible guests, at
  least 3, never more than the eligible count, and never below the likes
  already used. The swipe is recorded atomically with the limit by the
  Postgres function `submit_guest_swipe_with_limit` (`MatchesService`). Self
  swipes and swipes by guests who aren't checked in at the event are refused.
  The limit is off until `LIKE_LIMIT_ENABLED=true` is set on the API: every
  like is then allowed, `like_limit` is null in the deck and swipe answers,
  and the app hides the likes-left count. Likes stay final either way. Turning
  it off needs migration `20261225120000_optional_like_limit.sql`; before
  that is applied the function still limits likes.
- **A match** is a like returned by the same guest at the same event. Match
  rows are canonicalized and a duplicate created at the same moment is
  recovered from. Read the `tulum-matching-reliability` skill before changing
  any of this.
- **In the app** (`components/matches/`) the deck is a stack of cards: up to
  three photos with a bar for each (a tap on either half changes photo), first
  name, age, up to four interests and the bio. A swipe right or the heart
  likes; a swipe left or ✕ passes, sent with `liked: false` and not waited
  on. A guest liked never comes back. A guest passed stays off the deck for
  the round; when the cards run out, "See them again" starts the next round
  with them, and guests who check in later join at the end. The likes left
  show on the heart button; with none left a swipe right springs back. Above
  the deck: the venue, how many guests are here (before the filters), and
  the filters (gender, age) in the corner.

## Chat

- A match opens a chat that lasts **6 hours** from the match
  (`apps/mobile/src/components/inbox/inbox-model.ts`). The inbox shows the time left
  as a ring.
- Opening a chat checks the guest's position against the venue as Matches does
  (`LocationGateScreen`, 300 m).
- Messages go over the socket (`ChatsGateway`), which checks chat membership
  for every event, and the inbox gets pushed updates.

## After the event

- Admins archive the matches of events that have ended
  (`DELETE /cleanup/expired-matches`, `GET` previews it; not scheduled).
  Archived matches (`archived_at`) leave the inboxes but stay in the database,
  for the native apps and for reports (`CleanupService`).
- Past events **without matches** are deleted after every scrape run and by
  the admin route `DELETE /events/cleanup` (`CleanupService.deleteOldEvents`),
  with their tickets, swipes and sessions (the foreign keys cascade) and their
  pictures in R2, unless another event or a venue uses the same one. A past
  event with a match, archived or not, is kept, so its matches, chats and
  messages stay too (decided 18 November 2026).

## Safety and privacy

- Guests report or block each other from a profile or a chat; reporting also
  blocks. Admins review reports in the dashboard (`/reports`); see the
  [moderation runbook](moderation-runbook.md).
- **Consent log.** The launch email opt-in is stored with the wording,
  language and platform it was given in (`retention/consents`).
- **Account deletion** is in the app (profile settings) and on the site
  (`/delete-account`). It is refused while the account owns venues
  (`AccountOwnsVenuesError`). Deleting the Clerk user ends the session; the
  delete-user webhook removes the user's data.

## Not built yet

- **Premium** (paid features). The pricing section is off the landing page
  until it exists (`components/sections/pricing-guest.tsx` is kept for it).
- **Native app availability** (launch batch B8, January).
