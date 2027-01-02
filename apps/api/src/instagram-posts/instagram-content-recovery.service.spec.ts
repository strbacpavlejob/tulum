import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
  LedgerExpectation,
  LedgerPost,
  MediaAlreadyRecordedError,
} from './instagram-content-ledger.service';
import {
  InstagramContentRecoveryService,
  MAX_RECOVERY_ATTEMPTS,
} from './instagram-content-recovery.service';
import {
  AccountMedia,
  InstagramApiError,
  InstagramGraphService,
} from './instagram-graph.service';

// The week's post of 28 December began at 18:05 Belgrade; the recovery
// looks at 18:40, and again later.
const STARTED = '2026-12-28T17:05:00.000Z';
const AT_1840 = new Date('2026-12-28T17:40:00Z');
const AT_1940 = new Date('2026-12-28T18:40:00Z');
const CAPTION = 'This week in Belgrade 🎉';

function post(overrides: Partial<LedgerPost> = {}): LedgerPost {
  return {
    id: 'row-1',
    accountId: '17841480074391437',
    contentType: 'weekly_post',
    kind: 'week',
    campaignId: null,
    mediaFormat: 'carousel',
    lifecycle: 'weekly',
    contentDate: '2026-12-28',
    runKey: 'feed:2026-12-28:week:mjb1x2k',
    caption: CAPTION,
    itemCount: 10,
    events: [],
    videoId: null,
    publicationStatus: 'unknown',
    containerId: 'carousel-1',
    mediaId: null,
    mediaIdSource: null,
    permalink: null,
    publishStartedAt: STARTED,
    publishedAt: null,
    publicationError: 'ECONNABORTED',
    recovery: null,
    recoveryAttempts: 0,
    recoveryCheckedAt: null,
    expiresAt: '2027-01-04T05:00:00.000Z',
    removalStatus: 'none',
    removalMethod: null,
    removalAttempts: 0,
    nextRemovalAt: null,
    removalClaimToken: null,
    removalClaimedAt: null,
    removalError: null,
    removedAt: null,
    createdAt: STARTED,
    updatedAt: STARTED,
    ...overrides,
  };
}

function media(overrides: Partial<AccountMedia> = {}): AccountMedia {
  return {
    mediaId: '18121314686157336',
    timestamp: '2026-12-28T17:19:30+0000',
    permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
    mediaType: 'CAROUSEL_ALBUM',
    mediaProductType: 'FEED',
    caption: CAPTION,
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
  container = 'PUBLISHED',
  listed = [media()],
  items = 10,
  ledgerMissing = false,
}: {
  rows?: LedgerPost[];
  container?: string | Error;
  listed?: AccountMedia[];
  items?: number;
  ledgerMissing?: boolean;
} = {}) {
  const ledger = {
    rows,
    openPublications: jest.fn((maxAttempts: number) =>
      ledgerMissing
        ? Promise.reject(new ContentLedgerMissingError())
        : Promise.resolve(
            rows.filter(
              (row) =>
                ['publishing', 'unknown'].includes(row.publicationStatus) &&
                row.mediaId === null &&
                row.recoveryAttempts < maxAttempts,
            ),
          ),
    ),
    get: jest.fn((id: string) =>
      Promise.resolve(rows.find((row) => row.id === id) ?? null),
    ),
    hasMedia: jest.fn((mediaId: string) =>
      Promise.resolve(rows.some((row) => row.mediaId === mediaId)),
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
            (expect.recoveryAttempts === undefined ||
              candidate.recoveryAttempts === expect.recoveryAttempts),
        );
        if (!row) return Promise.resolve(false);
        if (
          typeof values.media_id === 'string' &&
          rows.some(
            (other) => other !== row && other.mediaId === values.media_id,
          )
        ) {
          return Promise.reject(new MediaAlreadyRecordedError(values.media_id));
        }
        apply(row, values);
        return Promise.resolve(true);
      },
    ),
  };
  const graph = {
    isConfigured: jest.fn(() => true),
    containerStatus: jest.fn(() =>
      container instanceof Error
        ? Promise.reject(container)
        : Promise.resolve({ statusCode: container, status: null }),
    ),
    recentMedia: jest.fn(() => Promise.resolve(listed)),
    childCount: jest.fn((mediaId: string) => {
      void mediaId;
      return Promise.resolve(items);
    }),
    mediaDetails: jest.fn((mediaId: string) => {
      const found = listed.find((item) => item.mediaId === mediaId);
      return found
        ? Promise.resolve({ ...found, username: 'tulum_app' })
        : Promise.reject(
            new InstagramApiError('Object does not exist', true, 100, 33),
          );
    }),
    accountProfile: jest.fn(() =>
      Promise.resolve({ id: '17841480074391437', username: 'tulum_app' }),
    ),
  };
  const service = new InstagramContentRecoveryService(
    ledger as unknown as InstagramContentLedgerService,
    graph as unknown as InstagramGraphService,
  );
  return { service, ledger, graph, rows };
}

