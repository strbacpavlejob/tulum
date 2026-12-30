import { describe, expect, it } from '@jest/globals';
import {
  feedEntries,
  FeedRow,
  loggedEntries,
  loggedPosts,
  MediaSnapshot,
  mergeSnapshot,
  reelEntries,
  snapshotReport,
} from './instagram-media-snapshot';

const TODAY = '2026-12-30';

function feedRow(overrides: Partial<FeedRow> = {}): FeedRow {
  return {
    media_id: '18121314686157336',
    permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
    run_key: 'feed:2026-12-28:week:mjb1x2k',
    published_at: '2026-12-28 17:19:30.955+00',
    created_at: '2026-12-28 17:05:00+00',
    ...overrides,
  };
}

describe('the media snapshot', () => {
  it('keeps one entry per carousel, with the expiry the ledger would give it', () => {
    const entries = feedEntries(
      [
        feedRow(),
        feedRow({ published_at: '2026-12-28 17:19:31+00', permalink: null }),
        feedRow({
          media_id: '18009318954039689',
          permalink: 'https://www.instagram.com/p/Dhix542DfjA/',
          run_key: 'feed:new-year:2026-12-29T20:00:mjc9a1b',
          published_at: '2026-12-29 19:01:10.983+00',
        }),
        // A run key no job makes.
        feedRow({ media_id: 'odd', run_key: 'feed:something-else' }),
      ],
      TODAY,
    );

    expect(entries).toEqual([
      {
        mediaId: '18121314686157336',
        permalink: 'https://www.instagram.com/p/DhgBeNJkf2G/',
        contentType: 'weekly_post',
        kind: 'week',
        runKey: 'feed:2026-12-28:week:mjb1x2k',
        publishedAt: '2026-12-28T17:19:30.955Z',
        lifecycle: 'weekly',
        expiresAt: '2027-01-04T05:00:00.000Z',
        eventRows: 2,
        source: 'social_media_publications',
        firstSeen: TODAY,
      },
      expect.objectContaining({
        mediaId: '18009318954039689',
        contentType: 'campaign_post',
        kind: 'new-year 2026-12-29T20:00',
        lifecycle: 'seasonal',
        expiresAt: '2027-01-02T05:00:00.000Z',
        eventRows: 1,
      }),
    ]);
  });

  it('gives a reel the expiry of its theme', () => {
    const entries = reelEntries(
      [
        {
          media_id: '18150925558575205',
          permalink: 'https://www.instagram.com/reel/Dgcd_jcAeTy/',
          published_at: '2026-12-02 11:40:00.016+00',
          created_at: '2026-12-02 08:00:00+00',
          social_media_videos: {
            video_key: 'video:2026-12-02',
            theme: 'food',
            video_date: '2026-12-02',
          },
        },
        {
          media_id: '18106334591646189',
          permalink: null,
          published_at: '2026-12-05 11:00:00.005+00',
          created_at: '2026-12-05 08:00:00+00',
          social_media_videos: {
            video_key: 'video:2026-12-05',
            theme: 'tonight',
            video_date: '2026-12-05',
          },
        },
        {
          media_id: 'no-video',
          permalink: null,
          published_at: null,
          created_at: '2026-12-05 08:00:00+00',
          social_media_videos: null,
        },
      ],
      TODAY,
    );

    expect(entries).toEqual([
      expect.objectContaining({
        mediaId: '18150925558575205',
        contentType: 'reel',
        kind: 'food',
        runKey: 'video:2026-12-02:instagram',
        lifecycle: 'weekly',
        expiresAt: '2026-12-07T05:00:00.000Z',
        source: 'social_media_video_publications',
      }),
      expect.objectContaining({
        mediaId: '18106334591646189',
        lifecycle: 'daily',
        expiresAt: '2026-12-06T11:00:00.000Z',
      }),
    ]);
  });

  it('finds the New Year carousels a Railway log export names, and only published ones', () => {
    const log = [
      JSON.stringify({
        timestamp: '2026-12-31T11:16:08.002Z',
        message:
          'instagram-new-year.published {"format":"post","slot":"2026-12-31T12:00","status":"published","events":5,"mediaId":"18000000000000001","permalink":"https://www.instagram.com/p/x/"}',
      }),
      '[Nest] 1  - 01/01/2027, 1:16:00 PM     LOG [InstagramNewYearService] instagram-new-year.published {"format":"post","slot":"2027-01-01T13:00","status":"published","mediaId":"18000000000000002"}',
      'instagram-new-year.published {"format":"story","slot":"2026-12-31T13:00","status":"published","events":2}',
      'instagram-new-year.published {"format":"post","slot":"2026-12-30T20:00","status":"unknown","error":"ECONNABORTED"}',
      'not json at all',
    ].join('\n');

    const posts = loggedPosts(log);

    expect(posts).toEqual([
      {
        mediaId: '18000000000000001',
        permalink: 'https://www.instagram.com/p/x/',
        slot: '2026-12-31T12:00',
        at: '2026-12-31T11:16:08.002Z',
      },
      {
        mediaId: '18000000000000002',
        permalink: null,
        slot: '2027-01-01T13:00',
        at: '',
      },
    ]);
    // Without the log's time, the slot's.
    expect(loggedEntries(posts, '2027-01-02')).toEqual([
      expect.objectContaining({
        mediaId: '18000000000000001',
        contentType: 'campaign_post',
        publishedAt: '2026-12-31T11:16:08.002Z',
        expiresAt: '2027-01-02T05:00:00.000Z',
        source: 'railway-logs',
      }),
      expect.objectContaining({
        mediaId: '18000000000000002',
        publishedAt: '2027-01-01T12:00:00.000Z',
        expiresAt: '2027-01-02T05:00:00.000Z',
      }),
    ]);
  });

  it('adds what is new and never drops an entry the history has lost', () => {
    const [week, newYear] = feedEntries(
      [
        feedRow(),
        feedRow({
          media_id: '18009318954039689',
          run_key: 'feed:new-year:2026-12-29T20:00:mjc9a1b',
          published_at: '2026-12-29 19:01:10.983+00',
        }),
      ],
      TODAY,
    );
    const first = mergeSnapshot(null, [newYear], TODAY);
    expect(first.added).toEqual([newYear]);

    // On 2 January the history has lost the New Year row and gained nothing
    // but the week post.
    const later = mergeSnapshot(
      first.snapshot,
      [{ ...week, firstSeen: '2027-01-02' }],
      '2027-01-02',
    );

    expect(later.added.map((entry) => entry.mediaId)).toEqual([week.mediaId]);
    expect(later.snapshot.media.map((entry) => entry.mediaId)).toEqual([
      week.mediaId,
      newYear.mediaId,
    ]);
    expect(later.snapshot.snapshots).toEqual([TODAY, '2027-01-02']);
    expect(
      mergeSnapshot(later.snapshot, [newYear], '2027-01-02').added,
    ).toEqual([]);
  });

  it('reports which posts to archive by hand now, and which wait', () => {
    const snapshot: MediaSnapshot = mergeSnapshot(
      null,
      feedEntries(
        [
          feedRow(),
          feedRow({
            media_id: '18009318954039689',
            permalink: null,
            run_key: 'feed:new-year:2026-12-29T20:00:mjc9a1b',
            published_at: '2026-12-29 19:01:10.983+00',
          }),
        ],
        TODAY,
      ),
      TODAY,
    ).snapshot;

    const report = snapshotReport(snapshot, new Date('2027-01-03T09:00:00Z'));

    expect(report).toContain('# Instagram posts from before the ledger');
    expect(report).toContain('1 weekly post,');
    expect(report).toContain(
      '| 2026-12-28 18:19 | Week post | 2027-01-04 06:00 | wait | [open](https://www.instagram.com/p/DhgBeNJkf2G/) | `18121314686157336` |',
    );
    expect(report).toContain(
      '| 2026-12-29 20:01 | New Year carousel (2026-12-29T20:00) | 2027-01-02 06:00 | archive | no link | `18009318954039689` |',
    );
    expect(report).toContain('Nothing removes these automatically');
  });
});
