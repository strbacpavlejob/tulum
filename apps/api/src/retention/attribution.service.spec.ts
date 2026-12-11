import { describe, expect, it, jest } from '@jest/globals';
import { SupabaseService } from '../supabase/supabase.service';
import { AttributionService } from './attribution.service';

type Result = { data: unknown; error: unknown };
type Update = { values?: unknown; eq?: unknown[]; is?: unknown[] };

/**
 * The update chain: update(values).eq(...).is(...).select(...). Each update
 * is answered with the next result; the last one repeats.
 */
function serviceAnswering(...results: Result[]) {
  const updates: Update[] = [];
  const from = jest.fn<
    (table: string) => { update: (values: unknown) => unknown }
  >(() => ({
    update: (values: unknown) => {
      const update: Update = { values };
      updates.push(update);
      const answer = results[Math.min(updates.length, results.length) - 1];
      const chain = {
        eq: (...args: unknown[]) => {
          update.eq = args;
          return chain;
        },
        is: (...args: unknown[]) => {
          update.is = args;
          return chain;
        },
        select: () => Promise.resolve(answer),
      };
      return chain;
    },
  }));
  const service = new AttributionService({
    getClient: () => ({ from }),
  } as unknown as SupabaseService);
  return { service, updates, from };
}

/** The row was empty, so the values were written. */
const written: Result = { data: [{ user_id: 'user_ana' }], error: null };
/** The column already held a value: nothing changed. */
const unchanged: Result = { data: [], error: null };

describe('AttributionService', () => {
  it('records the first event, then its QR poster as the first source while none is recorded', async () => {
    const { service, updates, from } = serviceAnswering(written);

    await service.recordFirstEvent('user_ana', 'event-1', 'p07');

    expect(from).toHaveBeenCalledWith('guests');
    expect(updates).toEqual([
      {
        values: { first_event_id: 'event-1' },
        eq: ['user_id', 'user_ana'],
        is: ['first_event_id', null],
      },
      {
        values: { first_source: 'p07' },
        eq: ['user_id', 'user_ana'],
        is: ['first_source', null],
      },
    ]);
  });

  it('leaves the first source alone when the event is not the first', async () => {
    const { service, updates } = serviceAnswering(unchanged);
    await service.recordFirstEvent('user_ana', 'event-2', 'p07');
    expect(updates).toEqual([
      expect.objectContaining({ values: { first_event_id: 'event-2' } }),
    ]);
  });

  it('keeps a poster tag only when it looks like one', async () => {
    const { service, updates } = serviceAnswering(written);
    await service.recordFirstEvent('user_ana', 'event-1', '<script>');
    expect(updates).toEqual([
      expect.objectContaining({ values: { first_event_id: 'event-1' } }),
    ]);
  });

  it('records the sticker a guest signed up from once, and skips a malformed one', async () => {
    const { service, updates, from } = serviceAnswering(written);

    await service.recordFirstSource('user_ana', 's-etf');
    expect(updates).toEqual([
      {
        values: { first_source: 's-etf' },
        eq: ['user_id', 'user_ana'],
        is: ['first_source', null],
      },
    ]);

    from.mockClear();
    await service.recordFirstSource('user_ana', 's etf');
    await service.recordFirstSource('user_ana', undefined);
    expect(from).not.toHaveBeenCalled();
  });

  it('records the sign-up platform once, and skips a malformed one', async () => {
    const { service, updates, from } = serviceAnswering(written);

    await service.recordSignupPlatform('user_ana', 'web-android-instagram');
    expect(updates).toEqual([
      {
        values: { signup_platform: 'web-android-instagram' },
        eq: ['user_id', 'user_ana'],
        is: ['signup_platform', null],
      },
    ]);

    from.mockClear();
    await service.recordSignupPlatform('user_ana', 'Android 14');
    await service.recordSignupPlatform('user_ana', undefined);
    expect(from).not.toHaveBeenCalled();
  });

  it('never fails the request it rides on, before or after the migration', async () => {
    const missing = serviceAnswering({
      data: null,
      error: {
        code: 'PGRST204',
        message: "Could not find the 'first_event_id' column",
      },
    });
    await expect(
      missing.service.recordFirstEvent('user_ana', 'event-1', 'p07'),
    ).resolves.toBeUndefined();
    // The event wasn't recorded, so its poster isn't either.
    expect(missing.updates).toHaveLength(1);

    const broken = serviceAnswering({
      data: null,
      error: { code: '57014', message: 'canceling statement' },
    });
    await expect(
      broken.service.recordSignupPlatform('user_ana', 'web-ios'),
    ).resolves.toBeUndefined();
    await expect(
      broken.service.recordFirstSource('user_ana', 's-etf'),
    ).resolves.toBeUndefined();
  });
});
