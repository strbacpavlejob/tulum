import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import {
  InstagramContentLedgerService,
  LedgerPublication,
} from './instagram-content-ledger.service';
import { storyContent, weeklyPostContent } from './instagram-content-lifecycle';

type Row = Record<string, unknown>;

interface DbError {
  code?: string;
  message: string;
  details?: string;
}

const DUPLICATE = (key: string): DbError => ({
  code: '23505',
  message: `duplicate key value violates unique constraint "social_media_posts_${key}"`,
});

/* social_media_posts in memory, with its two unique keys, through the few
 * supabase-js calls the ledger makes. */
class FakeTable {
  rows: Row[] = [];
  /** The next writes' errors, in order. */
  errors: DbError[] = [];
  /** Inserts that go through but whose answer is lost. */
  lostAnswers = 0;
  missing = false;
}

interface Result {
  data: unknown;
  error: DbError | null;
  count?: number;
}

class Query {
  private filters: ((row: Row) => boolean)[] = [];
  private op: 'select' | 'insert' | 'update' = 'select';
  private values: Row = {};
  private head = false;
  private ordered: { column: string; ascending: boolean } | null = null;
  private max = Infinity;
  private single = false;

  constructor(private readonly table: FakeTable) {}

  insert(values: Row) {
    this.op = 'insert';
    this.values = values;
    return this;
  }

  update(values: Row) {
    this.op = 'update';
    this.values = values;
    return this;
  }

  select(columns?: string, options?: { head?: boolean }) {
    void columns;
    this.head = options?.head ?? false;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }

  is(column: string, value: null) {
    this.filters.push((row) => (row[column] ?? null) === value);
    return this;
  }

  not(column: string, operator: 'is', value: null) {
    void operator;
    this.filters.push((row) => (row[column] ?? null) !== value);
    return this;
  }

  lt(column: string, value: number) {
    this.filters.push((row) => (row[column] as number) < value);
    return this;
  }

  order(column: string, { ascending }: { ascending: boolean }) {
    this.ordered = { column, ascending };
    return this;
  }

  limit(count: number) {
    this.max = count;
    return this;
  }

  maybeSingle() {
    this.single = true;
    return this;
  }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  private run(): Result {
    if (this.table.missing) {
      return {
        data: null,
        error: {
          code: 'PGRST205',
          message: "Could not find the table 'public.social_media_posts'",
        },
      };
    }
    if (this.op !== 'select') {
      const error = this.table.errors.shift();
      if (error) return { data: null, error };
    }
    const matching = () =>
      this.table.rows.filter((row) => this.filters.every((keep) => keep(row)));
    if (this.op === 'insert') {
      const row: Row = {
        publication_status: 'publishing',
        media_id: null,
        media_id_source: null,
        removal_status: 'none',
        recovery_attempts: 0,
        recovery_checked_at: null,
        recovery: null,
        created_at: new Date().toISOString(),
        ...this.values,
      };
      if (this.table.rows.some((other) => other.id === row.id)) {
        return { data: null, error: DUPLICATE('pkey') };
      }
      if (
        row.media_id &&
        this.table.rows.some((other) => other.media_id === row.media_id)
      ) {
        return { data: null, error: DUPLICATE('media_key') };
      }
      this.table.rows.push(row);
      if (this.table.lostAnswers > 0) {
        this.table.lostAnswers -= 1;
        return { data: null, error: { message: 'fetch failed' } };
      }
      return { data: null, error: null };
    }
    if (this.op === 'update') {
      const rows = matching();
      const mediaId = this.values.media_id;
      if (
        mediaId &&
        this.table.rows.some(
          (other) => !rows.includes(other) && other.media_id === mediaId,
        )
      ) {
        return { data: null, error: DUPLICATE('media_key') };
      }
      for (const row of rows) Object.assign(row, this.values);
      return { data: rows.map((row) => ({ id: row.id })), error: null };
    }
    let rows = matching();
    if (this.head) return { data: null, error: null, count: rows.length };
    if (this.ordered) {
      const { column, ascending } = this.ordered;
      rows = [...rows].sort(
        (a, b) =>
          String(a[column]).localeCompare(String(b[column])) *
          (ascending ? 1 : -1),
      );
    }
    rows = rows.slice(0, this.max);
    return { data: this.single ? (rows[0] ?? null) : rows, error: null };
  }
}