describe('InstagramContentRecoveryService', () => {
  beforeEach(() => {
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('recover', () => {
    it('takes the post when the container was published and exactly one post matches it', async () => {
      const { service, rows, graph } = setup();

      const run = await service.recover(AT_1840);

      expect(run.outcomes).toEqual([
        {
          id: 'row-1',
          runKey: 'feed:2026-12-28:week:mjb1x2k',
          outcome: 'recovered',
        },
      ]);
      expect(rows[0]).toMatchObject({
        publicationStatus: 'published',
        mediaId: '18121314686157336',
        // Found by matching: on the manual list before any API removal.
        mediaIdSource: 'recovered',
        publishedAt: '2026-12-28T17:19:30.000Z',
        removalStatus: 'scheduled',
        recoveryAttempts: 1,
        recoveryCheckedAt: AT_1840.toISOString(),
        recovery: expect.objectContaining({ container: 'PUBLISHED' }),
      });
      expect(graph.childCount).toHaveBeenCalledWith('18121314686157336');
    });

    it('marks a publication failed when its container was never published', async () => {
      for (const container of ['FINISHED', 'EXPIRED', 'ERROR']) {
        const { service, rows, graph } = setup({ container });

        await expect(service.recover(AT_1840)).resolves.toMatchObject({
          outcomes: [expect.objectContaining({ outcome: 'not-published' })],
        });
        expect(rows[0]).toMatchObject({
          publicationStatus: 'failed',
          mediaId: null,
          publicationError: `media_publish didn't go through: the container is ${container}`,
        });
        expect(graph.recentMedia).not.toHaveBeenCalled();
      }
    });

    it('leaves it to a person when more than one post could be it', async () => {
      const { service, rows } = setup({
        listed: [media({ mediaId: 'a' }), media({ mediaId: 'b' })],
      });

      await expect(service.recover(AT_1840)).resolves.toMatchObject({
        outcomes: [expect.objectContaining({ outcome: 'needs-confirmation' })],
      });
      expect(rows[0]).toMatchObject({
        publicationStatus: 'unknown',
        mediaId: null,
        recovery: {
          note: expect.stringContaining('a person confirms'),
          container: 'PUBLISHED',
          candidates: [
            expect.objectContaining({ mediaId: 'a', captionMatches: true }),
            expect.objectContaining({ mediaId: 'b', captionMatches: true }),
          ],
        },
      });
    });

    it('leaves it to a person when the matching post has other items, or is another row’s', async () => {
      const otherItems = setup({ items: 9 });
      await otherItems.service.recover(AT_1840);
      expect(otherItems.rows[0]).toMatchObject({
        mediaId: null,
        recovery: expect.objectContaining({
          note: expect.stringContaining('has 9 items, not 10'),
        }),
      });

      const taken = setup({
        rows: [
          post(),
          post({
            id: 'row-0',
            publicationStatus: 'published',
            mediaId: '18121314686157336',
            mediaIdSource: 'publish_response',
          }),
        ],
      });
      await taken.service.recover(AT_1840);
      expect(taken.rows[0]).toMatchObject({
        mediaId: null,
        recovery: expect.objectContaining({
          note: expect.stringContaining('another row'),
        }),
      });
    });

    it('never takes a post for a run that stopped before its answer: without the container, a person confirms', async () => {
      const { service, rows, graph } = setup({
        rows: [post({ publicationStatus: 'publishing', containerId: null })],
      });

      await service.recover(AT_1940);

      expect(rows[0]).toMatchObject({
        publicationStatus: 'unknown',
        publicationError:
          "The run stopped before Instagram's answer was recorded",
        mediaId: null,
        recovery: {
          note: expect.stringContaining('still needs a person'),
          candidates: [expect.objectContaining({ captionMatches: true })],
        },
      });
      expect(graph.containerStatus).not.toHaveBeenCalled();
    });

    it('leaves a publication its run may still be publishing, and looks again only after an hour', async () => {
      const running = setup({
        rows: [post({ publicationStatus: 'publishing', containerId: null })],
      });
      await expect(running.service.recover(AT_1840)).resolves.toEqual({
        checked: 0,
        outcomes: [],
      });

      const looked = setup({
        container: 'IN_PROGRESS',
        rows: [
          post({
            recoveryAttempts: 1,
            recoveryCheckedAt: AT_1840.toISOString(),
          }),
        ],
      });
      await looked.service.recover(new Date('2026-12-28T18:00:00Z'));
      expect(looked.ledger.update).not.toHaveBeenCalled();
      await looked.service.recover(AT_1940);
      expect(looked.rows[0]).toMatchObject({
        publicationStatus: 'unknown',
        recoveryAttempts: 2,
        recovery: {
          note: 'The container is IN_PROGRESS',
          container: 'IN_PROGRESS',
        },
      });
    });

    it('waits when the container can’t be read', async () => {
      const { service, rows } = setup({ container: new Error('timeout') });

      await expect(service.recover(AT_1840)).resolves.toMatchObject({
        outcomes: [expect.objectContaining({ outcome: 'waiting' })],
      });
      expect(rows[0]).toMatchObject({
        publicationStatus: 'unknown',
        recoveryAttempts: 1,
        recovery: { note: expect.stringContaining("couldn't be read") },
      });
    });

    it('stops at a story: it went out, and stories aren’t in the account’s list', async () => {
      const { service, rows, graph } = setup({
        rows: [
          post({
            contentType: 'story',
            mediaFormat: 'story',
            lifecycle: 'ephemeral',
            expiresAt: null,
            caption: null,
          }),
        ],
      });

      await service.recover(AT_1840);

      expect(rows[0]).toMatchObject({
        publicationStatus: 'unknown',
        recoveryAttempts: MAX_RECOVERY_ATTEMPTS,
        recovery: expect.objectContaining({ container: 'PUBLISHED' }),
      });
      expect(graph.recentMedia).not.toHaveBeenCalled();
    });

    it("reads the account's posts once a run", async () => {
      const { service, graph } = setup({
        rows: [post(), post({ id: 'row-2', containerId: 'carousel-2' })],
        listed: [media({ mediaId: 'a' }), media({ mediaId: 'b' })],
      });

      await service.recover(AT_1840);

      expect(graph.recentMedia).toHaveBeenCalledTimes(1);
    });

    it("does nothing without Instagram's token or the ledger", async () => {
      const unconfigured = setup();
      unconfigured.graph.isConfigured.mockReturnValue(false);
      await expect(
        unconfigured.service.recover(AT_1840),
      ).resolves.toMatchObject({ skipped: 'not-configured' });

      const missing = setup({ ledgerMissing: true });
      await expect(missing.service.recover(AT_1840)).resolves.toMatchObject({
        skipped: 'ledger-missing',
      });
    });
  });

  describe("a person's confirmation", () => {
    it("records the post a person names, once Instagram shows it's the account's", async () => {
      const { service, rows } = setup({
        listed: [media({ mediaId: 'a' }), media({ mediaId: 'b' })],
      });

      const confirmed = await service.confirmMedia('row-1', 'b', AT_1940);

      expect(confirmed).toMatchObject({
        publicationStatus: 'published',
        mediaId: 'b',
        mediaIdSource: 'confirmed',
        removalStatus: 'scheduled',
      });
      expect(rows[0].recovery?.note).toContain('confirmed by a person');
    });

    it('replaces a recovered post with the one a person names', async () => {
      const { service, rows } = setup({
        rows: [
          post({
            publicationStatus: 'published',
            mediaId: 'a',
            mediaIdSource: 'recovered',
            removalStatus: 'manual',
          }),
        ],
        listed: [media({ mediaId: 'a' }), media({ mediaId: 'b' })],
      });

      await service.confirmMedia('row-1', 'b', AT_1940);

      expect(rows[0]).toMatchObject({
        mediaId: 'b',
        mediaIdSource: 'confirmed',
        // It keeps its place in the removal.
        removalStatus: 'manual',
      });
    });

    it("refuses a post that isn't the account's, of another kind, or older than the publication", async () => {
      const { service, graph } = setup({
        listed: [
          media({
            mediaId: 'reel',
            mediaType: 'VIDEO',
            mediaProductType: 'REELS',
          }),
          media({ mediaId: 'older', timestamp: '2026-12-27T17:19:30+0000' }),
          media({ mediaId: 'theirs' }),
        ],
      });
      graph.mediaDetails.mockImplementationOnce(() =>
        Promise.reject(
          new InstagramApiError('Unsupported get request', true, 100),
        ),
      );

      await expect(
        service.confirmMedia('row-1', 'someone-elses', AT_1940),
      ).rejects.toMatchObject({ reason: 'invalid' });
      await expect(
        service.confirmMedia('row-1', 'reel', AT_1940),
      ).rejects.toMatchObject({
        reason: 'invalid',
        message: expect.stringContaining('not a carousel'),
      });
      await expect(
        service.confirmMedia('row-1', 'older', AT_1940),
      ).rejects.toMatchObject({
        reason: 'invalid',
        message: expect.stringContaining('before the publication started'),
      });
      graph.mediaDetails.mockImplementationOnce(() =>
        Promise.resolve({
          ...media({ mediaId: 'theirs' }),
          username: 'kptm.bar',
        }),
      );
      await expect(
        service.confirmMedia('row-1', 'theirs', AT_1940),
      ).rejects.toMatchObject({
        reason: 'invalid',
        message: "Post theirs is @kptm.bar's, not @tulum_app's",
      });
    });

    it("refuses to change a post whose media Instagram's answer gave, or one another row has", async () => {
      const { service } = setup({
        rows: [
          post({
            publicationStatus: 'published',
            mediaId: 'a',
            mediaIdSource: 'publish_response',
          }),
          post({ id: 'row-2' }),
        ],
        listed: [media({ mediaId: 'a' }), media({ mediaId: 'b' })],
      });

      await expect(
        service.confirmMedia('row-1', 'b', AT_1940),
      ).rejects.toMatchObject({ reason: 'conflict' });
      await expect(
        service.confirmMedia('row-2', 'a', AT_1940),
      ).rejects.toMatchObject({
        reason: 'conflict',
        message: 'Another post in the ledger has media a',
      });
      await expect(
        service.confirmMedia('nope', 'a', AT_1940),
      ).rejects.toMatchObject({ reason: 'not-found' });
    });

    it('marks an unclear publication failed when a person finds nothing went out', async () => {
      const { service, rows } = setup({
        rows: [
          post(),
          post({
            id: 'row-2',
            publicationStatus: 'published',
            mediaId: 'a',
            mediaIdSource: 'publish_response',
          }),
        ],
      });

      await expect(
        service.markNotPublished('row-1', AT_1940),
      ).resolves.toMatchObject({
        publicationStatus: 'failed',
        publicationError: 'A person checked the account: nothing went out',
      });
      expect(rows[0].mediaId).toBeNull();
      await expect(
        service.markNotPublished('row-2', AT_1940),
      ).rejects.toMatchObject({
        reason: 'conflict',
      });
    });
  });
});
