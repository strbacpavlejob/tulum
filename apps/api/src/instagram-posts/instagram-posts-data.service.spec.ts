/**
 * The requests InstagramPostsDataService sends to PostgREST and how it reads
 * the rows. A real supabase-js client talks to a stubbed fetch, so nothing
 * reaches Supabase.
 */
import { describe, expect, it } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import { InstagramPostsDataService } from './instagram-posts-data.service';

interface Call {
  method: string;
  table: string;
  params: URLSearchParams;
}

const FROM = new Date('2026-11-26T17:05:00.000Z');
const UNTIL = new Date('2026-11-29T23:00:00.000Z');

function row(
  id: string,
  venueType: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    title: `Event ${id}`,
    picture_url: `https://img.tulum-app.com/event-images/${id}.webp`,
    // As supabase-js returns a timestamp without time zone: no offset.
    start_date_time: '2026-11-27T19:00:00',
    venues: {
      id: `venue-${id}`,
      name: `Venue ${id}`,
      venue_type: venueType,
      picture_url: null,
      venue_contacts: { instagram_handle: '@kptm.bar' },
    },
    ...overrides,
  };
}

function setup(
  events: unknown[],
  {
    followersColumn = true,
    venues = [],
  }: { followersColumn?: boolean; venues?: unknown[] } = {},
) {
  const calls: Call[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const method = init?.method ?? 'GET';
    const table = url.pathname.split('/').pop() ?? '';
    calls.push({ method, table, params: url.searchParams });
    const reply =
      method === 'GET' && table === 'events'
        ? events
        : method === 'GET' && table === 'venues'
          ? venues
          : [];
    // As PostgREST answers before the followers' migration.
    const missing =
      !followersColumn &&
      (table === 'events' || table === 'venues') &&
      url.searchParams.get('select')?.includes('instagram_followers');
    return Promise.resolve(
      new Response(
        JSON.stringify(
          missing
            ? {
                code: '42703',
                message:
                  'column venue_contacts_1.instagram_followers does not exist',
              }
            : reply,
        ),
        {
          status: missing ? 400 : 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
  };

  const client = createClient('https://project.supabase.co', 'service-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch },
  });
  const service = new InstagramPostsDataService({
    getClient: () => client,
  } as unknown as SupabaseService);
  return { service, calls };
}

describe('InstagramPostsDataService', () => {
  describe('fetchFeatureVenues', () => {
    const venue = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      name: `Venue ${id}`,
      address: 'Žorža Klemensoa 29g',
      venue_type: 'bar',
      picture_url: `https://img.tulum-app.com/venues/${id}.webp`,
      venue_contacts: {
        instagram_handle: '@KPTM.bar',
        instagram_followers: 900,
      },
      ...overrides,
    });

    it('asks for imported venues with a picture and an address, and keeps the usable ones', async () => {
      const { service, calls } = setup([], {
        venues: [
          venue('ok'),
          venue('no-name', { name: '  ' }),
          venue('no-type', { venue_type: 'hotel' }),
          venue('no-address', { address: null }),
        ],
      });

      await expect(service.fetchFeatureVenues()).resolves.toEqual([
        {
          id: 'ok',
          name: 'Venue ok',
          address: 'Žorža Klemensoa 29g',
          venueType: 'bar',
          group: 'bars',
          pictureUrl: 'https://img.tulum-app.com/venues/ok.webp',
          instagramHandle: 'kptm.bar',
          followers: 900,
        },
      ]);
      const params = calls[0].params;
      expect(calls[0].table).toBe('venues');
      expect(params.get('scraper')).toBe('not.is.null');
      expect(params.get('picture_url')).toBe('not.is.null');
      expect(params.get('address')).toBe('not.is.null');
    });

    it("reads them without followers until the followers' migration is applied", async () => {
      const { service, calls } = setup([], {
        followersColumn: false,
        venues: [venue('ok', { venue_contacts: { instagram_handle: 'kptm' } })],
      });

      await expect(service.fetchFeatureVenues()).resolves.toEqual([
        expect.objectContaining({ id: 'ok', followers: 0 }),
      ]);
      expect(calls).toHaveLength(2);
      expect(calls[1].params.get('select')).not.toContain(
        'instagram_followers',
      );
    });
  });

  it("asks for active events at imported venues in the post's window", async () => {
    const { service, calls } = setup([]);

    await service.fetchEvents(FROM, UNTIL);

    const params = calls[0].params;
    expect(calls[0]).toMatchObject({ method: 'GET', table: 'events' });
    expect(params.get('status')).toBe('eq.active');
    expect(params.getAll('start_date_time')).toEqual([
      'gte.2026-11-26T17:05:00.000Z',
      'lt.2026-11-29T23:00:00.000Z',
    ]);
    expect(params.get('venues.scraper')).toBe('not.is.null');
    expect(params.get('order')).toBe('start_date_time.asc');
  });

  it('reads start times as UTC, whatever the server’s time zone', async () => {
    const { service } = setup([row('e1', 'bar')]);

    const [event] = await service.fetchEvents(FROM, UNTIL);

    // 19:00 UTC, which is 20:00 in Belgrade.
    expect(event.startsAt).toBe('2026-11-27T19:00:00.000Z');
  });

  it('keeps the venue type, its group and Instagram handle', async () => {
    const { service } = setup([row('e1', 'tavern')]);

    await expect(service.fetchEvents(FROM, UNTIL)).resolves.toEqual([
      expect.objectContaining({
        id: 'e1',
        venueType: 'tavern',
        group: 'taverns',
        instagramHandle: 'kptm.bar',
        guestCount: 0,
      }),
    ]);
  });

  it("reads the venue's Instagram followers, none when unknown", async () => {
    const { service, calls } = setup([
      row('followed', 'club', {
        venues: {
          id: 'venue-followed',
          name: 'Lafayette',
          venue_type: 'club',
          picture_url: null,
          venue_contacts: {
            instagram_handle: 'lafayette.belgrade',
            instagram_followers: 112_322,
          },
        },
      }),
      row('unknown', 'bar'),
    ]);

    const events = await service.fetchEvents(FROM, UNTIL);

    expect(calls[0].params.get('select')).toContain('instagram_followers');
    expect(events.map((e) => [e.id, e.venueFollowers])).toEqual([
      ['followed', 112_322],
      ['unknown', 0],
    ]);
  });

  it('reads the events without followers until their migration is applied', async () => {
    const { service, calls } = setup([row('e1', 'bar')], {
      followersColumn: false,
    });

    const events = await service.fetchEvents(FROM, UNTIL);

    expect(calls.filter((call) => call.table === 'events')).toHaveLength(2);
    expect(calls[1].params.get('select')).not.toContain('instagram_followers');
    expect(events).toEqual([
      expect.objectContaining({ id: 'e1', venueFollowers: 0 }),
    ]);
  });

  it('leaves out other venue types and events without a picture', async () => {
    const { service } = setup([
      row('stadium', 'stadium'),
      row('no-picture', 'club', { picture_url: null }),
      row('kept', 'club'),
    ]);

    const events = await service.fetchEvents(FROM, UNTIL);

    expect(events.map((event) => event.id)).toEqual(['kept']);
  });

  it("keeps the event's tags and whether the picture is its own", async () => {
    const { service } = setup([
      row('own', 'club', { tags: ['Techno', 'Live'] }),
      row('venue-picture', 'club', {
        picture_url: null,
        tags: null,
        venues: {
          id: 'venue-x',
          name: 'Venue x',
          venue_type: 'club',
          picture_url: 'https://img.tulum-app.com/venue-images/x.webp',
          venue_contacts: null,
        },
      }),
    ]);

    const events = await service.fetchEvents(FROM, UNTIL);

    expect(events.map((e) => [e.id, e.tags, e.ownPicture])).toEqual([
      ['own', ['Techno', 'Live'], true],
      ['venue-picture', [], false],
    ]);
  });
});
