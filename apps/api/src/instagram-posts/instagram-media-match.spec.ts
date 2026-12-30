import { describe, expect, it } from '@jest/globals';
import { AccountMedia } from './instagram-graph.service';
import {
  ExpectedMedia,
  mediaCandidates,
  uniqueMatch,
} from './instagram-media-match';

const CAPTION = 'This week in Belgrade 🎉\n\nKPTM · Tue 20:00\n\n#beograd';

// A carousel whose attempt started at 18:05 Belgrade on 28 December.
const EXPECTED: ExpectedMedia = {
  format: 'carousel',
  caption: CAPTION,
  since: new Date('2026-12-28T17:05:00Z'),
  until: new Date('2026-12-28T18:05:00Z'),
};

function post(overrides: Partial<AccountMedia> = {}): AccountMedia {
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

describe('matching a publication to its post', () => {
  it('takes the one post of its kind, in its window, with its exact caption', () => {
    const candidates = mediaCandidates([post()], EXPECTED);

    expect(candidates).toEqual([{ ...post(), captionMatches: true }]);
    expect(uniqueMatch(candidates)?.mediaId).toBe('18121314686157336');
  });

  it('allows for line endings and the ends’ whitespace, and a minute of clock skew', () => {
    const candidates = mediaCandidates(
      [
        post({
          caption: `  ${CAPTION.replace(/\n/g, '\r\n')}\n`,
          timestamp: '2026-12-28T17:04:30+0000',
        }),
      ],
      EXPECTED,
    );

    expect(uniqueMatch(candidates)).not.toBeNull();
  });

  it('leaves out posts of another kind, or outside the window', () => {
    const candidates = mediaCandidates(
      [
        post({
          mediaId: 'reel',
          mediaType: 'VIDEO',
          mediaProductType: 'REELS',
        }),
        post({ mediaId: 'image', mediaType: 'IMAGE' }),
        post({ mediaId: 'before', timestamp: '2026-12-28T17:03:00+0000' }),
        post({ mediaId: 'after', timestamp: '2026-12-28T18:07:00+0000' }),
        post({ mediaId: 'no-time', timestamp: null }),
      ],
      EXPECTED,
    );

    expect(candidates).toEqual([]);
  });

  it('never takes a post on its caption or time alone: another caption is no match', () => {
    const candidates = mediaCandidates(
      [post({ caption: `${CAPTION} edited` })],
      EXPECTED,
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0].captionMatches).toBe(false);
    expect(uniqueMatch(candidates)).toBeNull();
  });

  it('leaves it to a person when two posts match, or one can’t be read', () => {
    const twice = mediaCandidates(
      [post({ mediaId: 'a' }), post({ mediaId: 'b' })],
      EXPECTED,
    );
    expect(uniqueMatch(twice)).toBeNull();

    // A post whose caption the token can't read could be the one.
    const unreadable = mediaCandidates(
      [post({ mediaId: 'a' }), post({ mediaId: 'b', caption: undefined })],
      EXPECTED,
    );
    expect(unreadable.map((candidate) => candidate.captionMatches)).toEqual([
      true,
      false,
    ]);
    expect(uniqueMatch(unreadable)).toBeNull();
  });

  it('finds a reel, which Instagram lists as a video, and never a story', () => {
    const reel = post({
      mediaId: 'reel',
      mediaType: 'VIDEO',
      mediaProductType: 'REELS',
    });

    expect(
      uniqueMatch(mediaCandidates([reel], { ...EXPECTED, format: 'reel' }))
        ?.mediaId,
    ).toBe('reel');
    // An older video post in the feed isn't a reel.
    expect(
      mediaCandidates([{ ...reel, mediaProductType: 'FEED' }], {
        ...EXPECTED,
        format: 'reel',
      }),
    ).toEqual([]);
    expect(
      mediaCandidates([reel, post()], { ...EXPECTED, format: 'story' }),
    ).toEqual([]);
  });
});
