/*
 * Venue capacity categories, and the discovery filter that leaves out the
 * events of venues below a minimum size (docs/business-logic.md). The
 * categories are compared by their place in VENUE_CAPACITY_ORDER, never by
 * name or by how the database would sort them.
 */

/** The capacity categories, smallest first: the order the filter compares. */
export const VENUE_CAPACITY_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;

export type VenueCapacityCategory = (typeof VENUE_CAPACITY_ORDER)[number];

/** Too little evidence for a category; every venue starts with it. */
export const UNKNOWN_CAPACITY = 'UNKNOWN';

export type VenueCapacity = VenueCapacityCategory | typeof UNKNOWN_CAPACITY;

export const VENUE_CAPACITIES: readonly VenueCapacity[] = [
  ...VENUE_CAPACITY_ORDER,
  UNKNOWN_CAPACITY,
];

/** The fewest people a venue of each category holds. */
const CATEGORY_MIN_PEOPLE: Record<VenueCapacityCategory, number> = {
  XS: 0,
  S: 50,
  M: 150,
  L: 300,
  XL: 600,
  XXL: 1000,
};

/**
 * How sure a classification is. HIGH: an official capacity, or strong
 * evidence that agrees. MEDIUM: several credible indirect sources. LOW:
 * little but meaningful evidence, visual estimates included. UNKNOWN: not
 * enough.
 */
export const CAPACITY_CONFIDENCES = [
  'HIGH',
  'MEDIUM',
  'LOW',
  'UNKNOWN',
] as const;

export type CapacityConfidence = (typeof CAPACITY_CONFIDENCES)[number];

/**
 * Where a venue's classification stands. unresearched: never looked at.
 * estimated: research classified it. needs_review: research left it for a
 * person (too little or conflicting evidence). manual: an admin set or
 * confirmed it, and research never changes it.
 */
export const CAPACITY_STATUSES = [
  'unresearched',
  'estimated',
  'needs_review',
  'manual',
] as const;

/**
 * The venues columns that hold a venue's classification. Only Tulum admins
 * and research set them: they decide whether guests discover the venue's
 * events, so a host's venue form can't.
 */
export const CAPACITY_CLASSIFICATION_COLUMNS = [
  'capacity_category',
  'capacity_estimate_min',
  'capacity_estimate_max',
  'capacity_verified',
  'capacity_confidence',
  'capacity_status',
  'capacity_evidence',
  'capacity_sources',
  'capacity_notes',
  'capacity_analyzed_at',
] as const;

export function isVenueCapacityCategory(
  value: unknown,
): value is VenueCapacityCategory {
  return (VENUE_CAPACITY_ORDER as readonly unknown[]).includes(value);
}

/**
 * A category's place in VENUE_CAPACITY_ORDER (XS is 0); null for UNKNOWN,
 * null and anything else, which have no place in it.
 */
export function capacityRank(value: unknown): number | null {
  return isVenueCapacityCategory(value)
    ? VENUE_CAPACITY_ORDER.indexOf(value)
    : null;
}

/** The category of a venue that holds this many people. */
export function categoryForCapacity(people: number): VenueCapacityCategory {
  let category: VenueCapacityCategory = 'XS';
  for (const candidate of VENUE_CAPACITY_ORDER) {
    if (people >= CATEGORY_MIN_PEOPLE[candidate]) category = candidate;
  }
  return category;
}

/**
 * The category an estimated range supports: its minimum's, the lowest one
 * the range reaches, since a range that crosses categories proves only its
 * lower end. A range without a minimum isn't an estimate.
 */
export function categoryForRange(
  min: number | null | undefined,
  max: number | null | undefined,
): VenueCapacity {
  if (typeof min === 'number' && Number.isFinite(min) && min > 0) {
    return categoryForCapacity(min);
  }
  // Only a ceiling: "up to 40" is XS whatever else, larger ceilings say
  // nothing about the floor.
  if (typeof max === 'number' && Number.isFinite(max) && max > 0) {
    return categoryForCapacity(max) === 'XS' ? 'XS' : UNKNOWN_CAPACITY;
  }
  return UNKNOWN_CAPACITY;
}

/** The capacity filter as the feature flag stores it (feature_flags). */
export interface VenueCapacityFilter {
  enabled: boolean;
  /** The smallest category whose venues' events discovery shows. */
  minimumCapacity: VenueCapacityCategory;
  /** Whether the events of venues without a category show too. */
  includeUnknownCapacity: boolean;
}

/**
 * Off until an admin turns it on. L (300 people and up) is the size the
 * large-event strategy starts with.
 */
export const DEFAULT_VENUE_CAPACITY_FILTER: VenueCapacityFilter = {
  enabled: false,
  minimumCapacity: 'L',
  includeUnknownCapacity: false,
};

/** The stored flag's value as a filter, or null when it isn't one. */
export function parseVenueCapacityFilter(
  value: unknown,
): VenueCapacityFilter | null {
  if (!value || typeof value !== 'object') return null;
  const { enabled, minimumCapacity, includeUnknownCapacity } = value as Record<
    string,
    unknown
  >;
  if (typeof enabled !== 'boolean') return null;
  if (!isVenueCapacityCategory(minimumCapacity)) return null;
  if (typeof includeUnknownCapacity !== 'boolean') return null;
  return { enabled, minimumCapacity, includeUnknownCapacity };
}

/**
 * The categories whose venues' events discovery shows, or null while the
 * filter is off and every venue's do. UNKNOWN covers venues not
 * researched yet: the column starts at it, and is never null.
 */
export function visibleCapacities(
  filter: VenueCapacityFilter,
): VenueCapacity[] | null {
  if (!filter.enabled) return null;
  const minimum = VENUE_CAPACITY_ORDER.indexOf(filter.minimumCapacity);
  const shown: VenueCapacity[] = VENUE_CAPACITY_ORDER.slice(minimum);
  if (filter.includeUnknownCapacity) shown.push(UNKNOWN_CAPACITY);
  return shown;
}

/**
 * Whether discovery shows the events of a venue of this category. Null,
 * and any value that isn't a category, count as UNKNOWN.
 */
export function isCapacityVisible(
  category: unknown,
  filter: VenueCapacityFilter,
): boolean {
  if (!filter.enabled) return true;
  const rank = capacityRank(category);
  if (rank === null) return filter.includeUnknownCapacity;
  return rank >= VENUE_CAPACITY_ORDER.indexOf(filter.minimumCapacity);
}
