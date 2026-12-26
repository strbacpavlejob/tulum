import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { FavoritesService } from '../favorites/favorites.service';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { SupabaseService } from '../supabase/supabase.service';
import { VenueCapacityFilterService } from '../venue-capacity/venue-capacity-filter.service';
import { EventsCrudService } from './events-crud.service';
import { EventsFeedService } from './events-feed.service';

type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown };

interface Query extends PromiseLike<Result> {
  select(): Query;
  eq(): Query;
  in(): Query;
  gte(): Query;
  lte(): Query;
  order(): Query;
  update(patch: Row): Query;
  single(): Promise<Result>;
}

const HOST = 'user_host';
const EVENT_ID = '60028eae-a9f8-4235-931c-ee9dc3f03cec';
const VENUE_ID = '7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';

// supabase-js returns events.start_date_time and end_date_time, timestamp
// without time zone columns holding UTC, with no offset. 19:00 UTC is 20:00
// in Belgrade.
const tables: Record<string, Row[]> = {
  events: [
    {
      id: EVENT_ID,
      title: 'Pat Todd & The Rankoutsiders',
      description: '',
      picture_url: null,
      scraper: null,
      venue_id: VENUE_ID,
      status: 'active',
      start_date_time: '2026-10-29T19:00:00',
      end_date_time: '2026-10-30T00:00:00',
      tags: [],
    },
  ],
  venues: [
    {
      id: VENUE_ID,
      host_id: HOST,
      name: 'Zappa Baza',
      latitude: 44.8,
      longitude: 20.45,
      address: 'Kralja Petra 1',
      picture_url: null,
      contact_id: null,
      requires_reservation: false,
    },
  ],
  tickets: [],
};

// Returns every row of the table; the filters don't matter here. An update
// returns the first row with the patch applied, as .select().single() would.
function from(table: string): Query {
  const rows = tables[table] ?? [];
  let updated: Row | null = null;
  const query: Query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    gte: () => query,
    lte: () => query,
    order: () => query,
    update: (patch) => {
      updated = { ...rows[0], ...patch };
      return query;
    },
    single: () =>
      Promise.resolve({ data: updated ?? rows[0] ?? null, error: null }),
    then: (onfulfilled, onrejected) =>
      Promise.resolve({ data: rows, error: null }).then(
        onfulfilled,
        onrejected,
      ),
  };
  return query;
}

const supabase = { getClient: () => ({ from }) } as unknown as SupabaseService;
const service = new EventsCrudService(supabase, {} as R2Service);
const feed = new EventsFeedService(
  supabase,
  {} as FavoritesService,
  // No cache: every call reads the tables.
  {
    remember: (_key: string, _ttl: number, load: () => Promise<unknown>) =>
      load(),
  } as unknown as RedisService,
  // The venue capacity filter is off.
  {
    visibleCapacities: () => Promise.resolve(null),
  } as unknown as VenueCapacityFilterService,
);

describe('EventsFeedService start times (BUG-009)', () => {
  it('GET /events/active sends the start time as a UTC instant', async () => {
    const listing = (await feed.getActiveEvents()) as {
      events: { id: string; date: unknown }[];
    };
    expect(listing.events).toEqual([
      expect.objectContaining({
        id: EVENT_ID,
        date: '2026-10-29T19:00:00.000Z',
      }),
    ]);
  });

  it('GET /events/active/:id sends the start and end times as UTC instants', async () => {
    const details = await feed.getActiveEventById(EVENT_ID);
    expect(details).toMatchObject({
      id: EVENT_ID,
      date: '2026-10-29T19:00:00.000Z',
      end_date_time: '2026-10-30T00:00:00.000Z',
    });
  });
});

