import { ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { RedisService } from '../redis/redis.service';
import { SupabaseService } from '../supabase/supabase.service';
import { VenueCapacityFilterService } from './venue-capacity-filter.service';

type Answer = { data: unknown; error: { code: string } | null };

let flagRows: Record<string, unknown>[] = [];
let missingTable = false;
let upserts: { row: Record<string, unknown>; options: unknown }[] = [];

const missing = { code: 'PGRST205' };

const db = {
  from: (table: string) => {
    expect(table).toBe('feature_flags');
    let key: unknown;
    const query = {
      select: () => query,
      eq: (_column: string, value: unknown) => {
        key = value;
        return query;
      },
      maybeSingle: (): Promise<Answer> =>
        Promise.resolve(
          missingTable
            ? { data: null, error: missing }
            : {
                data: flagRows.find((row) => row.key === key) ?? null,
                error: null,
              },
        ),
      upsert: (row: Record<string, unknown>, options: unknown) => {
        upserts.push({ row, options });
        if (missingTable) return Promise.resolve({ error: missing });
        flagRows = [...flagRows.filter((r) => r.key !== row.key), row];
        return Promise.resolve({ error: null });
      },
    };
    return query;
  },
};

// A cache that keeps values until they are deleted, as Redis would.
const cache = new Map<string, unknown>();
const redis = {
  remember: async (key: string, _ttl: number, load: () => Promise<unknown>) => {
    if (cache.has(key)) return cache.get(key);
    const value = await load();
    cache.set(key, value);
    return value;
  },
  del: (key: string) => {
    cache.delete(key);
    return Promise.resolve();
  },
};

const service = new VenueCapacityFilterService(
  { getClient: () => db } as unknown as SupabaseService,
  redis as unknown as RedisService,
);

describe('VenueCapacityFilterService', () => {
  beforeEach(() => {
    flagRows = [];
    missingTable = false;
    upserts = [];
    cache.clear();
  });

  it('is off before the migration adds the table', async () => {
    missingTable = true;

    expect(await service.getFilter()).toEqual({
      enabled: false,
      minimumCapacity: 'L',
      includeUnknownCapacity: false,
    });
    expect(await service.visibleCapacities()).toBeNull();
  });

  it('is off while the flag has no row', async () => {
    expect(await service.visibleCapacities()).toBeNull();
  });

  it('reads the saved flag', async () => {
    flagRows = [
      {
        key: 'venue_capacity_filter',
        value: {
          enabled: true,
          minimumCapacity: 'XL',
          includeUnknownCapacity: true,
        },
      },
    ];

    expect(await service.visibleCapacities()).toEqual(['XL', 'XXL', 'UNKNOWN']);
  });

  it('is off, not empty, when the saved flag is broken', async () => {
    flagRows = [
      {
        key: 'venue_capacity_filter',
        value: { enabled: true, minimumCapacity: 'Large' },
      },
    ];

    expect(await service.visibleCapacities()).toBeNull();
  });

  it('saves a change that the next read sees at once', async () => {
    expect(await service.visibleCapacities()).toBeNull();

    await service.setFilter(
      { enabled: true, minimumCapacity: 'L', includeUnknownCapacity: false },
      'user_admin',
    );

    expect(upserts).toHaveLength(1);
    expect(upserts[0].row).toMatchObject({
      key: 'venue_capacity_filter',
      value: {
        enabled: true,
        minimumCapacity: 'L',
        includeUnknownCapacity: false,
      },
      updated_by: 'user_admin',
    });
    expect(upserts[0].options).toEqual({ onConflict: 'key' });
    // The cached "off" was cleared, so the change shows on the next request.
    expect(await service.visibleCapacities()).toEqual(['L', 'XL', 'XXL']);
  });

  it('saves only the three settings', async () => {
    await service.setFilter(
      {
        enabled: false,
        minimumCapacity: 'M',
        includeUnknownCapacity: true,
        extra: 'dropped',
      } as never,
      'user_admin',
    );

    expect(upserts[0].row.value).toEqual({
      enabled: false,
      minimumCapacity: 'M',
      includeUnknownCapacity: true,
    });
  });

  it('refuses to save before the migration', async () => {
    missingTable = true;

    await expect(
      service.setFilter(
        { enabled: true, minimumCapacity: 'L', includeUnknownCapacity: false },
        'user_admin',
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
