import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import { SupabaseService } from '../supabase/supabase.service';
import { StatisticsService } from './statistics.service';

type Result = { data: unknown; error: unknown };

// Queries here are awaited without .single(), so each table's builder is a
// thenable that resolves to its scripted result.
function createService(results: Record<string, Result>) {
  const from = jest.fn((table: string) => {
    const result = results[table] ?? { data: [], error: null };
    const query = {
      select: () => query,
      eq: () => query,
      in: () => query,
      then: (
        resolve: (value: Result) => unknown,
        reject: (reason: unknown) => unknown,
      ) => Promise.resolve(result).then(resolve, reject),
    };
    return query;
  });
  const supabaseService = {
    getClient: () => ({ from }),
  } as unknown as SupabaseService;
  return { service: new StatisticsService(supabaseService), from };
}

const HOST = 'user_host';

describe('StatisticsService venue ownership', () => {
  it("refuses another host's venue_id", async () => {
    const { service, from } = createService({
      venues: { data: [{ id: 'own-venue' }], error: null },
    });

    await expect(
      service.getStatistics(HOST, 'someone-elses-venue'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(from).not.toHaveBeenCalledWith('events');
  });

  it("accepts the host's own venue_id", async () => {
    const { service, from } = createService({
      venues: { data: [{ id: 'own-venue' }], error: null },
      events: { data: [], error: null },
    });

    await expect(service.getStatistics(HOST, 'own-venue')).resolves.toEqual(
      expect.objectContaining({
        eventStatistics: {
          seenCount: 0,
          savedCount: 0,
          ticketCount: 0,
          visitedCount: 0,
        },
      }),
    );
    expect(from).toHaveBeenCalledWith('events');
  });
});

describe('StatisticsService event status', () => {
  // events.start_date_time and end_date_time hold UTC without an offset, as
  // supabase-js returns them. Run with TZ=Europe/Belgrade and
  // TZ=America/New_York to catch a value read as local time.
  const utcWallTime = (minutesFromNow: number) =>
    new Date(Date.now() + minutesFromNow * 60 * 1000)
      .toISOString()
      .slice(0, 19);
  const statusOf = (startsInMinutes: number, endsInMinutes: number) => {
    const { service } = createService({});
    return service['getDisplayStatus']({
      id: 'event',
      title: 'Event',
      status: 'active',
      venue_id: 'venue',
      venues: null,
      start_date_time: utcWallTime(startsInMinutes),
      end_date_time: utcWallTime(endsInMinutes),
    });
  };

  it('reads the stored start and end as UTC', () => {
    expect(statusOf(30, 300)).toBe('active');
    expect(statusOf(-60, 240)).toBe('live');
    expect(statusOf(-300, -30)).toBe('completed');
  });
});

// Real Supabase tables, filtered by eq() and in(). PostgREST puts an .in()
// list in the URL and refuses one over about 16 KB, some 400 UUIDs: an
// account with all 629 imported venues got a 500 on its statistics.
const MAX_IN_VALUES = 400;

type Row = Record<string, unknown>;

function createTableService(tables: Record<string, Row[]>) {
  const inSizes: number[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let head = false;
    let tooLong = false;
    const query = {
      select: (_columns?: string, options?: { head?: boolean }) => {
        head = options?.head ?? false;
        return query;
      },
      eq: (column: string, value: unknown) => {
        rows = rows.filter((row) => row[column] === value);
        return query;
      },
      in: (column: string, values: unknown[]) => {
        inSizes.push(values.length);
        if (values.length > MAX_IN_VALUES) tooLong = true;
        rows = rows.filter((row) => values.includes(row[column]));
        return query;
      },
      not: () => query,
      gte: () => query,
      lte: () => query,
      then: (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(
          tooLong
            ? {
                data: null,
                count: null,
                error: { message: 'fetch failed: HeadersOverflowError' },
              }
            : { data: head ? null : rows, count: rows.length, error: null },
        ).then(resolve, reject),
    };
    return query;
  };
  // No chart or table functions in the database: the manual builds run.
  const rpc = () =>
    Promise.resolve({ data: null, error: { message: 'no such function' } });
  const supabaseService = {
    getClient: () => ({ from, rpc }),
  } as unknown as SupabaseService;
  return { service: new StatisticsService(supabaseService), inSizes };
}

describe('StatisticsService for a host with hundreds of venues', () => {
  const SEEN_AT = new Date().toISOString();
  const venues = Array.from({ length: 629 }, (_, i) => ({
    id: `venue-${i}`,
    host_id: HOST,
  }));
  const events = Array.from({ length: 229 }, (_, i) => ({
    id: `event-${i}`,
    venue_id: `venue-${i * 2}`,
    title: `Event ${i}`,
    status: 'draft',
    start_date_time: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T20:00:00`,
    end_date_time: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T23:00:00`,
    venues: { name: `Venue ${i * 2}` },
  }));
  const tables = {
    venues,
    events,
    event_engagements: [
      {
        id: 'e1',
        event_id: 'event-0',
        engagement_type: 'seen',
        created_at: SEEN_AT,
      },
      {
        id: 'e2',
        event_id: 'event-228',
        engagement_type: 'seen',
        created_at: SEEN_AT,
      },
      {
        id: 'e3',
        event_id: 'event-228',
        engagement_type: 'saved',
        created_at: SEEN_AT,
      },
    ],
    tickets: [{ id: 't1', event_id: 'event-200' }],
    event_sessions: [
      { event_id: 'event-200', user_id: 'guest-1', entered_at: SEEN_AT },
      { event_id: 'event-201', user_id: 'guest-1', entered_at: SEEN_AT },
    ],
  };

  it('counts across all of them without an over-long request', async () => {
    const { service, inSizes } = createTableService(tables);

    const stats = await service.getStatistics(HOST);

    expect(stats.eventStatistics).toEqual({
      seenCount: 2,
      savedCount: 1,
      ticketCount: 1,
      visitedCount: 1,
    });
    expect(stats.eventsTable).toHaveLength(229);
    expect(Math.max(...inSizes)).toBeLessThanOrEqual(MAX_IN_VALUES);
  });

  it('lists the events newest first, as one ordered query did', async () => {
    const { service } = createTableService(tables);

    const stats = await service.getStatistics(HOST);
    const starts = (stats.eventsTable as { eventId: string }[]).map(
      (row) =>
        events.find((event) => event.id === row.eventId)?.start_date_time ?? '',
    );

    expect(starts).toEqual([...starts].sort().reverse());
  });
});