// Monday 28 December, 18:05 in Belgrade.
const MONDAY = new Date('2026-12-28T17:05:00Z');

const WEEK_POST: LedgerPublication = {
  content: weeklyPostContent('week', '2026-12-28'),
  runKey: 'feed:2026-12-28:week:mjb1x2k',
  caption: 'This week in Belgrade',
  events: [
    {
      id: 'e1',
      title: 'Gig',
      venueId: 'v1',
      venue: 'Dom',
      instagramHandle: 'dom.bg',
      startsAt: '2026-12-29T19:00:00Z',
    },
  ],
  itemCount: 4,
  startedAt: MONDAY,
};

function setup() {
  const table = new FakeTable();
  const supabase = {
    getClient: () => ({
      from: (name: string) => {
        expect(name).toBe('social_media_posts');
        return new Query(table);
      },
    }),
  };
  const service = new InstagramContentLedgerService(
    supabase as unknown as SupabaseService,
  );
  Object.assign(service, { sleep: () => Promise.resolve() });
  return { service, table };
}

describe('InstagramContentLedgerService', () => {
  let logs: { level: string; line: string }[];

  beforeEach(() => {
    logs = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((line: unknown) => {
          logs.push({ level, line: String(line) });
        });
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('begin', () => {
    it('writes the publication’s row before it goes out, with its lifecycle and expiry', async () => {
      const { service, table } = setup();

      const entry = await service.begin(WEEK_POST);

      expect(entry).toEqual({ id: expect.any(String), lifecycle: 'weekly' });
      expect(table.rows).toEqual([
        expect.objectContaining({
          id: entry?.id,
          platform: 'instagram',
          content_type: 'weekly_post',
          kind: 'week',
          media_format: 'carousel',
          lifecycle: 'weekly',
          content_date: '2026-12-28',
          expires_at: '2027-01-04T05:00:00.000Z',
          run_key: 'feed:2026-12-28:week:mjb1x2k',
          caption: 'This week in Belgrade',
          item_count: 4,
          events: WEEK_POST.events,
          publish_started_at: MONDAY.toISOString(),
          publication_status: 'publishing',
        }),
      ]);
    });

    it('records nothing for a lifecycle without the expiry it asks for', async () => {
      const { service, table } = setup();

      const entry = await service.begin({
        ...WEEK_POST,
        content: { ...WEEK_POST.content, expiresAt: null },
      });

      expect(entry).toBeNull();
      expect(table.rows).toEqual([]);
      expect(logs).toContainEqual({
        level: 'error',
        line: expect.stringContaining('instagram-content.invalid-lifecycle'),
      });
    });

    it('lets the publication go ahead unrecorded while the table is missing, saying so once', async () => {
      const { service, table } = setup();
      table.missing = true;

      await expect(service.begin(WEEK_POST)).resolves.toBeNull();
      await expect(service.begin(WEEK_POST)).resolves.toBeNull();

      const missing = logs.filter((log) =>
        log.line.includes('instagram-content.ledger-missing'),
      );
      expect(missing).toHaveLength(1);
      expect(missing[0].line).toContain(
        'migrations/20261230134017_social_media_posts.sql',
      );
    });

    it('tries a failed write again, and takes a lost answer’s row as written', async () => {
      const { service, table } = setup();
      table.errors = [{ message: 'fetch failed' }];
      table.lostAnswers = 1;

      const entry = await service.begin(WEEK_POST);

      expect(entry).not.toBeNull();
      expect(table.rows).toHaveLength(1);
    });

    it('gives up after three tries, and the publication goes ahead', async () => {
      const { service, table } = setup();
      table.errors = Array.from({ length: 3 }, () => ({ message: 'down' }));

      await expect(service.begin(WEEK_POST)).resolves.toBeNull();
      expect(logs).toContainEqual({
        level: 'error',
        line: expect.stringMatching(
          /instagram-content\.ledger-not-written .*"step":"begin"/,
        ),
      });
    });
  });

  describe('settle', () => {
    it("records a published post's media, and schedules a weekly one for removal", async () => {
      const { service, table } = setup();
      const entry = await service.begin(WEEK_POST);

      await service.settle(
        entry,
        {
          status: 'published',
          mediaId: '18121314686157336',
          permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
          accountId: '17841480074391437',
          containerId: 'carousel-1',
        },
        new Date('2026-12-28T17:19:30Z'),
      );

      expect(table.rows[0]).toMatchObject({
        publication_status: 'published',
        media_id: '18121314686157336',
        media_id_source: 'publish_response',
        permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
        published_at: '2026-12-28T17:19:30.000Z',
        account_id: '17841480074391437',
        container_id: 'carousel-1',
        removal_status: 'scheduled',
      });
    });

    it('never schedules a story for removal: Instagram removes it', async () => {
      const { service, table } = setup();
      const entry = await service.begin({
        ...WEEK_POST,
        content: storyContent('2026-12-28'),
        caption: null,
      });

      await service.settle(entry, {
        status: 'published',
        mediaId: 'story-1',
        permalink: null,
      });

      expect(table.rows[0]).toMatchObject({
        lifecycle: 'ephemeral',
        expires_at: null,
        publication_status: 'published',
        removal_status: 'none',
      });
    });

    it('records a failed post and one that may have gone out, with the container', async () => {
      const { service, table } = setup();
      const failed = await service.begin(WEEK_POST);
      const unclear = await service.begin(WEEK_POST);

      await service.settle(failed, {
        status: 'failed',
        error: 'Container ERROR',
      });
      await service.settle(unclear, {
        status: 'unknown',
        error: 'ECONNABORTED',
        accountId: '17841480074391437',
        containerId: 'carousel-2',
      });

      expect(table.rows).toEqual([
        expect.objectContaining({
          publication_status: 'failed',
          publication_error: 'Container ERROR',
          media_id: null,
        }),
        expect.objectContaining({
          publication_status: 'unknown',
          publication_error: 'ECONNABORTED',
          container_id: 'carousel-2',
          removal_status: 'none',
        }),
      ]);
    });

    it('keeps what the recovery found, rather than settling over it', async () => {
      const { service, table } = setup();
      const entry = await service.begin(WEEK_POST);
      Object.assign(table.rows[0], {
        publication_status: 'published',
        media_id: 'found',
        media_id_source: 'recovered',
      });

      await service.settle(entry, {
        status: 'published',
        mediaId: 'other',
        permalink: null,
      });

      expect(table.rows[0]).toMatchObject({
        media_id: 'found',
        media_id_source: 'recovered',
      });
      expect(logs).toContainEqual({
        level: 'warn',
        line: expect.stringContaining('instagram-content.row-not-settled'),
      });
    });

    it("logs Instagram's answer when it can't be written, so that the row can be put right", async () => {
      const { service, table } = setup();
      const entry = await service.begin(WEEK_POST);
      table.errors = Array.from({ length: 3 }, () => ({ message: 'down' }));

      await service.settle(entry, {
        status: 'published',
        mediaId: '18121314686157336',
        permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
      });

      expect(table.rows[0].publication_status).toBe('publishing');
      const line = logs.find((log) =>
        log.line.includes('instagram-content.ledger-not-written'),
      )?.line;
      expect(line).toContain('"step":"settle"');
      expect(line).toContain('"mediaId":"18121314686157336"');
    });

    it('does nothing without a row', async () => {
      const { service, table } = setup();

      await service.settle(null, { status: 'failed', error: 'x' });

      expect(table.rows).toEqual([]);
    });
  });

  describe('record', () => {
    it('records a reel that is up in one write', async () => {
      const { service, table } = setup();

      await service.record(
        { ...WEEK_POST, runKey: 'video:2026-12-28:instagram:1', videoId: null },
        {
          status: 'published',
          mediaId: 'reel-1',
          permalink: 'https://www.instagram.com/reel/abc/',
          source: 'recovered',
          publishedAt: new Date('2026-12-28T11:02:00Z'),
          containerId: 'container-1',
          recovery: { note: 'one reel matches', container: 'PUBLISHED' },
        },
      );

      expect(table.rows).toEqual([
        expect.objectContaining({
          publication_status: 'published',
          media_id: 'reel-1',
          media_id_source: 'recovered',
          published_at: '2026-12-28T11:02:00.000Z',
          container_id: 'container-1',
          removal_status: 'scheduled',
          recovery: { note: 'one reel matches', container: 'PUBLISHED' },
        }),
      ]);
    });

    it('refuses a media item another row has, and says so', async () => {
      const { service, table } = setup();
      const outcome = {
        status: 'published' as const,
        mediaId: 'reel-1',
        permalink: null,
        source: 'publish_response' as const,
        publishedAt: MONDAY,
      };

      await service.record(WEEK_POST, outcome);
      await service.record(WEEK_POST, outcome);

      expect(table.rows).toHaveLength(1);
      expect(logs).toContainEqual({
        level: 'error',
        line: expect.stringContaining('already has media reel-1'),
      });
    });

    it('records a reel that may be up, without a post', async () => {
      const { service, table } = setup();

      await service.record(WEEK_POST, {
        status: 'unknown',
        error: 'Published; the reel was not found on the account',
        containerId: 'container-1',
      });

      expect(table.rows[0]).toMatchObject({
        publication_status: 'unknown',
        media_id: null,
        container_id: 'container-1',
        removal_status: 'none',
      });
    });
  });

  describe('venue features', () => {
    it('keeps a dedupe key and the venue, and lists the keys of features that are or may be up', async () => {
      const { service, table } = setup();
      const feature = (key: string) => ({
        ...WEEK_POST,
        content: {
          contentType: 'venue_feature' as const,
          kind: null,
          campaignId: null,
          mediaFormat: 'image' as const,
          lifecycle: 'evergreen' as const,
          expiresAt: null,
          contentDate: '2027-01-05',
        },
        venue: { id: 'kptm' },
        dedupeKey: key,
      });

      const up = await service.begin(feature('venue:ig:kptm'));
      const failed = await service.begin(feature('venue:ig:bife'));
      await service.settle(failed, { status: 'failed', error: 'x' });
      await service.begin(WEEK_POST);

      expect(table.rows[0]).toMatchObject({
        dedupe_key: 'venue:ig:kptm',
        venue: { id: 'kptm' },
      });
      expect(up).not.toBeNull();
      await expect(service.activeDedupeKeys('venue_feature')).resolves.toEqual(
        new Set(['venue:ig:kptm']),
      );
    });
  });

  describe('reading and compare-and-set', () => {
    it('lists the open publications without a post, oldest first, under the attempts cap', async () => {
      const { service, table } = setup();
      for (const [status, started, attempts, media] of [
        ['unknown', '2026-12-28T17:00:00Z', 0, null],
        ['publishing', '2026-12-27T17:00:00Z', 1, null],
        ['unknown', '2026-12-26T17:00:00Z', 6, null],
        ['published', '2026-12-25T17:00:00Z', 0, 'm1'],
        ['failed', '2026-12-24T17:00:00Z', 0, null],
      ] as const) {
        table.rows.push({
          id: started,
          platform: 'instagram',
          publication_status: status,
          publish_started_at: started,
          recovery_attempts: attempts,
          media_id: media,
        });
      }

      const open = await service.openPublications(6);

      expect(open.map((post) => post.id)).toEqual([
        '2026-12-27T17:00:00Z',
        '2026-12-28T17:00:00Z',
      ]);
    });

    it('changes a row only while it is as expected', async () => {
      const { service, table } = setup();
      table.rows.push({
        id: 'row-1',
        publication_status: 'unknown',
        media_id: null,
        recovery_attempts: 2,
      });
      const expect2 = {
        publicationStatus: ['unknown' as const],
        mediaId: null,
        recoveryAttempts: 2,
      };

      await expect(
        service.update(
          'row-1',
          { ...expect2, recoveryAttempts: 1 },
          {
            recovery_attempts: 2,
          },
        ),
      ).resolves.toBe(false);
      await expect(
        service.update('row-1', expect2, { recovery_attempts: 3 }),
      ).resolves.toBe(true);
      await expect(service.hasMedia('m1')).resolves.toBe(false);
    });

    it('reads a row as the admin routes show it', async () => {
      const { service } = setup();
      const entry = await service.begin(WEEK_POST);

      await expect(service.get(entry!.id)).resolves.toMatchObject({
        id: entry!.id,
        contentType: 'weekly_post',
        lifecycle: 'weekly',
        expiresAt: '2027-01-04T05:00:00.000Z',
        publicationStatus: 'publishing',
        removalStatus: 'none',
        events: WEEK_POST.events,
      });
      await expect(service.list('publishing')).resolves.toHaveLength(1);
      await expect(service.list('published')).resolves.toEqual([]);
    });
  });
});
