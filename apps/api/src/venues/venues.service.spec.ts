/**
 * A host's venue form can't set the venue's capacity classification: it
 * decides whether guests discover the venue's events, so only admins set
 * it (PATCH /venue-capacity/venues/:id).
 */
import { beforeEach, describe, expect, it } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { InstagramVenueScraperService } from '../instagram/instagram-venue-scraper.service';
import { R2Service } from '../r2/r2.service';
import { SupabaseService } from '../supabase/supabase.service';
import { CAPACITY_CLASSIFICATION_COLUMNS } from '../venue-capacity/venue-capacity';
import { VenuesService } from './venues.service';

type Row = Record<string, unknown>;

const HOST = 'user_host';
const VENUE_ID = '7d514c9d-2759-46b5-a8d6-9f9179dd821c';

let written: { kind: 'insert' | 'update'; values: Row }[] = [];
let selected: string[] = [];
/** What a lookup by id finds; null when no venue has the id. */
let found: Row | null = null;

function from() {
  const query = {
    select: (columns?: string) => {
      if (columns) selected.push(columns);
      return query;
    },
    eq: () => query,
    insert: (values: Row) => {
      written.push({ kind: 'insert', values });
      return query;
    },
    update: (values: Row) => {
      written.push({ kind: 'update', values });
      return query;
    },
    single: () =>
      Promise.resolve({
        data: { id: VENUE_ID, host_id: HOST, picture_url: null },
        error: null,
      }),
    maybeSingle: () => Promise.resolve({ data: found, error: null }),
  };
  return query;
}

const service = new VenuesService(
  { getClient: () => ({ from }) } as unknown as SupabaseService,
  { extractKeyFromUrl: () => null } as unknown as R2Service,
  {} as InstagramVenueScraperService,
);

const classification = {
  capacity_category: 'XXL',
  capacity_estimate_min: 1000,
  capacity_estimate_max: 2000,
  capacity_verified: 1500,
  capacity_confidence: 'HIGH',
  capacity_status: 'manual',
  capacity_evidence: [{ type: 'host' }],
  capacity_sources: ['https://example.com'],
  capacity_notes: 'Trust me',
  capacity_analyzed_at: '2026-12-20T10:00:00.000Z',
};

describe("VenuesService: a host's venue fields", () => {
  beforeEach(() => {
    written = [];
  });

  it('lists every classification column', () => {
    expect(Object.keys(classification).sort()).toEqual(
      [...CAPACITY_CLASSIFICATION_COLUMNS].sort(),
    );
  });

  it('drop the classification when a venue is created', async () => {
    await service.createVenue(HOST, {
      name: 'Bar Mali',
      venue_type: 'bar',
      capacity: 40,
      ...classification,
    });

    const [{ values }] = written;
    expect(values).toMatchObject({ name: 'Bar Mali', capacity: 40 });
    for (const column of CAPACITY_CLASSIFICATION_COLUMNS) {
      expect(values).not.toHaveProperty(column);
    }
  });

  it('drop the classification from an update, and keep the rest', async () => {
    await service.updateVenue(VENUE_ID, HOST, {
      name: 'Bar Mali 2',
      capacity: 60,
      ...classification,
    });

    const [{ kind, values }] = written;
    expect(kind).toBe('update');
    expect(values).toEqual({ name: 'Bar Mali 2', capacity: 60 });
  });
});

describe('VenuesService: what anyone may see of a venue', () => {
  beforeEach(() => {
    selected = [];
    found = null;
  });

  it('reads only its id, name and type', async () => {
    found = { id: VENUE_ID, name: 'Ben Akiba', venue_type: 'bar' };
    await expect(service.getPublicVenue(VENUE_ID)).resolves.toEqual(found);
    expect(selected).toEqual(['id, name, venue_type']);
  });

  it('answers 404 for an unknown venue', async () => {
    await expect(service.getPublicVenue(VENUE_ID)).rejects.toThrow(
      NotFoundException,
    );
  });
});
