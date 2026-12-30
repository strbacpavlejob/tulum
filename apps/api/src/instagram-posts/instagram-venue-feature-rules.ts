import { InstagramLanguage } from './instagram-copy';
import {
  EventGroup,
  hashtagLine,
  VenueType,
  venueTagsEnabled,
} from './instagram-post-rules';

/*
 * The evergreen venue features: one venue a post, its profile picture with
 * Tulum's look and the capybara of its type, its name and address, and a
 * caption that sends people to its events on Tulum. A venue is featured
 * once, ever (the ledger's dedupe key), and the posts stay up for good.
 * docs/instagram-content-lifecycle.md#venue-features.
 */

/** A venue a feature can show. */
export interface FeatureVenue {
  id: string;
  name: string;
  address: string;
  venueType: VenueType;
  group: EventGroup;
  /** Its profile picture, in the bucket. */
  pictureUrl: string;
  instagramHandle: string | null;
  /** 0 when unknown: venues with more come first. */
  followers: number;
}

/**
 * The days a feature goes out, unless INSTAGRAM_VENUE_FEATURES_SCHEDULE says
 * otherwise: three a week, at 13:05 Belgrade plus the day's delay
 * (instagram-venue-features-cron.service.ts).
 */
export const DEFAULT_VENUE_FEATURES_SCHEDULE = 'tue,thu,sun';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/* A picture smaller than this on its short side looks blurred at its size
 * on the post. */
export const MIN_PICTURE_SIZE = 150;

export interface VenueFeatureSchedule {
  /** Weekdays, 0 (Sunday) to 6. */
  weekdays: Set<number>;
  invalid: string[];
}

/** Reads INSTAGRAM_VENUE_FEATURES_SCHEDULE: weekdays, or off. */
export function parseVenueFeatureSchedule(
  value: string | undefined,
): VenueFeatureSchedule {
  const raw = value?.trim().toLowerCase() || DEFAULT_VENUE_FEATURES_SCHEDULE;
  if (raw === 'off') return { weekdays: new Set(), invalid: [] };
  const weekdays = new Set<number>();
  const invalid: string[] = [];
  for (const day of raw.split(',').map((part) => part.trim())) {
    const index = WEEKDAYS.indexOf(day);
    if (index >= 0) weekdays.add(index);
    else if (day) invalid.push(day);
  }
  return { weekdays, invalid };
}

/** What makes a venue the same venue across rows: its handle, else its row. */
export function venueFeatureKey(
  venue: Pick<FeatureVenue, 'id' | 'instagramHandle'>,
): string {
  return venue.instagramHandle
    ? `venue:ig:${venue.instagramHandle.toLowerCase()}`
    : `venue:id:${venue.id}`;
}

/**
 * The venues not featured yet, in the order a run tries them: the most
 * followed first, then by name. Venues sharing a handle count once.
 */
export function featureCandidates(
  venues: readonly FeatureVenue[],
  featured: ReadonlySet<string>,
): FeatureVenue[] {
  const seen = new Set(featured);
  return [...venues]
    .sort(
      (a, b) =>
        b.followers - a.followers ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    )
    .filter((venue) => {
      const key = venueFeatureKey(venue);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Whether a feature's caption @-mentions its venue (INSTAGRAM_VENUE_FEATURE_MENTIONS). */
export function venueFeatureMentions(value: string | undefined): boolean {
  return venueTagsEnabled(value);
}

interface VenueFeatureCopy {
  /** Over the name on the picture. */
  kicker: string;
  /** Under the address on the picture. */
  callToAction: string;
  hook: (name: string) => string;
  body: string;
  question: string;
}

const VENUE_FEATURE_COPY: Record<InstagramLanguage, VenueFeatureCopy> = {
  en: {
    kicker: 'A place to know',
    callToAction: 'Its events and who’s going, on',
    hook: (name) => `📍 Meet ${name}`,
    body: 'Find every event here on Tulum, see who’s going, and match with people at the same party.',
    question: 'Been here? Tell us what to order 👇',
  },
  sr: {
    kicker: 'Mesto koje treba da znaš',
    callToAction: 'Njihovi događaji i ko ide, na',
    hook: (name) => `📍 Upoznaj ${name}`,
    body: 'Svaki događaj ovde nađi na Tulumu, vidi ko ide i upoznaj ljude sa iste žurke.',
    question: 'Bio/la si ovde? Napiši nam šta da probamo 👇',
  },
  ru: {
    kicker: 'Место, которое стоит знать',
    callToAction: 'Их события и кто идёт — на',
    hook: (name) => `📍 Знакомьтесь: ${name}`,
    body: 'Все события здесь — в Tulum: смотри, кто идёт, и знакомься с людьми на той же вечеринке.',
    question: 'Были здесь? Подскажите, что заказать 👇',
  },
};

/** The words on a feature's picture. */
export function venueFeatureWords(language: InstagramLanguage) {
  const copy = VENUE_FEATURE_COPY[language];
  return { kicker: copy.kicker, callToAction: copy.callToAction };
}

/* A feature's topic tags, by the venue's group. */
const FEATURE_HASHTAGS: Record<EventGroup, readonly string[]> = {
  bars: ['#belgradebars', '#beogradnocu', '#gdeizaci', '#belgradenightlife'],
  taverns: ['#kafana', '#beogradnocu', '#gdeizaci', '#livemusic'],
  clubs: ['#belgradenightlife', '#beogradnocu', '#gdeizaci'],
  food: ['#belgradefood', '#beogradrestorani', '#gdeizaci'],
  culture: ['#koncert', '#livemusic', '#gdeizaci', '#beogradnocu'],
};

/**
 * A feature's caption: the venue (with its @ only while mentions are on),
 * its kind and address, what Tulum shows about it, a question and five
 * hashtags. No dates: it stays up for good.
 */
export function buildVenueFeatureCaption(
  venue: FeatureVenue,
  groupName: string,
  date: string,
  language: InstagramLanguage,
  mention: boolean,
): string {
  const copy = VENUE_FEATURE_COPY[language];
  const name =
    mention && venue.instagramHandle
      ? `${venue.name} (@${venue.instagramHandle})`
      : venue.name;
  return [
    copy.hook(name),
    `${groupName} · ${venue.address}`,
    copy.body,
    copy.question,
    hashtagLine(FEATURE_HASHTAGS[venue.group], date, language),
  ].join('\n\n');
}
