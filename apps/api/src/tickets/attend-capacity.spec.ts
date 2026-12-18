/**
 * POST /tickets/attend and the Disable Capacity flag: while capacity is off
 * (the default) a full event takes guests and its numbers aren't read; with
 * CAPACITY_DISABLED=false a guest without a ticket is refused once the
 * guests going reach the venue's capacity. Runs the real TicketsService over
 * in-memory tables and a fake attend function.
 */
import { ForbiddenException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { GuestSafetyService } from '../guest-safety/guest-safety.service';
import { SupabaseService } from '../supabase/supabase.service';
import { TicketsService } from './tickets.service';

const ME = 'user_me';
const EVENT = '6b7f3c1e-2a4d-4e8f-9b0a-1c2d3e4f5a6b';

type Row = Record<string, unknown>;

let tables: Record<string, Row[]>;
let tablesRead: string[];
let attendCalls: Row[];

// Just enough of the supabase-js query builder for attendEvent: select with
// a head-only count, eq, maybeSingle and await.
function from(table: string) {
  tablesRead.push(table);
  const filters: ((row: Row) => boolean)[] = [];
  const rows = () =>
    (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    },
    maybeSingle: () =>
      Promise.resolve({ data: rows()[0] ?? null, error: null }),
    then: (
      resolve: (value: { data: Row[]; error: null; count: number }) => unknown,
      reject: (reason: unknown) => unknown,
    ) =>
      Promise.resolve({ data: rows(), error: null, count: rows().length }).then(
        resolve,
        reject,
      ),
  };
  return query;
}

// attend_event_with_overlap_check: returns the guest's ticket, or a new one.
const db = {
  from,
  rpc: (_fn: string, args: Row) => ({
    single: () => {
      attendCalls.push(args);
      const existing = tables.tickets.find(
        (t) => t.guest_id === args.p_guest_id && t.event_id === args.p_event_id,
      );
      const ticket = existing ?? {
        id: 'ticket_new',
        guest_id: args.p_guest_id,
        event_id: args.p_event_id,
      };
      return Promise.resolve({
        data: {
          ticket,
          is_new: !existing,
          conflicting_event_title: null,
        },
        error: null,
      });
    },
  }),
};
const supabase = { getClient: () => db } as unknown as SupabaseService;
const tickets = new TicketsService(supabase, new GuestSafetyService(supabase));

const ticketOf = (guestId: string): Row => ({
  id: `ticket_${guestId}`,
  guest_id: guestId,
  event_id: EVENT,
});

/** The event at a venue with this capacity, with these guests going. */
function eventWith(capacity: number | null, guestIds: string[]) {
  tables = {
    events: [{ id: EVENT, venues: { capacity } }],
    tickets: guestIds.map(ticketOf),
  };
}

/** The refusal's reason, or null when the guest got in. */
async function refusalOf(attend: Promise<unknown>): Promise<string | null> {
  try {
    await attend;
    return null;
  } catch (error) {
    if (!(error instanceof ForbiddenException)) throw error;
    return (error.getResponse() as { reason: string }).reason;
  }
}

describe('attending and venue capacity', () => {
  const flag = process.env.CAPACITY_DISABLED;

  beforeEach(() => {
    delete process.env.CAPACITY_DISABLED;
    tablesRead = [];
    attendCalls = [];
  });
  afterEach(() => {
    if (flag === undefined) delete process.env.CAPACITY_DISABLED;
    else process.env.CAPACITY_DISABLED = flag;
  });

  describe('while capacity is off (the default)', () => {
    it('lets a guest join a full event without reading its numbers', async () => {
      eventWith(2, ['user_ana', 'user_jovana']);

      await expect(tickets.attendEvent(ME, EVENT)).resolves.toMatchObject({
        isNew: true,
      });
      expect(attendCalls).toEqual([{ p_guest_id: ME, p_event_id: EVENT }]);
      expect(tablesRead).toEqual([]);
    });

    it('lets a guest join past the capacity', async () => {
      eventWith(2, ['user_ana', 'user_jovana', 'user_mila']);

      expect(await refusalOf(tickets.attendEvent(ME, EVENT))).toBeNull();
    });
  });

  describe('with CAPACITY_DISABLED=false', () => {
    beforeEach(() => {
      process.env.CAPACITY_DISABLED = 'false';
    });

    it('refuses a guest without a ticket once the event is full', async () => {
      eventWith(2, ['user_ana', 'user_jovana']);

      const attend = tickets.attendEvent(ME, EVENT);
      await expect(attend).rejects.toThrow('This event is full');
      expect(await refusalOf(attend)).toBe('event_full');
      expect(attendCalls).toEqual([]);
    });

    it('takes a guest while a spot is left', async () => {
      eventWith(3, ['user_ana', 'user_jovana']);

      await expect(tickets.attendEvent(ME, EVENT)).resolves.toMatchObject({
        isNew: true,
      });
    });

    it('lets a guest already going attend again', async () => {
      eventWith(2, [ME, 'user_ana']);

      await expect(tickets.attendEvent(ME, EVENT)).resolves.toMatchObject({
        ticket: { id: `ticket_${ME}` },
        isNew: false,
      });
    });

    it('never fills a venue without a capacity', async () => {
      eventWith(null, ['user_ana', 'user_jovana']);

      expect(await refusalOf(tickets.attendEvent(ME, EVENT))).toBeNull();
    });

    it('leaves a missing event to the attend function', async () => {
      eventWith(2, []);
      tables.events = [];

      await tickets.attendEvent(ME, EVENT);
      expect(attendCalls).toHaveLength(1);
    });
  });
});
