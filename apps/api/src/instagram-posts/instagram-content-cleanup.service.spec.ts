import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { InstagramContentCleanupService } from './instagram-content-cleanup.service';
import {
  InstagramContentLedgerService,
  LedgerExpectation,
  LedgerPost,
  RemovalStatus,
} from './instagram-content-ledger.service';
import {
  AccountMedia,
  InstagramApiError,
  InstagramGraphService,
} from './instagram-graph.service';

// Monday 4 January 2027, 07:00 Belgrade: the week of 28 December expired
// at 06:00.
const NOW = new Date('2027-01-04T06:00:00Z');
const ACCOUNT = '17841480074391437';
const ENV_KEYS = [
  'INSTAGRAM_CLEANUP_ENABLED',
  'INSTAGRAM_CLEANUP_METHOD',
  'INSTAGRAM_CLEANUP_MAX_PER_RUN',
  'INSTAGRAM_CLEANUP_MAX_ATTEMPTS',
  'INSTAGRAM_USER_ID',
];

function post(overrides: Partial<LedgerPost> = {}): LedgerPost {
  return {
    id: 'row-1',
    accountId: ACCOUNT,
    contentType: 'weekly_post',
    kind: 'week',
    campaignId: null,
    mediaFormat: 'carousel',
    lifecycle: 'weekly',
    contentDate: '2026-12-28',
    runKey: 'feed:2026-12-28:week:mjb1x2k',
    caption: 'This week',
    itemCount: 10,
    events: [],
    videoId: null,
    publicationStatus: 'published',
    containerId: 'carousel-1',
    mediaId: '18121314686157336',
    mediaIdSource: 'publish_response',
    permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
    publishStartedAt: '2026-12-28T17:05:00.000Z',
    publishedAt: '2026-12-28T17:19:30.000Z',
    publicationError: null,
    recovery: null,
    recoveryAttempts: 0,
    recoveryCheckedAt: null,
    expiresAt: '2027-01-04T05:00:00.000Z',
    removalStatus: 'scheduled',
    removalMethod: null,
    removalAttempts: 0,
    nextRemovalAt: null,
    removalClaimToken: null,
    removalClaimedAt: null,
    removalError: null,
    removedAt: null,
    createdAt: '2026-12-28T17:05:00.000Z',
    updatedAt: '2026-12-28T17:19:30.000Z',
    ...overrides,
  };
}

/* Column names to the records' field names. */
function apply(target: LedgerPost, values: Record<string, unknown>): void {
  for (const [column, value] of Object.entries(values)) {
    const field = column.replace(/_([a-z])/g, (_, c: string) =>
      c.toUpperCase(),
    );
    (target as unknown as Record<string, unknown>)[field] = value;
  }
}

