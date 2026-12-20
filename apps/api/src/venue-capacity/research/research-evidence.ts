/*
 * A venue's evidence: the capacity statements the research script finds in
 * its sources (automatic), and what a researcher adds or rejects in the
 * evidence file (curated), such as an estimate from photos or an article
 * the script can't read.
 */
import { createHash } from 'crypto';
import { CapacityEvidence, EvidenceSource } from './capacity-assessment';
import { findCapacityMentions } from './capacity-mentions';
import { InstagramRecord, PlaceRecord, SitePage } from './research-sources';

export interface VenueSources {
  place: PlaceRecord | null;
  instagram: InstagramRecord | null;
  sitePages: SitePage[];
  events: { title: string; description: string }[];
}

/** One venue's entry in the evidence file a researcher writes. */
export interface CuratedVenue {
  /** The venue's name, to catch an entry under the wrong id. */
  name?: string;
  evidence?: Omit<CapacityEvidence, 'id' | 'origin'>[];
  /** Ids of automatic evidence that is wrong (another hall, a table). */
  reject?: string[];
  /** The classification's basis, in a sentence or two; shown to admins. */
  notes?: string;
  reviewReasons?: string[];
}

const SOURCES: EvidenceSource[] = [
  'official',
  'organizer',
  'listing',
  'google_maps',
  'review',
  'article',
  'visual',
];
const KINDS = ['capacity', 'seated', 'standing', 'attendance', 'estimate'];

const hash = (value: string) =>
  createHash('sha1').update(value).digest('hex').slice(0, 12);

/** The capacity statements in a venue's sources. */
export function automaticEvidence(sources: VenueSources): CapacityEvidence[] {
  const items = new Map<string, CapacityEvidence>();
  const add = (
    source: EvidenceSource,
    url: string | null,
    text: string | null,
    label: string,
  ) => {
    for (const mention of findCapacityMentions(text ?? '')) {
      const id = `a-${hash(`${source}|${url}|${mention.snippet}`)}`;
      items.set(id, {
        id,
        source,
        kind: mention.kind,
        strength: mention.strength,
        min: mention.min,
        max: mention.max,
        url,
        summary: `${label}: ${mention.snippet}`,
        origin: 'automatic',
      });
    }
  };

  for (const page of sources.sitePages) {
    add('official', page.url, page.text, 'Website');
  }
  const instagram = sources.instagram;
  if (instagram) {
    add('official', instagram.url, instagram.biography, 'Instagram bio');
    for (const post of instagram.posts) {
      add('official', post.url ?? instagram.url, post.text, 'Instagram post');
    }
  }
  const place = sources.place;
  if (place) {
    add(
      'google_maps',
      place.url,
      [place.description, place.details].filter(Boolean).join('\n'),
      'Google Maps',
    );
    for (const review of place.reviews) {
      add('review', review.url ?? place.url, review.text, 'Google review');
    }
  }
  for (const event of sources.events) {
    add(
      'listing',
      null,
      `${event.title}\n${event.description}`,
      `Event "${event.title}"`,
    );
  }
  return [...items.values()];
}

/**
 * A researcher's evidence for a venue, checked: an entry that isn't
 * evidence throws, naming the venue, so a typo can't become a capacity.
 */
export function curatedEvidence(
  venueId: string,
  entry: CuratedVenue,
): CapacityEvidence[] {
  return (entry.evidence ?? []).map((item, index) => {
    const where = `evidence file, venue ${venueId}, item ${index + 1}`;
    if (!SOURCES.includes(item.source)) {
      throw new Error(`${where}: unknown source "${item.source}"`);
    }
    if (!KINDS.includes(item.kind)) {
      throw new Error(`${where}: unknown kind "${item.kind}"`);
    }
    if (
      !Number.isInteger(item.min) ||
      !Number.isInteger(item.max) ||
      item.min <= 0 ||
      item.max < item.min
    ) {
      throw new Error(`${where}: min and max must be people, min <= max`);
    }
    if (!item.summary?.trim()) {
      throw new Error(`${where}: say what the evidence is in summary`);
    }
    const strength = item.strength === 'implied' ? 'implied' : 'stated';
    return {
      id: `c-${hash(`${item.source}|${item.url}|${item.summary}|${item.min}|${item.max}`)}`,
      source: item.source,
      kind: item.kind,
      strength,
      min: item.min,
      max: item.max,
      url: item.url ?? null,
      summary: item.summary.trim(),
      origin: 'curated',
    };
  });
}