// The host dashboard lists and edits events through these routes.
describe('EventsCrudService raw event routes (host dashboard)', () => {
  const utcTimes = {
    start_date_time: '2026-10-29T19:00:00.000Z',
    end_date_time: '2026-10-30T00:00:00.000Z',
  };

  it('GET /events sends start and end as UTC instants', async () => {
    await expect(service.getEvents(HOST)).resolves.toEqual([
      expect.objectContaining({ id: EVENT_ID, ...utcTimes }),
    ]);
  });

  it('GET /events/:id sends start and end as UTC instants', async () => {
    await expect(service.getEventById(EVENT_ID)).resolves.toEqual(
      expect.objectContaining({ id: EVENT_ID, ...utcTimes }),
    );
  });

  it('PATCH /events/:id refuses a picture linked from another site', async () => {
    const withR2 = new EventsCrudService(supabase, {
      extractKeyFromUrl: (url: string) =>
        url.startsWith('https://img.tulum-app.com/') ? url.slice(26) : null,
    } as unknown as R2Service);

    await expect(
      withR2.updateEvent(EVENT_ID, HOST, {
        picture_url: 'https://images.unsplash.com/photo.jpg',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      withR2.updateEvent(EVENT_ID, HOST, {
        picture_url: 'https://img.tulum-app.com/event-images/host/new.webp',
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        picture_url: 'https://img.tulum-app.com/event-images/host/new.webp',
      }),
    );
  });

  it('PATCH /events/:id saves tags sent as a JSON string with a picture', async () => {
    await expect(
      service.updateEvent(EVENT_ID, HOST, {
        title: 'Pat Todd (live)',
        tags: '["Rock","Zappa Baza"]',
      }),
    ).resolves.toEqual(
      expect.objectContaining({ tags: ['Rock', 'Zappa Baza'] }),
    );
    await expect(
      service.updateEvent(EVENT_ID, HOST, { tags: 'Rock, Zappa Baza' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PATCH /events/:id returns start and end as UTC instants', async () => {
    await expect(
      service.updateEvent(EVENT_ID, HOST, { title: 'Pat Todd (live)' }),
    ).resolves.toEqual(
      expect.objectContaining({
        id: EVENT_ID,
        title: 'Pat Todd (live)',
        ...utcTimes,
      }),
    );
  });
});

// PostgREST puts an .in() list in the URL and refuses one over about 16 KB,
// some 400 UUIDs: an account with all 629 imported venues got a 500 on GET
// /events. These tables are filtered by eq() and in() like the real ones.
describe('EventsCrudService for a host with hundreds of venues', () => {
  const MAX_IN_VALUES = 400;
  const venues = Array.from({ length: 629 }, (_, i) => ({
    id: `venue-${i}`,
    host_id: HOST,
  }));
  const events = Array.from({ length: 30 }, (_, i) => ({
    id: `event-${i}`,
    venue_id: `venue-${i * 20}`,
    status: i % 2 ? 'active' : 'draft',
    start_date_time: '2026-12-05T20:00:00',
    end_date_time: '2026-12-05T23:00:00',
  }));

  function serviceWith(tables: Record<string, Row[]>) {
    const filtered = (table: string) => {
      let rows = [...(tables[table] ?? [])];
      let tooLong = false;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          rows = rows.filter((row) => row[column] === value);
          return query;
        },
        in: (column: string, values: unknown[]) => {
          if (values.length > MAX_IN_VALUES) tooLong = true;
          rows = rows.filter((row) => values.includes(row[column]));
          return query;
        },
        then: (
          resolve: (value: Result) => unknown,
          reject: (reason: unknown) => unknown,
        ) =>
          Promise.resolve<Result>(
            tooLong
              ? { data: null, error: { message: 'HeadersOverflowError' } }
              : { data: rows, error: null },
          ).then(resolve, reject),
      };
      return query;
    };
    const client = {
      getClient: () => ({ from: filtered }),
    } as unknown as SupabaseService;
    return new EventsCrudService(client, {} as R2Service);
  }

  it('GET /events lists the events of every venue', async () => {
    const listed = await serviceWith({ venues, events }).getEvents(HOST);

    expect(listed.map((e) => (e as Row).id)).toEqual(events.map((e) => e.id));
  });

  it('GET /events keeps the venue and status filters', async () => {
    const service = serviceWith({ venues, events });

    await expect(service.getEvents(HOST, 'venue-20')).resolves.toEqual([
      expect.objectContaining({ id: 'event-1' }),
    ]);
    await expect(
      service.getEvents(HOST, undefined, 'active'),
    ).resolves.toHaveLength(15);
    await expect(service.getEvents(HOST, 'someone-elses')).resolves.toEqual([]);
  });
});
