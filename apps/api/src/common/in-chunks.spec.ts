import { describe, expect, it, jest } from '@jest/globals';
import { PostgrestError } from '@supabase/supabase-js';
import {
  chunked,
  countInChunks,
  IN_CHUNK_SIZE,
  selectInChunks,
} from './in-chunks';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);

describe('in-chunks', () => {
  it('slices ids into requests of at most IN_CHUNK_SIZE', () => {
    expect(chunked(ids(629)).map((slice) => slice.length)).toEqual([
      IN_CHUNK_SIZE,
      IN_CHUNK_SIZE,
      IN_CHUNK_SIZE,
      IN_CHUNK_SIZE,
      629 - 4 * IN_CHUNK_SIZE,
    ]);
    expect(chunked([])).toEqual([]);
  });

  it('joins the rows of every slice', async () => {
    const query = jest.fn((slice: string[]) =>
      Promise.resolve({ data: slice.map((id) => ({ id })), error: null }),
    );

    const { data, error } = await selectInChunks(ids(320), query);

    expect(query).toHaveBeenCalledTimes(3);
    expect(data.map((row) => row.id)).toEqual(ids(320));
    expect(error).toBeNull();
  });

  it('passes the first error on, as a single query would', async () => {
    const failure = new PostgrestError({
      message: 'boom',
      details: '',
      hint: '',
      code: '',
    });
    const { error } = await selectInChunks(ids(320), (slice) =>
      Promise.resolve(
        slice[0] === 'id-150'
          ? { data: null, error: failure }
          : { data: [], error: null },
      ),
    );

    expect(error).toBe(failure);
  });

  it('adds the counts of every slice up', async () => {
    const { count, error } = await countInChunks(ids(301), (slice) =>
      Promise.resolve({ count: slice.length, error: null }),
    );

    expect(count).toBe(301);
    expect(error).toBeNull();
  });

  it('asks nothing for no ids', async () => {
    const query = jest.fn(() => Promise.resolve({ count: 1, error: null }));

    await expect(countInChunks([], query)).resolves.toEqual({
      count: 0,
      error: null,
    });
    expect(query).not.toHaveBeenCalled();
  });
});
