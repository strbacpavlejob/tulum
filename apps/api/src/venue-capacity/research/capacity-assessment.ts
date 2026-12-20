/*
 * Turns a venue's evidence into a capacity classification, by the rules in
 * docs/scrapers.md#venue-capacity:
 *
 * 1. An official capacity (the venue's own site, rental page, Instagram, or
 *    an organizer's page) stated with a capacity word: the largest one is
 *    the verified capacity, HIGH confidence.
 * 2. Otherwise capacity statements and researchers' estimates (from photos,
 *    articles, reviews): two or more independent sources that agree make
 *    MEDIUM, one makes LOW. The range is the lowest supported one.
 * 3. Otherwise lower bounds only ("proslave za 100 ljudi", a crowd of 800
 *    one night): at least that many, LOW.
 * 4. Otherwise UNKNOWN.
 *
 * Disagreeing sources, a place that may be another venue's, and LOW
 * classifications next to the filter's default minimum go to a person
 * (needs_review). Nothing here is fabricated: every number comes from a
 * source, and a researcher's estimate is evidence like any other.
 */
import {
  CapacityConfidence,
  capacityRank,
  categoryForCapacity,
  categoryForRange,
  DEFAULT_VENUE_CAPACITY_FILTER,
  UNKNOWN_CAPACITY,
  VenueCapacity,
} from '../venue-capacity';
import { MentionKind } from './capacity-mentions';

/**
 * official: the venue's own words (website, rental page, its Instagram).
 * organizer: an event organizer's or ticket seller's page.
 * listing: an event listing or directory (GoOut, EventZeka, the event's
 * description). google_maps: Google's description and details. review:
 * a visitor's review. article: press. visual: an estimate from photos.
 */
export type EvidenceSource =
  | 'official'
  | 'organizer'
  | 'listing'
  | 'google_maps'
  | 'review'
  | 'article'
  | 'visual';

export interface CapacityEvidence {
  /** Stable across runs, so a researcher can reject it by id. */
  id: string;
  source: EvidenceSource;
  /** estimate: a researcher's range, from photos or several hints. */
  kind: MentionKind | 'estimate';
  /** implied: a lower bound only ("za 100 ljudi"); see capacity-mentions. */
  strength: 'stated' | 'implied';
  min: number;
  max: number;
  url: string | null;
  summary: string;
  /** automatic: found by the script; curated: added by a researcher. */
  origin: 'automatic' | 'curated';
}

export interface CapacityAssessment {
  category: VenueCapacity;
  estimateMin: number | null;
  estimateMax: number | null;
  verified: number | null;
  confidence: CapacityConfidence;
  status: 'estimated' | 'needs_review';
  /** Why a person should look, when status is needs_review. */
  reviewReasons: string[];
  /** The classification's basis, for admins. */
  notes: string;
}

export interface AssessmentContext {
  /** The venue has events guests can find, so a gap matters. */
  hasUpcomingEvents: boolean;
  /** Reasons found before assessing: an ambiguous place, a duplicate. */
  reviewReasons?: string[];
  /** A researcher's summary, which replaces the generated notes. */
  notes?: string | null;
}

const PRIMARY: EvidenceSource[] = ['official', 'organizer'];

const sizeKinds = new Set(['capacity', 'standing', 'seated', 'estimate']);

function describe(item: CapacityEvidence): string {
  const people =
    item.min === item.max ? `${item.max}` : `${item.min}-${item.max}`;
  return `${item.source} ${item.kind} ${people}`;
}

const isPrimary = (item: CapacityEvidence) =>
  PRIMARY.includes(item.source) && item.kind !== 'estimate';

/**
 * Whether two statements disagree: ranges that don't meet and are two
 * categories or more apart. A venue's own figures for different halls
 * don't disagree (the largest counts), nor do seated and standing ones.
 */
function conflict(a: CapacityEvidence, b: CapacityEvidence): boolean {
  if (isPrimary(a) && isPrimary(b)) return false;
  if ((a.kind === 'seated') !== (b.kind === 'seated')) return false;
  if (a.max >= b.min && b.max >= a.min) return false;
  const rankA = capacityRank(categoryForCapacity(a.max)) ?? 0;
  const rankB = capacityRank(categoryForCapacity(b.max)) ?? 0;
  return Math.abs(rankA - rankB) >= 2;
}

