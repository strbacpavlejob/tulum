/**
 * The venue capacity filter in GET /events/active, and what it leaves
 * alone. EventsFeedService runs over in-memory tables with a cache that
 * really caches, and a filter the tests change between requests, as an
 * admin would on the dashboard.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { FavoritesService } from '../favorites/favorites.service';
import { RedisService } from '../redis/redis.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  VENUE_CAPACITY_ORDER,
  VenueCapacityCategory,
  VenueCapacityFilter,
  visibleCapacities,
} from '../venue-capacity/venue-capacity';
import { VenueCapacityFilterService } from '../venue-capacity/venue-capacity-filter.service';
import { GetActiveEventsDto } from './dto/get-active-events.dto';
import { EventsFeedService } from './events-feed.service';

type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown; count?: number | null };
type Listing = {
  events: { id: string; venue_name: string; guest_count: number }[];
  pins: { venue_name: string; instances: number }[];
};

const NOW = '2026-12-20T10:00:00.000Z';
const GUEST = 'user_guest';

// One venue per category and one not researched: UNKNOWN, the column's
// default. The column is NOT NULL, so the feed never meets a null
// (venue-capacity.spec.ts covers null in memory).
const VENUES = [
  ['XS', 'Kafana Mala'],
  ['S', 'Bar Srednji'],
  ['M', 'Klub Plus'],
  ['L', 'Ben Akiba'],
  ['XL', 'Hangar'],
  ['XXL', 'Sava Centar'],
  ['UNKNOWN', 'Neistraženo'],
] as const;

const venueId = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

const seedTables = (): Record<string, Row[]> => ({
  venues: VENUES.map(([category, name], index) => ({
    id: venueId(index),
    name,
    latitude: 44.8,
    longitude: 20.45,
    address: `${name} 1`,
    capacity: 100,
    venue_type: 'club',
    picture_url: null,
    contact_id: null,
    requires_reservation: false,
    capacity_category: category,
  })),
  // Two events at Ben Akiba (L), one at every other venue.
  events: [
    ...VENUES.map(([, name], index) => ({
      id: `event-${index}`,
      title: `${name} Friday`,
      description: '',
      picture_url: null,
      scraper: null,
      venue_id: venueId(index),
      status: 'active',
      start_date_time: '2026-12-21T20:00:00',
      end_date_time: '2026-12-21T23:00:00',
      tags: [],
    })),
    {
      id: 'event-ben-akiba-saturday',
      title: 'Ben Akiba Saturday',
      description: '',
      picture_url: null,
      scraper: null,
      venue_id: venueId(3),
      status: 'active',
      start_date_time: '2026-12-22T20:00:00',
      end_date_time: '2026-12-22T23:00:00',
      tags: [],
    },
  ],
  // The guest goes to the XS venue's event, and a friend too.
  tickets: [
    { id: 't1', event_id: 'event-0', guest_id: GUEST },
    { id: 't2', event_id: 'event-0', guest_id: 'user_friend' },
    { id: 't3', event_id: 'event-3', guest_id: 'user_friend' },
  ],
  event_engagements: [],
});

let tables = seedTables();
/** Every filter the queries asked for, as `table.column`. */
let filteredColumns: string[] = [];
/** The events whose tickets were asked for. */
let countedEvents: string[] = [];

