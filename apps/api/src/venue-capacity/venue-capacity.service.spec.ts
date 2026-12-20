import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { SupabaseService } from '../supabase/supabase.service';
import { VenueCapacityFilter } from './venue-capacity';
import { VenueCapacityFilterService } from './venue-capacity-filter.service';
import { VenueCapacityService } from './venue-capacity.service';

type Row = Record<string, unknown>;

const NOW = '2026-12-20T10:00:00.000Z';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const venue = (
  n: number,
  name: string,
  category: string,
  status = 'estimated',
): Row => ({
  id: id(n),
  name,
  venue_type: 'club',
  address: `${name} 1`,
  scraper: 'goout',
  capacity_category: category,
  capacity_estimate_min: null,
  capacity_estimate_max: null,
  capacity_verified: null,
  capacity_confidence: category === 'UNKNOWN' ? 'UNKNOWN' : 'MEDIUM',
  capacity_status: status,
  capacity_evidence: [{ type: 'website', summary: 'research' }],
  capacity_sources: ['https://example.com'],
  capacity_notes: null,
  capacity_analyzed_at: null,
  venue_contacts: { instagram_handle: name.toLowerCase().replace(/ /g, '') },
});

const event = (
  n: number,
  venueId: string,
  end = '2026-12-21T23:00:00',
  status = 'active',
): Row => ({
  id: `event-${n}`,
  venue_id: venueId,
  status,
  end_date_time: end,
});

let tables: Record<string, Row[]> = {};
let missingColumns = false;
let updates: { changes: Row; id: unknown }[] = [];

const clockTimeMs = (value: unknown) =>
  Date.parse(`${String(value).replace(/(?:Z|[+-]\d{2}:?\d{2})$/i, '')}Z`);

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let changes: Row | null = null;
  let rangeFrom = 0;
  let rangeTo = Infinity;
  const rows = () =>
    (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
  const error = () => (missingColumns ? { code: '42703' } : null);
  const query = {
    select: () => query,
    order: () => query,
    range: (start: number, end: number) => {
      rangeFrom = start;
      rangeTo = end;
      return query;
    },
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    },
    gte: (column: string, value: string) => {
      filters.push((row) => clockTimeMs(row[column]) >= clockTimeMs(value));
      return query;
    },
    lte: (column: string, value: string) => {
      filters.push((row) => clockTimeMs(row[column]) <= clockTimeMs(value));
      return query;
    },
    update: (values: Row) => {
      changes = values;
      return query;
    },
    maybeSingle: () =>
      Promise.resolve({
        data: error() ? null : (rows()[0] ?? null),
        error: error(),
      }),
    single: () => {
      const [row] = rows();
      if (changes && row) {
        updates.push({ changes, id: row.id });
        Object.assign(row, changes);
      }
      return Promise.resolve({ data: row ?? null, error: error() });
    },
    then: (
      resolve: (value: unknown) => unknown,
      reject: (reason: unknown) => unknown,
    ) =>
      Promise.resolve({
        data: error() ? null : rows().slice(rangeFrom, rangeTo + 1),
        error: error(),
      }).then(resolve, reject),
  };
  return query;
}

let filter: VenueCapacityFilter = {
  enabled: false,
  minimumCapacity: 'L',
  includeUnknownCapacity: false,
};

const service = new VenueCapacityService(
  { getClient: () => ({ from }) } as unknown as SupabaseService,
  {
    getFilter: () => Promise.resolve(filter),
  } as unknown as VenueCapacityFilterService,
);

