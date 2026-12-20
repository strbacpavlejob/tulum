/*
 * What the capacity research leaves behind: a CSV for people to read, and a
 * data fix to apply by hand in the SQL editor (AI writes nothing to
 * Supabase, see AGENTS.md). The SQL never touches a venue an admin
 * classified, nor one renamed since it was researched, and running it
 * twice changes nothing more.
 */
import { VENUE_CAPACITIES } from '../venue-capacity';
import { CapacityAssessment, CapacityEvidence } from './capacity-assessment';

export interface ResearchedPlace {
  title: string;
  placeId: string | null;
  url: string | null;
  distanceMeters: number | null;
  website: string | null;
}

/** One venue's research, as the research script keeps it between runs. */
export interface VenueResearch {
  venueId: string;
  name: string;
  venueType: string;
  address: string;
  upcomingEvents: number;
  place: ResearchedPlace | null;
  /** Pictures a person can look at to check the estimate. */
  photos: string[];
  evidence: CapacityEvidence[];
  assessment: CapacityAssessment;
  researchedAt: string;
  /**
   * success: classified with nothing to check. uncertain: classified but
   * left for review, or UNKNOWN. failed: the research couldn't run; the
   * venue is tried again with --retry-failed and is not in the SQL.
   */
  outcome: 'success' | 'uncertain' | 'failed';
  warnings: string[];
}

/** At most this many evidence items per venue go to the database. */
const MAX_STORED_EVIDENCE = 12;
const MAX_SUMMARY_CHARS = 300;

const CSV_COLUMNS = [
  'venue_id',
  'venue_name',
  'venue_type',
  'address',
  'upcoming_events',
  'capacity_category',
  'estimated_min',
  'estimated_max',
  'verified_capacity',
  'confidence',
  'status',
  'review_reasons',
  'supporting_evidence',
  'source_urls',
  'researched_at',
] as const;

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The links behind a venue's classification, its Google place first. */
export function sourceUrls(research: VenueResearch): string[] {
  return [
    ...new Set(
      [
        research.place?.url,
        ...research.evidence.map((item) => item.url),
      ].filter(
        (url): url is string =>
          typeof url === 'string' && /^https?:\/\//.test(url),
      ),
    ),
  ];
}

export function toCsv(results: VenueResearch[]): string {
  const rows = results.map((research) => {
    const a = research.assessment;
    return [
      research.venueId,
      research.name,
      research.venueType,
      research.address,
      research.upcomingEvents,
      a.category,
      a.estimateMin,
      a.estimateMax,
      a.verified,
      a.confidence,
      research.outcome === 'failed' ? 'failed' : a.status,
      a.reviewReasons.join('; '),
      [a.notes, ...research.evidence.map((item) => item.summary)].join(' | '),
      sourceUrls(research).join(' '),
      research.researchedAt,
    ]
      .map(csvCell)
      .join(',');
  });
  return [CSV_COLUMNS.join(','), ...rows].join('\n') + '\n';
}

function sqlText(value: string | null): string {
  return value === null ? 'NULL' : `'${value.replace(/'/g, "''")}'`;
}

function sqlInteger(value: number | null): string {
  return value === null ? 'NULL::integer' : `${Math.round(value)}::integer`;
}

/** The evidence as the venues.capacity_evidence column keeps it. */
export function storedEvidence(research: VenueResearch) {
  return research.evidence.slice(0, MAX_STORED_EVIDENCE).map((item) => ({
    source: item.source,
    kind: item.kind,
    strength: item.strength,
    min: item.min,
    max: item.max,
    url: item.url,
    summary: item.summary.slice(0, MAX_SUMMARY_CHARS),
    origin: item.origin,
  }));
}

function countLine(results: VenueResearch[]): string {
  const counts = VENUE_CAPACITIES.map(
    (category) =>
      `${category} ${results.filter((r) => r.assessment.category === category).length}`,
  );
  const review = results.filter(
    (r) => r.assessment.status === 'needs_review',
  ).length;
  return `${counts.join(', ')}; needs review ${review}`;
}

/** The data fix that saves these classifications; failed venues stay out. */
export function toDataFixSql(
  results: VenueResearch[],
  meta: { title: string; generatedAt: string },
): string {
  const saved = results.filter((research) => research.outcome !== 'failed');
  const rows = saved.map((research, index) => {
    const a = research.assessment;
    const values = [
      `${sqlText(research.venueId)}::uuid`,
      `${sqlText(research.name)}::text`,
      `${sqlText(a.category)}::text`,
      sqlInteger(a.estimateMin),
      sqlInteger(a.estimateMax),
      sqlInteger(a.verified),
      `${sqlText(a.confidence)}::text`,
      `${sqlText(a.status)}::text`,
      `${sqlText(JSON.stringify(storedEvidence(research)))}::jsonb`,
      `ARRAY[${sourceUrls(research).map(sqlText).join(', ')}]::text[]`,
      `${sqlText(a.notes.slice(0, 2000))}::text`,
      `${sqlText(research.researchedAt)}::timestamptz`,
    ];
    const comment = `  -- ${research.name.replace(/\s+/g, ' ')} (${research.venueType}): ${a.category}, ${a.confidence}, ${a.status}`;
    return `${comment}\n  (${values.join(', ')})${index < saved.length - 1 ? ',' : ''}`;
  });

  return `-- Data fix: ${meta.title}
-- Generated ${meta.generatedAt} by the venue capacity research script
-- (pnpm --dir apps/api venue-capacity:research; docs/scrapers.md#venue-capacity).
-- ${saved.length} venues: ${countLine(saved)}.
--
-- Needs migrations/20261220081430_venue_capacity_classification.sql. A venue
-- an admin classified (capacity_status 'manual') keeps its classification,
-- and a venue renamed since the research is left for the next run. Safe to
-- re-run.

BEGIN;

UPDATE public.venues AS v
SET capacity_category = r.category,
    capacity_estimate_min = r.estimate_min,
    capacity_estimate_max = r.estimate_max,
    capacity_verified = r.verified,
    capacity_confidence = r.confidence,
    capacity_status = r.status,
    capacity_evidence = r.evidence,
    capacity_sources = r.sources,
    capacity_notes = r.notes,
    capacity_analyzed_at = r.analyzed_at
FROM (VALUES
${rows.join('\n')}
) AS r (id, name, category, estimate_min, estimate_max, verified,
        confidence, status, evidence, sources, notes, analyzed_at)
WHERE v.id = r.id
  AND v.name = r.name
  AND v.capacity_status <> 'manual';
-- Expect UPDATE ${saved.length}, less any venue classified by hand or renamed.

COMMIT;

-- Check after applying:
-- SELECT capacity_category, capacity_confidence, capacity_status, count(*)
-- FROM public.venues WHERE capacity_analyzed_at IS NOT NULL GROUP BY 1, 2, 3;
`;
}
