import type { MediaFormat } from './instagram-content-lifecycle';
import type { AccountMedia } from './instagram-graph.service';

/*
 * Finding the post a publication made when media_publish gave no clear
 * answer. A caption and a time alone could belong to any post, so a
 * publication's post counts as found only when its container says it was
 * published and exactly one post of its kind, made in its window, has its
 * exact caption (and, for a carousel, its number of items). Anything less,
 * or a publication without its container, waits for a person to confirm
 * which post it is. docs/instagram-content-lifecycle.md.
 */

/** What a publication would have put on the account. */
export interface ExpectedMedia {
  format: MediaFormat;
  /** The caption it was sent with; null for none. */
  caption: string | null;
  /** When its attempt started… */
  since: Date;
  /** …and the latest it can have gone out. */
  until: Date;
}

/** A post on the account that could be a publication's. */
export interface MediaCandidate extends AccountMedia {
  /** Its caption is the publication's, exactly. False when unreadable. */
  captionMatches: boolean;
}

/* A post may carry a time a little before the attempt's start: Meta's
 * clocks and the API's differ by a few seconds. */
const CLOCK_SKEW_MS = 60_000;

/* What Instagram lists each format as: media_type, and media_product_type
 * where it says one. Stories aren't in the account's media list. */
const LISTED_AS: Record<MediaFormat, { type: string; product: string } | null> =
  {
    carousel: { type: 'CAROUSEL_ALBUM', product: 'FEED' },
    image: { type: 'IMAGE', product: 'FEED' },
    reel: { type: 'VIDEO', product: 'REELS' },
    story: null,
  };

/** The account's posts that could be the publication's: its kind, in its window. */
export function mediaCandidates(
  media: readonly AccountMedia[],
  expected: ExpectedMedia,
): MediaCandidate[] {
  const listed = LISTED_AS[expected.format];
  if (!listed) return [];
  const from = expected.since.getTime() - CLOCK_SKEW_MS;
  const until = expected.until.getTime() + CLOCK_SKEW_MS;
  return media.flatMap((item): MediaCandidate[] => {
    const at = item.timestamp ? Date.parse(item.timestamp) : NaN;
    if (
      item.mediaType !== listed.type ||
      (item.mediaProductType !== null &&
        item.mediaProductType !== listed.product) ||
      Number.isNaN(at) ||
      at < from ||
      at > until
    ) {
      return [];
    }
    return [
      {
        ...item,
        captionMatches:
          item.caption !== undefined &&
          sameCaption(item.caption, expected.caption),
      },
    ];
  });
}

/**
 * The publication's post: the only candidate with its exact caption, when
 * no other candidate could be it. Null otherwise; then a person decides.
 */
export function uniqueMatch(
  candidates: readonly MediaCandidate[],
): MediaCandidate | null {
  const matching = candidates.filter((candidate) => candidate.captionMatches);
  // Another post in the window whose caption can't be read could be it too.
  const unreadable = candidates.some(
    (candidate) => candidate.caption === undefined,
  );
  return matching.length === 1 && !unreadable ? matching[0] : null;
}

/* Instagram keeps a caption as sent; line endings and the ends' whitespace
 * aside. */
function sameCaption(listed: string, sent: string | null): boolean {
  const normal = (text: string) => text.replace(/\r\n?/g, '\n').trim();
  return normal(listed) === normal(sent ?? '');
}
