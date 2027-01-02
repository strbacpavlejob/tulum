import {
  byFollowers,
  byStart,
  EventGroup,
  PostEvent,
  titleKey,
  VenueType,
} from './instagram-post-rules';

/*
 * The weekly overview's rules: Monday's post lists the week's events
 * grouped by venue, the most-followed venues first, a venue's events in
 * date order, on list slides that never split a venue; a closing slide
 * counts the events it had no room for. No I/O, so the specs cover all of
 * it. docs/instagram-content-lifecycle.md#weekly-overview.
 */

/** A venue on the overview, with the events it shows. */
export interface OverviewVenue {
  venueId: string;
  venueName: string;
  venueType: VenueType;
  group: EventGroup;
  /** Its events on the slide, in date order: at most MAX_EVENTS_PER_VENUE. */
  events: PostEvent[];
  /** Its events of the week it had no room for. */
  hidden: number;
}

/** What Monday's overview shows, and what it leaves to the app. */
export interface OverviewPlan {
  /** The list slides, each a few venues. */
  slides: OverviewVenue[][];
  /** The events on the slides, in date order. */
  shown: PostEvent[];
  /** The week's other events: the closing slide's "N more". */
  more: number;
}

/**
 * Whether Monday's post is the overview, unless INSTAGRAM_WEEKLY_OVERVIEW
 * is off: then it is the week's picks, an event a slide, as before.
 */
export function weeklyOverviewEnabled(value: string | undefined): boolean {
  return !['off', 'false', '0', 'no'].includes(
    value?.trim().toLowerCase() ?? '',
  );
}

/* A venue shows at most this many events, so that one busy venue doesn't
 * fill a slide; the rest count toward the closing slide's number. */
export const MAX_EVENTS_PER_VENUE = 3;

/*
 * How much of a list slide a venue takes, in event lines (46 pixels as
 * instagram-slides.ts draws them): its name and the gap after it take two,
 * an event one, its "+2 more" line 0.8. A slide has about 1,030 pixels
 * below its heading, so it holds 21.
 */
export const VENUE_ROOM = 2;
export const EVENT_ROOM = 1;
export const HIDDEN_ROOM = 0.8;
export const SLIDE_ROOM = 21;

/** The room a venue takes on a list slide. */
export function venueRoom(
  venue: Pick<OverviewVenue, 'events' | 'hidden'>,
): number {
  return (
    VENUE_ROOM +
    venue.events.length * EVENT_ROOM +
    (venue.hidden > 0 ? HIDDEN_ROOM : 0)
  );
}

/**
 * The week's events by venue: the most-followed venues first, then those
 * with more events, then the soonest. A venue's events are in date order,
 * a title once (the same act listed twice), at most MAX_EVENTS_PER_VENUE.
 */
export function overviewVenues(events: readonly PostEvent[]): OverviewVenue[] {
  const byVenue = new Map<string, PostEvent[]>();
  for (const event of [...events].sort(byStart)) {
    const venueEvents = byVenue.get(event.venueId) ?? [];
    if (!venueEvents.some((e) => titleKey(e.title) === titleKey(event.title))) {
      venueEvents.push(event);
    }
    byVenue.set(event.venueId, venueEvents);
  }
  return [...byVenue.values()]
    .sort(
      (a, b) =>
        byFollowers(a[0], b[0]) ||
        b.length - a.length ||
        byStart(a[0], b[0]) ||
        a[0].venueName.localeCompare(b[0].venueName),
    )
    .map((venueEvents) => {
      const [first] = venueEvents;
      return {
        venueId: first.venueId,
        venueName: first.venueName,
        venueType: first.venueType,
        group: first.group,
        events: venueEvents.slice(0, MAX_EVENTS_PER_VENUE),
        hidden: Math.max(0, venueEvents.length - MAX_EVENTS_PER_VENUE),
      };
    });
}

/**
 * Packs the ranked venues onto at most `maxSlides` list slides, in their
 * order: a venue goes whole onto the slide it fits on, or onto the next
 * one. `total` is how many events the week has (the candidates), so the
 * closing slide counts what the slides leave out, hidden events included.
 */
export function planOverview(
  events: readonly PostEvent[],
  maxSlides: number,
): OverviewPlan {
  const slides: OverviewVenue[][] = [];
  let slide: OverviewVenue[] = [];
  let used = 0;
  for (const venue of overviewVenues(events)) {
    const room = venueRoom(venue);
    if (used + room > SLIDE_ROOM && slide.length > 0) {
      slides.push(slide);
      if (slides.length === maxSlides) break;
      slide = [];
      used = 0;
    }
    slide.push(venue);
    used += room;
  }
  if (slide.length > 0 && slides.length < maxSlides) slides.push(slide);

  const shown = slides
    .flat()
    .flatMap((venue) => venue.events)
    .sort(byStart);
  const shownIds = new Set(shown.map((event) => event.id));
  return {
    slides,
    shown,
    more: new Set(
      events.map((event) => event.id).filter((id) => !shownIds.has(id)),
    ).size,
  };
}
