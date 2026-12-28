/**
 * GET /events/on-now: the venues with an event on now, for the web app's
 * arrival check. EventsFeedService runs over in-memory tables.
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
import type { VenueCapacity } from '../venue-capacity/venue-capacity';
import { VenueCapacityFilterService } from '../venue-capacity/venue-capacity-filter.service';
import { EventsFeedService } from './events-feed.service';

type Row = Record<string, unknown>;

// 22:00 in Belgrade.
const NOW = '2026-12-26T21:00:00.000Z';

const venue = (id: string, name: string, extra: Partial<Row> = {}): Row => ({
  id,
  name,
  picture_url: `https://img.tulum-app.com/${id}.webp`,
  latitude: 44.8176,
  longitude: 20.4633,
  capacity_category: 'L',
  ...extra,
});

const event = (
  id: string,
  venueId: string,
  start: string,
  end: string,
  extra: Partial<Row> = {},
): Row => ({
  id,
  title: `${id} title`,
  picture_url: null,
  venue_id: venueId,
  status: 'active',
  // As supabase-js returns these columns: UTC without an offset.
  start_date_time: start,
  end_date_time: end,
  ...extra,
});

const seedTables = (): Record<string, Row[]> => ({
  venues: [
    venue('ben-akiba', 'Ben Akiba'),
    venue('hangar', 'Hangar', { picture_url: null }),
    venue('drugstore', 'Drugstore'),
    venue('nowhere', 'Never located', { latitude: 0, longitude: 0 }),
    venue('kafana', 'Kafana Mala', { capacity_category: 'XS' }),
  ],
  events: [
    // On since 20:00, and a second one there from 21:30.
    event('early', 'ben-akiba', '2026-12-26T19:00:00', '2026-12-27T01:00:00'),
    event('late', 'ben-akiba', '2026-12-26T20:30:00', '2026-12-27T03:00:00', {
      picture_url: 'https://img.tulum-app.com/late.webp',
    }),
    // Starts in 4 minutes: Matches is already open.
    event('soon', 'hangar', '2026-12-26T21:04:00', '2026-12-27T04:00:00'),
    // Starts in 10 minutes: not yet.
    event('later', 'drugstore', '2026-12-26T21:10:00', '2026-12-27T04:00:00'),
    // Ended a minute ago.
    event('over', 'drugstore', '2026-12-26T17:00:00', '2026-12-26T20:59:00'),
    event(
      'cancelled',
      'drugstore',
      '2026-12-26T20:00:00',
      '2026-12-27T02:00:00',
      {
        status: 'cancelled',
      },
    ),
    event(
      'no-position',
      'nowhere',
      '2026-12-26T20:00:00',
      '2026-12-27T02:00:00',
    ),
    event('small', 'kafana', '2026-12-26T20:00:00', '2026-12-27T02:00:00'),
  ],
});

let tables = seedTables();

const clockTimeMs = (value: unknown) =>
  Date.parse(`${String(value).replace(/(?:Z|[+-]\d{2}:?\d{2})$/i, '')}Z`);

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  const where = (filter: (row: Row) => boolean) => {
    filters.push(filter);
    return query;
  };
  const rows = () =>
    (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
  const query = {
    select: () => query,
    order: (column: string) => {
      filters.push(() => true);
      sortBy = column;
      return query;
    },
    eq: (column: string, value: unknown) =>
      where((row) => row[column] === value),
    in: (column: string, values: unknown[]) =>
      where((row) => values.includes(row[column])),
    gte: (column: string, value: string) =>
      where((row) => clockTimeMs(row[column]) >= clockTimeMs(value)),
    lte: (column: string, value: string) =>
      where((row) => clockTimeMs(row[column]) <= clockTimeMs(value)),
    then: (
      resolve: (value: { data: Row[]; error: null }) => unknown,
      reject: (reason: unknown) => unknown,
    ) => {
      const found = rows();
      if (sortBy) {
        const column = sortBy;
        found.sort((a, b) => clockTimeMs(a[column]) - clockTimeMs(b[column]));
      }
      return Promise.resolve({ data: found, error: null }).then(
        resolve,
        reject,
      );
    },
  };
  let sortBy: string | null = null;
  return query;
}

const cache = new Map<string, unknown>();
const redis = {
  remember: async (key: string, _ttl: number, load: () => Promise<unknown>) => {
    if (cache.has(key)) return cache.get(key);
    const value = await load();
    cache.set(key, value);
    return value;
  },
} as unknown as RedisService;

let capacities: VenueCapacity[] | null = null;
const filterService = {
  visibleCapacities: jest.fn(() => Promise.resolve(capacities)),
};

const service = new EventsFeedService(
  { getClient: () => ({ from }) } as unknown as SupabaseService,
  { trackSeen: () => Promise.resolve() } as unknown as FavoritesService,
  redis,
  filterService as unknown as VenueCapacityFilterService,
);

describe('GET /events/on-now', () => {
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date(NOW) });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    tables = seedTables();
    cache.clear();
    capacities = null;
    delete process.env.CHECKIN_RADIUS_METERS;
  });

  it('lists the venues whose event is on, from 5 minutes before its start', async () => {
    const { venues } = await service.getVenuesOnNow();

    expect(venues.map((v) => [v.name, v.event.id])).toEqual([
      ['Ben Akiba', 'late'],
      ['Kafana Mala', 'small'],
      ['Hangar', 'soon'],
    ]);
  });

  it('sends the venue picture, its position and the event in UTC', async () => {
    const { venues } = await service.getVenuesOnNow();

    expect(venues[0]).toEqual({
      id: 'ben-akiba',
      name: 'Ben Akiba',
      picture: 'https://img.tulum-app.com/ben-akiba.webp',
      latitude: 44.8176,
      longitude: 20.4633,
      event: {
        id: 'late',
        name: 'late title',
        picture: 'https://img.tulum-app.com/late.webp',
        start: '2026-12-26T20:30:00.000Z',
        end: '2026-12-27T03:00:00.000Z',
      },
    });
    expect(venues.find((v) => v.name === 'Hangar')?.picture).toBeNull();
  });

  it('leaves out the venues the capacity filter hides from the map', async () => {
    capacities = ['M', 'L', 'XL', 'XXL'];

    const { venues } = await service.getVenuesOnNow();

    expect(venues.map((v) => v.name)).toEqual(['Ben Akiba', 'Hangar']);
  });

  it('sends the check-in radius', async () => {
    expect((await service.getVenuesOnNow()).radius_m).toBe(300);
    process.env.CHECKIN_RADIUS_METERS = '450';
    expect((await service.getVenuesOnNow()).radius_m).toBe(450);
  });

  it('answers an empty list when nothing is on', async () => {
    tables.events = [];

    expect(await service.getVenuesOnNow()).toEqual({
      radius_m: 300,
      venues: [],
    });
  });
});
