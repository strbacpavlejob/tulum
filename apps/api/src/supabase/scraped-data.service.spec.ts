/**
 * The venue rows ScrapedDataService upserts. A real supabase-js client talks
 * to a stubbed fetch, so the bodies checked are the ones Supabase receives;
 * nothing reaches it.
 */
import { describe, expect, it } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';
import { ScrapedVenue } from '../scrape/domain/scraper.interface';
import { ScrapedDataService } from './scraped-data.service';
import { SupabaseService } from './supabase.service';

interface Call {
  method: string;
  table: string;
  body: unknown;
}

/** replies: what each "METHOD table" answers, in order; [] when it runs out. */
function setup(replies: Record<string, unknown[]>) {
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
    calls.push({
      method,
      table,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const reply = replies[`${method} ${table}`]?.shift() ?? [];
    return Promise.resolve(
      new Response(JSON.stringify(reply), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };

  const client = createClient('https://project.supabase.co', 'service-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch },
  });
  const service = new ScrapedDataService({
    getClient: () => client,
  } as unknown as SupabaseService);
  return { service, calls };
}

const venue = (
  name: string,
  latitude: number,
  longitude: number,
  venueType = 'club',
) =>
  ({
    name,
    latitude,
    longitude,
    venueType,
    scraper: 'goout',
    pictureUrl: 'https://img.tulum-app.com/a.webp',
  }) as unknown as ScrapedVenue;

describe('ScrapedDataService venue upsert', () => {
  it('keeps the stored position of a venue that has one', async () => {
    const { service, calls } = setup({
      'GET venues': [
        [
          { name: 'Sakura', latitude: 44.8201766, longitude: 20.4478791 },
          { name: 'Pakao Klub', latitude: 0, longitude: 0 },
        ],
      ],
      'POST venues': [
        [
          { id: 'a', name: 'Sakura' },
          { id: 'b', name: 'Pakao Klub' },
          { id: 'c', name: 'Novo' },
        ],
      ],
    });

    await service.saveScrapedData({
      venues: [
        venue('Sakura', 44.837520613675, 20.447203957753),
        venue('Pakao Klub', 44.8136112, 20.4531807),
        venue('Novo', 44.81, 20.46),
      ],
      events: [],
    });

    const upsert = calls.find(
      (c) => c.method === 'POST' && c.table === 'venues',
    );
    expect(upsert?.body).toEqual([
      // Existing with a position: the stored one is sent back, and a GoOut
      // picture is left out as before.
      expect.objectContaining({
        name: 'Sakura',
        latitude: 44.8201766,
        longitude: 20.4478791,
      }),
      // Existing at 0,0 (never located): the scraped position fills it.
      expect.objectContaining({
        name: 'Pakao Klub',
        latitude: 44.8136112,
        longitude: 20.4531807,
      }),
      // New: saved as scraped.
      expect.objectContaining({
        name: 'Novo',
        latitude: 44.81,
        longitude: 20.46,
      }),
    ]);
    const rows = upsert?.body as Record<string, unknown>[];
    expect(rows[0]).not.toHaveProperty('picture_url');
    expect(rows[2]).toHaveProperty('picture_url');
  });

  it('sets reservations on a new venue by its type and keeps an existing one', async () => {
    const { service, calls } = setup({
      // A bar whose host switched reservations on.
      'GET venues': [
        [
          {
            name: 'Rakija Bar',
            latitude: 44.81,
            longitude: 20.46,
            requires_reservation: true,
          },
        ],
      ],
    });

    await service.saveScrapedData({
      venues: [
        venue('Rakija Bar', 44.81, 20.46, 'bar'),
        venue('Novi Klub', 44.82, 20.47, 'club'),
        venue('Kafana Nova', 44.83, 20.48, 'tavern'),
        venue('Restoran Novi', 44.84, 20.49, 'restaurant'),
        venue('Novi Bar', 44.85, 20.5, 'bar'),
        venue('Nova Sala', 44.86, 20.51, 'event_venue'),
        venue('Novi Kafić', 44.87, 20.52, 'cafe'),
      ],
      events: [],
    });

    const upsert = calls.find(
      (c) => c.method === 'POST' && c.table === 'venues',
    );
    const rows = upsert?.body as Record<string, unknown>[];
    expect(rows.map((row) => [row.name, row.requires_reservation])).toEqual([
      ['Rakija Bar', true],
      ['Novi Klub', true],
      ['Kafana Nova', true],
      ['Restoran Novi', true],
      ['Novi Bar', false],
      ['Nova Sala', false],
      ['Novi Kafić', false],
    ]);
  });
});