describe('VenueCapacityService', () => {
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date(NOW) });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    missingColumns = false;
    updates = [];
    tables = {
      venues: [
        venue(1, 'Kafana Mala', 'XS'),
        venue(2, 'Klub Plus', 'M'),
        venue(3, 'Ben Akiba', 'L', 'manual'),
        venue(4, 'Sava Centar', 'XXL'),
        venue(5, 'Neistraženo', 'UNKNOWN', 'unresearched'),
        venue(6, 'Bez Događaja', 'XL'),
      ],
      events: [
        event(1, id(1)),
        event(2, id(2)),
        event(3, id(3)),
        event(4, id(3)),
        event(5, id(4)),
        event(6, id(5)),
        // Over, and a draft: neither counts.
        event(7, id(6), '2026-12-01T23:00:00'),
        event(8, id(6), '2026-12-21T23:00:00', 'draft'),
      ],
    };
  });

  describe('summary', () => {
    it('counts what each minimum would show, with and without unknown venues', async () => {
      const summary = await service.summary();

      expect(summary.totals).toEqual({
        venues: 6,
        venuesWithUpcomingEvents: 5,
        upcomingEvents: 6,
      });
      expect(
        summary.thresholds.map((t) => [
          t.minimumCapacity,
          t.withoutUnknown,
          t.withUnknown,
        ]),
      ).toEqual([
        ['XS', { venues: 4, events: 5 }, { venues: 5, events: 6 }],
        ['S', { venues: 3, events: 4 }, { venues: 4, events: 5 }],
        ['M', { venues: 3, events: 4 }, { venues: 4, events: 5 }],
        ['L', { venues: 2, events: 3 }, { venues: 3, events: 4 }],
        ['XL', { venues: 1, events: 1 }, { venues: 2, events: 2 }],
        ['XXL', { venues: 1, events: 1 }, { venues: 2, events: 2 }],
      ]);
    });

    it('shows how much the current filter leaves', async () => {
      expect((await service.summary()).shownNow).toEqual({
        venues: 5,
        events: 6,
      });

      filter = {
        enabled: true,
        minimumCapacity: 'L',
        includeUnknownCapacity: false,
      };
      expect((await service.summary()).shownNow).toEqual({
        venues: 2,
        events: 3,
      });
      filter = {
        enabled: false,
        minimumCapacity: 'L',
        includeUnknownCapacity: false,
      };
    });

    it('counts categories, statuses and confidences, empty ones as 0', async () => {
      const summary = await service.summary();

      expect(summary.categories).toEqual({
        XS: 1,
        S: 0,
        M: 1,
        L: 1,
        XL: 1,
        XXL: 1,
        UNKNOWN: 1,
      });
      expect(summary.categoriesWithUpcomingEvents.XL).toBe(0);
      expect(summary.statuses).toEqual({
        unresearched: 1,
        estimated: 4,
        needs_review: 0,
        manual: 1,
      });
      expect(summary.confidences.UNKNOWN).toBe(1);
    });

    it('says the migration is missing rather than failing', async () => {
      missingColumns = true;

      await expect(service.summary()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });

  it("lists every venue's events of the coming days, hidden venues' too", async () => {
    filter = {
      enabled: true,
      minimumCapacity: 'XXL',
      includeUnknownCapacity: false,
    };
    for (const row of tables.events)
      row.start_date_time = '2026-12-21T20:00:00';
    // Starts in about six weeks: past a 30-day window.
    tables.events.push({
      ...event(9, id(1), '2027-02-01T23:00:00'),
      start_date_time: '2027-02-01T20:00:00',
    });

    const events = await service.upcomingEvents(30);

    expect(events.map((e) => e.id).sort()).toEqual([
      'event-1',
      'event-2',
      'event-3',
      'event-4',
      'event-5',
      'event-6',
    ]);
    filter = { ...filter, enabled: false };
  });

  it('lists venues with the most upcoming events first, with their handle', async () => {
    const venues = await service.listVenues();

    expect(venues.map((v) => [v.name, v.upcoming_events])).toEqual([
      ['Ben Akiba', 2],
      ['Kafana Mala', 1],
      ['Klub Plus', 1],
      ['Neistraženo', 1],
      ['Sava Centar', 1],
      ['Bez Događaja', 0],
    ]);
    expect(venues[0].instagram_handle).toBe('benakiba');
    expect(venues[0]).not.toHaveProperty('venue_contacts');
  });

  describe('overrideVenue', () => {
    it('saves the classification as manual, keeping the research evidence', async () => {
      await service.overrideVenue(
        id(2),
        {
          capacity_category: 'L',
          capacity_confidence: 'HIGH',
          capacity_verified: 450,
          capacity_notes: 'Owner confirmed 450 standing.',
        },
        'user_admin',
      );

      const [{ changes }] = updates;
      expect(changes).toMatchObject({
        capacity_category: 'L',
        capacity_confidence: 'HIGH',
        capacity_status: 'manual',
        capacity_verified: 450,
        capacity_notes: 'Owner confirmed 450 standing.',
        capacity_analyzed_at: NOW,
      });
      expect(changes.capacity_evidence).toEqual([
        { type: 'website', summary: 'research' },
        {
          type: 'manual_override',
          category: 'L',
          user_id: 'user_admin',
          at: NOW,
          summary: 'Owner confirmed 450 standing.',
        },
      ]);
    });

    it('leaves out what the admin left out, and clears what they cleared', async () => {
      await service.overrideVenue(
        id(2),
        {
          capacity_category: 'M',
          capacity_confidence: 'LOW',
          capacity_estimate_min: null,
        },
        'user_admin',
      );

      const [{ changes }] = updates;
      expect(changes.capacity_estimate_min).toBeNull();
      expect(changes).not.toHaveProperty('capacity_sources');
      expect(changes).not.toHaveProperty('capacity_estimate_max');
    });

    it('hands a venue back to research when asked', async () => {
      await service.overrideVenue(
        id(3),
        {
          capacity_category: 'L',
          capacity_confidence: 'MEDIUM',
          capacity_status: 'needs_review',
        },
        'user_admin',
      );

      expect(updates[0].changes.capacity_status).toBe('needs_review');
    });

    it('refuses a maximum below the minimum', async () => {
      await expect(
        service.overrideVenue(
          id(2),
          {
            capacity_category: 'M',
            capacity_confidence: 'LOW',
            capacity_estimate_min: 300,
            capacity_estimate_max: 200,
          },
          'user_admin',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(updates).toEqual([]);
    });

    it('answers 404 for a venue that does not exist', async () => {
      await expect(
        service.overrideVenue(
          id(99),
          { capacity_category: 'M', capacity_confidence: 'LOW' },
          'user_admin',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
