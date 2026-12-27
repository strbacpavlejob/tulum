import { describe, expect, it, jest } from '@jest/globals';
import { SupabaseService } from '../supabase/supabase.service';
import { StickerScansService } from './sticker-scans.service';

type Result = { error: { code?: string; message?: string } | null };

/** Each insert is answered with the next result; the last one repeats. */
function serviceAnswering(...results: Result[]) {
  const inserts: unknown[] = [];
  const from = jest.fn((table: string) => ({
    table,
    insert: (row: unknown) => {
      inserts.push(row);
      return Promise.resolve(
        results[Math.min(inserts.length, results.length) - 1],
      );
    },
  }));
  const service = new StickerScansService({
    getClient: () => ({ from }),
  } as unknown as SupabaseService);
  return { service, inserts, from };
}

describe('StickerScansService', () => {
  it('keeps a signed-out scan', async () => {
    const { service, inserts, from } = serviceAnswering({ error: null });

    await service.record({
      src: 's-etf',
      path: '/',
      visitor_id: 'v1a2b3c4d5',
      platform: 'web-android',
    });

    expect(from).toHaveBeenCalledWith('sticker_scans');
    expect(inserts).toEqual([
      {
        source: 's-etf',
        path: '/',
        user_id: null,
        visitor_id: 'v1a2b3c4d5',
        platform: 'web-android',
      },
    ]);
  });

  it("keeps a signed-in guest's scan with them", async () => {
    const { service, inserts } = serviceAnswering({ error: null });

    await service.record({ src: 's-fon' }, 'user_ana');

    expect(inserts).toEqual([
      {
        source: 's-fon',
        path: null,
        user_id: 'user_ana',
        visitor_id: null,
        platform: null,
      },
    ]);
  });

  it('keeps the scan without the guest when they have no users row yet', async () => {
    const { service, inserts } = serviceAnswering(
      { error: { code: '23503', message: 'violates foreign key' } },
      { error: null },
    );

    await service.record({ src: 's-skc' }, 'user_new');

    expect(inserts).toHaveLength(2);
    expect(inserts[1]).toMatchObject({ source: 's-skc', user_id: null });
  });

  it('never throws while the table is missing', async () => {
    const { service, inserts } = serviceAnswering({
      error: { code: 'PGRST205', message: 'no table sticker_scans' },
    });

    await expect(service.record({ src: 's-med' })).resolves.toBeUndefined();
    expect(inserts).toHaveLength(1);
  });
});
