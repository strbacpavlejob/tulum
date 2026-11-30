import type { PostgrestError } from '@supabase/supabase-js';

/*
 * PostgREST puts an .in() filter's values in the request's URL, and a
 * request over about 16 KB fails (HeadersOverflowError). A host with all 629
 * imported venues sent a 24.6 KB one, and the dashboard's statistics and
 * events answered 500. These run a query once per slice of the ids and join
 * the answers, in supabase-js's { data, error } and { count, error } shapes,
 * so callers keep their error handling.
 */

/** Ids per request: 150 UUIDs make about 6 KB of URL. */
export const IN_CHUNK_SIZE = 150;

type Rows<T> = { data: T[] | null; error: PostgrestError | null };
type Count = { count: number | null; error: PostgrestError | null };

export function chunked<T>(items: readonly T[], size = IN_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/** A query's rows, asked for once per slice of ids; the first error wins. */
export async function selectInChunks<T>(
  ids: readonly string[],
  query: (slice: string[]) => PromiseLike<Rows<T>>,
): Promise<{ data: T[]; error: PostgrestError | null }> {
  const answers = await Promise.all(chunked(ids).map((slice) => query(slice)));
  return {
    data: answers.flatMap((answer) => answer.data ?? []),
    error: answers.find((answer) => answer.error)?.error ?? null,
  };
}

/** A query's exact count, asked for once per slice of ids and added up. */
export async function countInChunks(
  ids: readonly string[],
  query: (slice: string[]) => PromiseLike<Count>,
): Promise<{ count: number; error: PostgrestError | null }> {
  const answers = await Promise.all(chunked(ids).map((slice) => query(slice)));
  return {
    count: answers.reduce((sum, answer) => sum + (answer.count ?? 0), 0),
    error: answers.find((answer) => answer.error)?.error ?? null,
  };
}