/** One per source and site: two reviews on one listing are one source. */
function sourceKey(item: CapacityEvidence): string {
  try {
    return `${item.source}:${item.url ? new URL(item.url).hostname : ''}`;
  } catch {
    return `${item.source}:`;
  }
}

/** A venue's classification from its evidence; see the rules above. */
export function assessCapacity(
  evidence: CapacityEvidence[],
  context: AssessmentContext,
): CapacityAssessment {
  const reasons = [...(context.reviewReasons ?? [])];
  const sized = evidence.filter((item) => sizeKinds.has(item.kind));
  const stated = sized.filter((item) => item.strength === 'stated');
  const official = stated.filter(isPrimary);
  const implied = sized.filter((item) => item.strength === 'implied');
  const attendance = evidence.filter((item) => item.kind === 'attendance');
  const highest = (items: CapacityEvidence[]) =>
    items.length ? Math.max(...items.map((item) => item.min)) : null;
  // "za 100 ljudi" says the venue holds at least 100. A crowd on one night
  // says so too, but only when nothing better does: crowds get rounded up.
  const impliedFloor = highest(implied);
  const lowerBounds = [...implied, ...attendance];

  let category: VenueCapacity = UNKNOWN_CAPACITY;
  let estimateMin: number | null = null;
  let estimateMax: number | null = null;
  let verified: number | null = null;
  let confidence: CapacityConfidence = 'UNKNOWN';
  let basis: string;

  for (let i = 0; i < stated.length; i++) {
    for (let j = i + 1; j < stated.length; j++) {
      if (conflict(stated[i], stated[j])) {
        reasons.push(
          `sources disagree: ${describe(stated[i])} vs ${describe(stated[j])}`,
        );
      }
    }
  }

  if (official.length) {
    // The largest space the venue documents is what it holds.
    verified = Math.max(...official.map((item) => item.max));
    estimateMin = verified;
    estimateMax = verified;
    category = categoryForCapacity(verified);
    confidence = 'HIGH';
    basis = `Documented capacity ${verified} (${official
      .map(describe)
      .join('; ')}).`;
  } else if (stated.length) {
    // The lowest supported range; a stated lower bound can raise its floor.
    estimateMin = Math.min(...stated.map((item) => item.min));
    estimateMax = Math.max(...stated.map((item) => item.max));
    if (impliedFloor !== null && impliedFloor > estimateMin) {
      if (impliedFloor <= estimateMax) estimateMin = impliedFloor;
      else {
        reasons.push(
          `a lower bound (${impliedFloor}) is above the estimate (${estimateMin}-${estimateMax})`,
        );
      }
    }
    category = categoryForRange(estimateMin, estimateMax);
    const independent = new Set(stated.map(sourceKey)).size;
    confidence =
      independent >= 2 && !reasons.some((r) => r.startsWith('sources'))
        ? 'MEDIUM'
        : 'LOW';
    basis = `Estimated ${estimateMin}-${estimateMax} from ${stated
      .map(describe)
      .join('; ')}.`;
  } else if (lowerBounds.length) {
    const floor = highest(lowerBounds)!;
    estimateMin = floor;
    category = categoryForCapacity(floor);
    confidence = 'LOW';
    basis = `At least ${floor}: ${lowerBounds.map(describe).join('; ')}.`;
  } else {
    basis = 'No capacity evidence found.';
  }

  if (category === UNKNOWN_CAPACITY) {
    confidence = 'UNKNOWN';
    if (context.hasUpcomingEvents) {
      reasons.push('no capacity evidence for a venue with upcoming events');
    }
  }

  // A LOW guess on either side of the default minimum decides whether the
  // venue's events show; a person should confirm it.
  const minimumRank = capacityRank(
    DEFAULT_VENUE_CAPACITY_FILTER.minimumCapacity,
  );
  const rank = capacityRank(category);
  if (
    confidence === 'LOW' &&
    rank !== null &&
    minimumRank !== null &&
    Math.abs(rank - minimumRank) <= 1 &&
    context.hasUpcomingEvents
  ) {
    reasons.push(
      `LOW confidence next to the ${DEFAULT_VENUE_CAPACITY_FILTER.minimumCapacity} threshold`,
    );
  }

  return {
    category,
    estimateMin,
    estimateMax,
    verified,
    confidence,
    status: reasons.length ? 'needs_review' : 'estimated',
    reviewReasons: [...new Set(reasons)],
    notes: context.notes?.trim() || basis,
  };
}