const clockTimeMs = (value: unknown) =>
  Date.parse(`${String(value).replace(/(?:Z|[+-]\d{2}:?\d{2})$/i, '')}Z`);

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let head = false;
  let countRows = false;
  const where = (column: string, filter: (row: Row) => boolean) => {
    filteredColumns.push(`${table}.${column}`);
    filters.push(filter);
    return query;
  };
  const rows = () =>
    (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
  const result = (): Result => {
    const found = rows();
    return {
      data: head ? null : found,
      error: null,
      count: countRows ? found.length : null,
    };
  };
  const askedFor = (column: string, values: unknown[]) => {
    if (table === 'tickets' && column === 'event_id') {
      countedEvents.push(...values.map(String));
    }
  };
  const query = {
    select: (
      _columns?: string,
      options?: { count?: string; head?: boolean },
    ) => {
      head = options?.head === true;
      countRows = options?.count === 'exact';
      return query;
    },
    order: () => query,
    range: () => query,
    eq: (column: string, value: unknown) => {
      askedFor(column, [value]);
      return where(column, (row) => row[column] === value);
    },
    in: (column: string, values: unknown[]) => {
      askedFor(column, values);
      return where(column, (row) => values.includes(row[column]));
    },
    gte: (column: string, value: string) =>
      where(column, (row) => clockTimeMs(row[column]) >= clockTimeMs(value)),
    lte: (column: string, value: string) =>
      where(column, (row) => clockTimeMs(row[column]) <= clockTimeMs(value)),
    single: () => {
      const [row] = rows();
      return Promise.resolve(
        row
          ? { data: row, error: null }
          : { data: null, error: { code: 'PGRST116' } },
      );
    },
    maybeSingle: () =>
      Promise.resolve({ data: rows()[0] ?? null, error: null }),
    then: (
      resolve: (value: Result) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(result()).then(resolve, reject),
  };
  return query;
}

// A cache that keeps what it is given, as Redis would.
const cache = new Map<string, unknown>();
const redis = {
  remember: async (key: string, _ttl: number, load: () => Promise<unknown>) => {
    if (cache.has(key)) return cache.get(key);
    const value = await load();
    cache.set(key, value);
    return value;
  },
} as unknown as RedisService;

let filter: VenueCapacityFilter;
const filterService = {
  visibleCapacities: jest.fn(() => Promise.resolve(visibleCapacities(filter))),
};

const favorites = { trackSeen: () => Promise.resolve() };

const service = new EventsFeedService(
  { getClient: () => ({ from }) } as unknown as SupabaseService,
  favorites as unknown as FavoritesService,
  redis,
  filterService as unknown as VenueCapacityFilterService,
);

const listing = async (filters: GetActiveEventsDto = {}, userId?: string) => {
  const answer = (await service.getActiveEvents(filters, userId)) as
    | Listing
    | [];
  return Array.isArray(answer) ? { events: [], pins: [] } : answer;
};

const listedVenues = async (filters: GetActiveEventsDto = {}) => [
  ...new Set((await listing(filters)).events.map((e) => e.venue_name)),
];

const on = (
  minimumCapacity: VenueCapacityCategory,
  includeUnknownCapacity = false,
): VenueCapacityFilter => ({
  enabled: true,
  minimumCapacity,
  includeUnknownCapacity,
});

const OFF: VenueCapacityFilter = {
  enabled: false,
  minimumCapacity: 'L',
  includeUnknownCapacity: false,
};

const ALL_VENUES = VENUES.map(([, name]) => name);

describe('GET /events/active with the venue capacity filter', () => {
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date(NOW) });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    tables = seedTables();
    filteredColumns = [];
    countedEvents = [];
    cache.clear();
    filter = OFF;
  });

  describe('while it is off', () => {
    it("lists every venue's events, unknown included", async () => {
      expect(await listedVenues()).toEqual(ALL_VENUES);
    });

    it('asks the database nothing about capacity categories', async () => {
      await listing();

      expect(filteredColumns).not.toContain('venues.capacity_category');
    });

    it('ignores the minimum and the unknown setting', async () => {
      filter = { ...on('XXL'), enabled: false };

      expect(await listedVenues()).toEqual(ALL_VENUES);
    });
  });

  describe('while it is on', () => {
    it.each([
      [
        'XS',
        [
          'Kafana Mala',
          'Bar Srednji',
          'Klub Plus',
          'Ben Akiba',
          'Hangar',
          'Sava Centar',
        ],
      ],
      ['S', ['Bar Srednji', 'Klub Plus', 'Ben Akiba', 'Hangar', 'Sava Centar']],
      ['M', ['Klub Plus', 'Ben Akiba', 'Hangar', 'Sava Centar']],
      ['L', ['Ben Akiba', 'Hangar', 'Sava Centar']],
      ['XL', ['Hangar', 'Sava Centar']],
      ['XXL', ['Sava Centar']],
    ] as const)(
      'at %s lists only the venues at or above it',
      async (minimum: VenueCapacityCategory, shown: readonly string[]) => {
        filter = on(minimum);

        expect(await listedVenues()).toEqual(shown);
      },
    );

    it('filters in the venues query, before anything is counted', async () => {
      filter = on('L');

      await listing();

      expect(filteredColumns).toContain('venues.capacity_category');
      // Guests are counted for the listed events only.
      expect(countedEvents.sort()).toEqual([
        'event-3',
        'event-4',
        'event-5',
        'event-ben-akiba-saturday',
      ]);
    });

    it('lists the venue at the minimum, not the one just below', async () => {
      filter = on('L');

      const venues = await listedVenues();

      expect(venues).toContain('Ben Akiba');
      expect(venues).not.toContain('Klub Plus');
    });

    it('leaves unknown venues out unless they are included', async () => {
      filter = on('L');
      expect(await listedVenues()).not.toContain('Neistraženo');

      filter = on('L', true);
      expect(await listedVenues()).toEqual([
        'Ben Akiba',
        'Hangar',
        'Sava Centar',
        'Neistraženo',
      ]);
    });

    it('gives pins and their event counts only to the venues it lists', async () => {
      filter = on('L');

      const { events, pins } = await listing();

      expect(pins.map((pin) => [pin.venue_name, pin.instances])).toEqual([
        ['Ben Akiba', 2],
        ['Hangar', 1],
        ['Sava Centar', 1],
      ]);
      expect(events).toHaveLength(4);
      expect(events.find((e) => e.id === 'event-3')?.guest_count).toBe(1);
    });

    it('applies with the other filters, after them', async () => {
      filter = on('M');

      expect(
        await listedVenues({
          date_start: '2026-12-22T00:00:00',
          date_end: '2026-12-22T23:59:59',
        }),
      ).toEqual(['Ben Akiba']);
    });

    it('leaves out saved events at venues it hides', async () => {
      filter = on('L');
      tables.event_engagements = [
        { user_id: GUEST, event_id: 'event-0', engagement_type: 'saved' },
      ];

      const { events } = await listing({ only_favorites: 'true' }, GUEST);

      expect(events).toEqual([]);
    });
  });

  it('follows a change of the filter on the next request', async () => {
    filter = on('XXL');
    expect(await listedVenues()).toEqual(['Sava Centar']);

    filter = on('L');
    expect(await listedVenues()).toEqual([
      'Ben Akiba',
      'Hangar',
      'Sava Centar',
    ]);

    filter = OFF;
    expect(await listedVenues()).toEqual(ALL_VENUES);
  });

  describe('venue_id (a venue sticker, app/v/[id])', () => {
    it("lists a hidden venue's events, whatever the filter", async () => {
      filter = on('XXL');

      const { events, pins } = await listing({ venue_id: venueId(0) });

      expect(events.map((e) => e.id)).toEqual(['event-0']);
      expect(pins.map((pin) => pin.venue_name)).toEqual(['Kafana Mala']);
      expect(filteredColumns).not.toContain('venues.capacity_category');
    });

    it("lists only that venue's events", async () => {
      const { events } = await listing({ venue_id: venueId(3) });

      expect(events.map((e) => e.id)).toEqual([
        'event-3',
        'event-ben-akiba-saturday',
      ]);
    });

    it('does not ask for the filter at all', async () => {
      filterService.visibleCapacities.mockClear();

      await listing({ venue_id: venueId(1) });

      expect(filterService.visibleCapacities).not.toHaveBeenCalled();
    });
  });

  describe('event details (a direct link, a QR poster, tickets)', () => {
    it('opens an event at a venue the filter hides', async () => {
      filter = on('XXL');

      const details = await service.getActiveEventById('event-0');

      expect(details.name).toBe('Kafana Mala Friday');
      expect(details.going_count).toBe(2);
    });

    it('still shows a guest who is going that they are', async () => {
      filter = on('XXL');

      const details = await service.getActiveEventById('event-0', GUEST);

      expect(details.isAttending).toBe(true);
    });

    it('never reads the filter', async () => {
      filterService.visibleCapacities.mockClear();
      filter = on('XXL');

      await service.getActiveEventById('event-0');

      expect(filterService.visibleCapacities).not.toHaveBeenCalled();
    });
  });

  it('covers every category in the explicit order', () => {
    // The table above has a venue per category, so each threshold is
    // tested at, above and below a venue.
    expect(VENUES.slice(0, 6).map(([category]) => category)).toEqual(
      VENUE_CAPACITY_ORDER,
    );
  });
});