function setup({
  rows = [post()],
  owner = 'tulum_app',
  deleteError = null as Error | null,
  readError = null as Error | null,
  canDelete = true,
}: {
  rows?: LedgerPost[];
  owner?: string;
  deleteError?: Error | null;
  readError?: Error | null;
  canDelete?: boolean;
} = {}) {
  const ledger = {
    rows,
    dueRemovals: jest.fn((now: Date, limit: number) =>
      Promise.resolve(
        rows
          .filter(
            (row) =>
              row.removalStatus === 'scheduled' &&
              row.expiresAt !== null &&
              Date.parse(row.expiresAt) <= now.getTime(),
          )
          .sort((a, b) => (a.expiresAt ?? '').localeCompare(b.expiresAt ?? ''))
          .slice(0, limit),
      ),
    ),
    staleRemovals: jest.fn((before: Date) =>
      Promise.resolve(
        rows.filter(
          (row) =>
            row.removalStatus === 'removing' &&
            Date.parse(row.removalClaimedAt ?? '') < before.getTime(),
        ),
      ),
    ),
    list: jest.fn(
      (status?: string, limit?: number, removal?: RemovalStatus) => {
        void status;
        void limit;
        return Promise.resolve(
          rows.filter((row) => !removal || row.removalStatus === removal),
        );
      },
    ),
    get: jest.fn((id: string) =>
      Promise.resolve(rows.find((row) => row.id === id) ?? null),
    ),
    update: jest.fn(
      (
        id: string,
        expect: LedgerExpectation,
        values: Record<string, unknown>,
      ) => {
        const row = rows.find(
          (candidate) =>
            candidate.id === id &&
            expect.publicationStatus.includes(candidate.publicationStatus) &&
            candidate.mediaId === expect.mediaId &&
            (!expect.removalStatus ||
              expect.removalStatus.includes(candidate.removalStatus)) &&
            (expect.removalClaimToken === undefined ||
              candidate.removalClaimToken === expect.removalClaimToken),
        );
        if (!row) return Promise.resolve(false);
        apply(row, values);
        return Promise.resolve(true);
      },
    ),
  };
  const graph = {
    canDelete: jest.fn(() => canDelete),
    accountProfile: jest.fn(() =>
      Promise.resolve({ id: ACCOUNT, username: 'tulum_app' }),
    ),
    mediaDetails: jest.fn((mediaId: string) =>
      readError
        ? Promise.reject(readError)
        : Promise.resolve<AccountMedia & { username: string | null }>({
            mediaId,
            timestamp: '2026-12-28T17:19:30+0000',
            permalink: null,
            mediaType: 'CAROUSEL_ALBUM',
            mediaProductType: 'FEED',
            username: owner,
          }),
    ),
    deleteMedia: jest.fn((mediaId: string) => {
      void mediaId;
      return deleteError ? Promise.reject(deleteError) : Promise.resolve();
    }),
  };
  const redis = new Map<string, unknown>();
  const redisService = {
    setIfAbsent: jest.fn((key: string, value: unknown, ttl?: number) => {
      void ttl;
      if (redis.has(key)) return Promise.resolve<boolean | null>(false);
      redis.set(key, value);
      return Promise.resolve(true);
    }),
  };
  const service = new InstagramContentCleanupService(
    ledger as unknown as InstagramContentLedgerService,
    graph as unknown as InstagramGraphService,
    redisService as unknown as RedisService,
  );
  return { service, ledger, graph, redis, redisService, rows };
}

describe('InstagramContentCleanupService', () => {
  beforeEach(() => {
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
    process.env.INSTAGRAM_CLEANUP_ENABLED = 'true';
    process.env.INSTAGRAM_USER_ID = ACCOUNT;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  describe('a scheduled run', () => {
    it('does nothing while the cleanup is off', async () => {
      delete process.env.INSTAGRAM_CLEANUP_ENABLED;
      const { service, ledger, redisService } = setup();

      await expect(service.runIfDue(NOW)).resolves.toBeNull();
      expect(redisService.setIfAbsent).not.toHaveBeenCalled();
      expect(ledger.dueRemovals).not.toHaveBeenCalled();
    });

    it('runs once an interval, and not without Redis', async () => {
      const { service, redisService } = setup();

      await expect(service.runIfDue(NOW)).resolves.not.toBeNull();
      await expect(service.runIfDue(NOW)).resolves.toBeNull();
      expect(redisService.setIfAbsent).toHaveBeenCalledWith(
        'instagram-content:cleanup-run',
        expect.anything(),
        3600,
      );

      const down = setup();
      down.redisService.setIfAbsent.mockResolvedValue(null);
      await expect(down.service.runIfDue(NOW)).resolves.toBeNull();
      expect(down.ledger.dueRemovals).not.toHaveBeenCalled();
    });
  });

  describe('the manual list, by default', () => {
    it('lists the expired post for a person, and deletes nothing', async () => {
      const { service, rows, graph } = setup({
        rows: [
          post(),
          post({ id: 'not-yet', expiresAt: '2027-01-11T05:00:00.000Z' }),
        ],
      });

      const run = await service.run(NOW);

      expect(run.outcomes).toEqual([
        expect.objectContaining({ id: 'row-1', outcome: 'manual' }),
      ]);
      expect(rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalError: expect.stringContaining(
          'INSTAGRAM_CLEANUP_METHOD is manual',
        ),
      });
      expect(rows[1].removalStatus).toBe('scheduled');
      expect(graph.deleteMedia).not.toHaveBeenCalled();
    });

    it("takes the night's reel down the morning after, and keeps a week's reel until Monday", async () => {
      process.env.INSTAGRAM_CLEANUP_METHOD = 'api';
      const reel = {
        contentType: 'reel' as const,
        mediaFormat: 'reel' as const,
        containerId: 'container-1',
        mediaId: '18000000000000001',
        permalink: 'https://www.instagram.com/reel/abc/',
      };
      const { service, rows, graph } = setup({
        rows: [
          post({
            ...reel,
            id: 'tonight',
            kind: 'tonight',
            lifecycle: 'daily',
            contentDate: '2027-01-02',
            runKey: 'video:2027-01-02:instagram:1',
            expiresAt: '2027-01-03T11:00:00.000Z',
          }),
          post({
            ...reel,
            id: 'week',
            kind: 'week',
            contentDate: '2027-01-04',
            mediaId: '18000000000000002',
            runKey: 'video:2027-01-04:instagram:1',
            expiresAt: '2027-01-11T05:00:00.000Z',
          }),
        ],
      });

      const run = await service.run(NOW);

      expect(run.outcomes).toEqual([
        expect.objectContaining({ id: 'tonight', outcome: 'removed' }),
      ]);
      expect(graph.deleteMedia).toHaveBeenCalledWith('18000000000000001');
      expect(rows[1].removalStatus).toBe('scheduled');
    });

    it('puts a post published on another account on the list', async () => {
      process.env.INSTAGRAM_CLEANUP_METHOD = 'api';
      const { service, rows, graph } = setup({
        rows: [post({ accountId: '999' })],
      });

      await service.run(NOW);

      expect(rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalError: `Published on account 999, not ${ACCOUNT}`,
      });
      expect(graph.deleteMedia).not.toHaveBeenCalled();
    });
  });

  describe('deleting through the API', () => {
    beforeEach(() => {
      process.env.INSTAGRAM_CLEANUP_METHOD = 'api';
    });

    it("deletes an expired post Instagram's answer named, once it is still the account's", async () => {
      const { service, rows, graph } = setup();

      const run = await service.run(NOW);

      expect(run.outcomes).toEqual([
        expect.objectContaining({ id: 'row-1', outcome: 'removed' }),
      ]);
      expect(graph.mediaDetails).toHaveBeenCalledWith('18121314686157336');
      expect(graph.deleteMedia).toHaveBeenCalledWith('18121314686157336');
      expect(rows[0]).toMatchObject({
        removalStatus: 'removed',
        removalMethod: 'api',
        removalAttempts: 1,
        removalClaimToken: null,
        removalClaimedAt: null,
        removedAt: expect.any(String),
      });
    });

    it('never deletes a media ID only matching found, nor without the delete token', async () => {
      const recovered = setup({
        rows: [post({ mediaIdSource: 'recovered' })],
      });
      await recovered.service.run(NOW);
      expect(recovered.rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalError: expect.stringContaining('found by matching'),
      });
      expect(recovered.graph.deleteMedia).not.toHaveBeenCalled();

      const tokenless = setup({ canDelete: false });
      await tokenless.service.run(NOW);
      expect(tokenless.rows[0].removalError).toBe(
        'INSTAGRAM_DELETE_ACCESS_TOKEN is not set',
      );
      expect(tokenless.graph.deleteMedia).not.toHaveBeenCalled();
    });

    it("lists a post that is someone else's, or that Tulum's token can't read", async () => {
      const theirs = setup({ owner: 'kptm.bar' });
      await theirs.service.run(NOW);
      expect(theirs.rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalError: expect.stringContaining("@kptm.bar's"),
      });
      expect(theirs.graph.deleteMedia).not.toHaveBeenCalled();

      const unreadable = setup({
        readError: new InstagramApiError(
          'Object does not exist',
          true,
          100,
          33,
        ),
      });
      await unreadable.service.run(NOW);
      expect(unreadable.rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalError: expect.stringContaining('may be gone already'),
      });
      expect(unreadable.graph.deleteMedia).not.toHaveBeenCalled();
    });

    it('tries a rate-limited deletion again 30 minutes later, then deletes it', async () => {
      const { service, rows, graph } = setup({
        deleteError: new InstagramApiError('Too many calls', true, 4),
      });

      await expect(service.run(NOW)).resolves.toMatchObject({
        outcomes: [expect.objectContaining({ outcome: 'retrying' })],
      });
      expect(rows[0]).toMatchObject({
        removalStatus: 'scheduled',
        removalAttempts: 1,
        nextRemovalAt: '2027-01-04T06:30:00.000Z',
        removalClaimToken: null,
      });

      await expect(
        service.run(new Date('2027-01-04T06:20:00Z')),
      ).resolves.toEqual({ outcomes: [] });
      graph.deleteMedia.mockResolvedValue(undefined);
      await service.run(new Date('2027-01-04T06:30:00Z'));
      expect(rows[0]).toMatchObject({
        removalStatus: 'removed',
        removalAttempts: 2,
      });
    });

    it('puts a post on the list after its last try, or when Instagram refuses it', async () => {
      process.env.INSTAGRAM_CLEANUP_MAX_ATTEMPTS = '1';
      const last = setup({
        deleteError: new InstagramApiError('Server error', false),
      });
      await last.service.run(NOW);
      expect(last.rows[0].removalStatus).toBe('manual');

      delete process.env.INSTAGRAM_CLEANUP_MAX_ATTEMPTS;
      const unsupported = setup({
        deleteError: new InstagramApiError(
          'Media Type Not Supported',
          true,
          -1,
          2207073,
        ),
      });
      await unsupported.service.run(NOW);
      expect(unsupported.rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalError: expect.stringContaining("can't delete this kind"),
      });
    });

    it('stops the run when the delete token fails, leaving the rest as they were', async () => {
      const { service, rows, graph } = setup({
        rows: [
          post(),
          post({
            id: 'row-2',
            mediaId: 'm2',
            expiresAt: '2027-01-04T05:00:01.000Z',
          }),
        ],
        deleteError: new InstagramApiError('Session expired', true, 190, 463),
      });

      const run = await service.run(NOW);

      expect(run.stopped).toContain('INSTAGRAM_DELETE_ACCESS_TOKEN');
      expect(graph.deleteMedia).toHaveBeenCalledTimes(1);
      expect(rows[0]).toMatchObject({
        removalStatus: 'scheduled',
        nextRemovalAt: '2027-01-04T06:30:00.000Z',
      });
      expect(rows[1]).toMatchObject({
        removalStatus: 'scheduled',
        removalAttempts: 0,
      });
    });

    it('takes at most INSTAGRAM_CLEANUP_MAX_PER_RUN posts a run', async () => {
      const { service, graph } = setup({
        rows: ['a', 'b', 'c', 'd'].map((id) =>
          post({ id, mediaId: `media-${id}` }),
        ),
      });

      await service.run(NOW);

      expect(graph.deleteMedia).toHaveBeenCalledTimes(3);
    });

    it('lists a deletion a stopped run left unfinished, for a person to check', async () => {
      const { service, rows, graph } = setup({
        rows: [
          post({
            removalStatus: 'removing',
            removalClaimToken: 'claim-1',
            removalClaimedAt: '2027-01-04T05:30:00.000Z',
            removalAttempts: 1,
          }),
        ],
      });

      await service.run(NOW);

      expect(rows[0]).toMatchObject({
        removalStatus: 'manual',
        removalClaimToken: null,
        removalError: expect.stringContaining('check whether it is still up'),
      });
      expect(graph.deleteMedia).not.toHaveBeenCalled();
    });
  });

  describe("a person's calls", () => {
    it('deletes one post by hand, only with its media ID repeated', async () => {
      delete process.env.INSTAGRAM_CLEANUP_ENABLED;
      const { service, rows, graph } = setup({
        rows: [post({ expiresAt: '2027-01-11T05:00:00.000Z' })],
      });

      await expect(
        service.deleteOne('row-1', 'other', NOW),
      ).rejects.toMatchObject({ reason: 'invalid' });
      expect(graph.deleteMedia).not.toHaveBeenCalled();

      await expect(
        service.deleteOne('row-1', '18121314686157336', NOW),
      ).resolves.toMatchObject({
        removalStatus: 'removed',
        removalMethod: 'api',
      });
      expect(rows[0].removedAt).not.toBeNull();
    });

    it('refuses to delete a recovered ID, without the token, or a lasting post', async () => {
      const recovered = setup({ rows: [post({ mediaIdSource: 'recovered' })] });
      await expect(
        recovered.service.deleteOne('row-1', '18121314686157336', NOW),
      ).rejects.toMatchObject({ reason: 'invalid' });

      const tokenless = setup({ canDelete: false });
      await expect(
        tokenless.service.deleteOne('row-1', '18121314686157336', NOW),
      ).rejects.toMatchObject({
        message: 'INSTAGRAM_DELETE_ACCESS_TOKEN is not set',
      });

      const story = setup({
        rows: [
          post({
            lifecycle: 'ephemeral',
            expiresAt: null,
            removalStatus: 'none',
          }),
        ],
      });
      await expect(
        story.service.deleteOne('row-1', '18121314686157336', NOW),
      ).rejects.toMatchObject({ reason: 'invalid' });
      expect(story.graph.deleteMedia).not.toHaveBeenCalled();
    });

    it('records a post archived by hand, or kept up', async () => {
      const { service, rows } = setup({
        rows: [
          post({ removalStatus: 'manual' }),
          post({ id: 'row-2', mediaId: 'm2' }),
        ],
      });

      await expect(service.markRemoved('row-1', NOW)).resolves.toMatchObject({
        removalStatus: 'removed',
        removalMethod: 'manual',
        removedAt: NOW.toISOString(),
      });
      await expect(service.keep('row-2')).resolves.toMatchObject({
        removalStatus: 'kept',
      });
      await expect(service.keep('row-1')).rejects.toMatchObject({
        reason: 'conflict',
      });
      expect(rows.map((row) => row.removalStatus)).toEqual(['removed', 'kept']);
    });
  });

  it('plans a run without changing anything', async () => {
    process.env.INSTAGRAM_CLEANUP_METHOD = 'api';
    const { service, ledger, graph } = setup({
      rows: [
        post(),
        post({ id: 'row-2', mediaId: 'm2', mediaIdSource: 'recovered' }),
        post({
          id: 'row-3',
          mediaId: 'm3',
          nextRemovalAt: '2027-01-04T07:00:00.000Z',
        }),
      ],
    });

    const plan = await service.plan(NOW);

    expect(plan.settings).toMatchObject({
      enabled: true,
      method: 'api',
      deleteToken: true,
      instagramEnabled: true,
    });
    expect(plan.due.map(({ id, action }) => [id, action])).toEqual([
      ['row-1', 'delete'],
      ['row-2', 'manual'],
      ['row-3', 'wait'],
    ]);
    expect(ledger.update).not.toHaveBeenCalled();
    expect(graph.deleteMedia).not.toHaveBeenCalled();
  });
});
