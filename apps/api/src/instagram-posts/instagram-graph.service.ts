import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosResponse } from 'axios';
import { RedisService } from '../redis/redis.service';
import { parseInsights } from './instagram-insights-rules';
import { PublishingQuota } from './instagram-publishing-budget';

/*
 * Publishes to Tulum's Instagram account through Instagram's own API. Meta's
 * rules and the account's setup are in docs/instagram-posts.md.
 *
 * The API has two setups, told apart by the token. Unified login, the only
 * one Meta's dashboard gives new apps (Tulum's included) since late 2026,
 * issues system-user tokens (they start with EAA) that never expire and are
 * used at graph.facebook.com. Instagram Login, which older apps keep, issues
 * Instagram tokens (they start with IG) that last 60 days unless renewed,
 * used at graph.instagram.com. The publishing calls are the same in both.
 */

const FACEBOOK_GRAPH_HOST = 'https://graph.facebook.com';

const INSTAGRAM_GRAPH_HOST = 'https://graph.instagram.com';

type TokenKind = 'unified' | 'instagram-login';

/* The Graph API version calls go to, unless INSTAGRAM_GRAPH_API_VERSION says
 * otherwise. v27.0 came out on 4 November 2026, and Meta keeps a version
 * working for at least two years. */
const DEFAULT_API_VERSION = 'v27.0';

const REQUEST_TIMEOUT_MS = 30_000;

/* A container is checked this often until Instagram has fetched its
 * picture, which takes seconds; after two minutes the post is given up. */
const STATUS_CHECK_INTERVAL_MS = 3_000;

const MAX_STATUS_CHECKS = 40;

/* API posts an account may publish in 24 hours, as Meta's page says. */
const DEFAULT_PUBLISHING_LIMIT = 50;

/* A container call that gets no answer, or a server error, is tried again
 * after these waits. media_publish never is: a second call could post
 * twice. */
const TRANSIENT_RETRY_DELAYS_MS = [2_000, 5_000];

/* An Instagram Login token renewed by the API. Railway's variable keeps the
 * token it was set to, so the renewed one has to live somewhere the API can
 * write. */
const TOKEN_KEY = 'instagram-posts:token';

/* An Instagram Login token lasts 60 days from its last renewal. */
const TOKEN_TTL_SECONDS = 60 * 24 * 60 * 60;

/* A token can be renewed once it is a day old; once a week leaves weeks to
 * spare. */
const RENEW_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/* Error codes for an access token that is expired, revoked or lacks a
 * permission. */
const TOKEN_ERROR_CODES = new Set([190]);
const TOKEN_ERROR_SUBCODES = new Set([2207005, 2207006]);

export interface CarouselSlide {
  /** A public JPEG, which Instagram downloads. */
  imageUrl: string;
  /** Accounts tagged on the slide, at x and y between 0 and 1. */
  userTags: { username: string; x: number; y: number }[];
  /** What the slide shows, for screen readers and Instagram's search. */
  altText: string;
}

export interface StoryImage {
  /** A public 9:16 JPEG, which Instagram downloads. */
  imageUrl: string;
  /** Accounts the story mentions; a story's tags take no position. */
  mentions: string[];
}

export interface ReelUpload {
  /** A public MP4 (H.264, AAC), which Instagram downloads. */
  videoUrl: string;
  /** A public JPEG for the Reels tab and the grid. */
  coverUrl: string | null;
  caption: string;
  /** Show it in the feed grid too, not only under Reels. */
  shareToFeed: boolean;
  /** A track from Instagram's music library (searchMusic), which Instagram
   * adds over the video's own sound. */
  audioId?: string | null;
}

/** A track in Instagram's music library, which the Audio API can put on a reel. */
export interface InstagramAudio {
  audioId: string;
  title: string;
  artist: string | null;
  durationMs: number | null;
  coverUrl: string | null;
  /** A preview of the track that lasts about a day and a half. */
  previewUrl: string | null;
}

interface AudioItem {
  audio_id?: string | number;
  title?: string;
  display_artist?: string;
  duration_in_ms?: number;
  cover_artwork_thumbnail_uri?: string;
  download_url?: string;
}

export type PublishResult = (
  | { status: 'published'; mediaId: string; permalink: string | null }
  /** Nothing went out. */
  | { status: 'failed'; error: string }
  /** media_publish got no clear answer: the post may have gone out. */
  | { status: 'unknown'; error: string }
) &
  PublishTarget;

/**
 * Where media_publish was called, once it was: the account, and the
 * container it was asked to publish, which tells later whether it went out.
 */
export interface PublishTarget {
  accountId?: string;
  containerId?: string;
}

/** A post on the account, as Instagram lists it. */
export interface AccountMedia {
  mediaId: string;
  /** When it went out, ISO 8601. */
  timestamp: string | null;
  permalink: string | null;
  /** IMAGE, VIDEO or CAROUSEL_ALBUM. */
  mediaType: string | null;
  /** FEED, REELS or STORY. */
  mediaProductType: string | null;
  /** Undefined where the token can't read it. */
  caption?: string;
}

interface MediaItem {
  id?: string | number;
  timestamp?: string;
  permalink?: string;
  media_type?: string;
  media_product_type?: string;
  caption?: string;
  username?: string;
}

const MEDIA_FIELDS =
  'id,timestamp,permalink,media_type,media_product_type,caption';

/* A listing of every post needs no captions. */
const LISTING_FIELDS = 'id,timestamp,permalink,media_type,media_product_type';

/* Posts per page of the account's media; Instagram gives at most 100. */
const MEDIA_PAGE_SIZE = 100;

export type TokenRenewal =
  | 'renewed'
  | 'not-due'
  /** A Unified login token, which doesn't expire. */
  | 'never-expires'
  | 'failed'
  | 'not-configured';

interface StoredToken {
  token: string;
  /** The hash of the INSTAGRAM_ACCESS_TOKEN it was renewed from. */
  source: string;
  renewedAt: string;
}

interface GraphErrorBody {
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
    error_user_msg?: string;
  };
}

/** What the API answered, without the request: its URL and body hold the token. */
export class InstagramApiError extends Error {
  constructor(
    message: string,
    /**
     * Instagram refused the request (a 4xx answer), so it changed nothing.
     * False for a server error, a timeout or no connection.
     */
    readonly refused: boolean,
    readonly code?: number,
    readonly subcode?: number,
  ) {
    super(message);
  }
}

@Injectable()
export class InstagramGraphService {
  private readonly logger = new Logger(InstagramGraphService.name);

  /** The account's id from GET /me, once read. */
  private accountId: string | null = null;

  constructor(private readonly redisService: RedisService) {}

  /** Whether INSTAGRAM_ACCESS_TOKEN is set. */
  isConfigured(): boolean {
    return configuredToken() !== null;
  }

  /**
   * Publishes a carousel: a container for each slide, one for the carousel,
   * then media_publish, which is the only call that puts anything on the
   * account.
   */
  async publishCarousel(
    slides: CarouselSlide[],
    caption: string,
  ): Promise<PublishResult> {
    const token = await this.currentToken();
    if (!token) {
      return { status: 'failed', error: 'INSTAGRAM_ACCESS_TOKEN is not set' };
    }

    let accountId: string;
    let carouselId: string;
    try {
      accountId = await this.account(token);
      const children: string[] = [];
      for (const slide of slides) {
        children.push(
          await this.createTaggedContainer(
            accountId,
            { image_url: slide.imageUrl, is_carousel_item: 'true' },
            slide.userTags,
            token,
            slide.altText,
          ),
        );
      }
      for (const child of children) await this.waitUntilReady(child, token);

      carouselId = await this.createContainer(
        accountId,
        { media_type: 'CAROUSEL', children: children.join(','), caption },
        token,
      );
      await this.waitUntilReady(carouselId, token);
    } catch (error) {
      return { status: 'failed', error: describe(error) };
    }
    return this.publishContainer(accountId, carouselId, token);
  }

  /**
   * Publishes one picture to the feed: its container, with the caption and
   * alt text, then media_publish.
   */
  async publishImage(
    imageUrl: string,
    caption: string,
    altText: string,
  ): Promise<PublishResult> {
    const token = await this.currentToken();
    if (!token) {
      return { status: 'failed', error: 'INSTAGRAM_ACCESS_TOKEN is not set' };
    }
    let accountId: string;
    let containerId: string;
    try {
      accountId = await this.account(token);
      containerId = await this.createTaggedContainer(
        accountId,
        { image_url: imageUrl, caption },
        [],
        token,
        altText,
      );
      await this.waitUntilReady(containerId, token);
    } catch (error) {
      return { status: 'failed', error: describe(error) };
    }
    return this.publishContainer(accountId, containerId, token);
  }

  /**
   * Publishes a story: a container for its picture, then media_publish.
   * Instagram's API can't add stickers (a link, a poll), so the picture
   * carries the call to action; the venue is mentioned when it is one the
   * story may mention (INSTAGRAM_STORY_MENTIONS).
   */
  async publishStory(story: StoryImage): Promise<PublishResult> {
    const token = await this.currentToken();
    if (!token) {
      return { status: 'failed', error: 'INSTAGRAM_ACCESS_TOKEN is not set' };
    }

    let accountId: string;
    let containerId: string;
    try {
      accountId = await this.account(token);
      containerId = await this.createTaggedContainer(
        accountId,
        { media_type: 'STORIES', image_url: story.imageUrl },
        story.mentions.map((username) => ({ username })),
        token,
      );
      await this.waitUntilReady(containerId, token);
    } catch (error) {
      return { status: 'failed', error: describe(error) };
    }
    return this.publishContainer(accountId, containerId, token);
  }

  /**
   * Renews an Instagram Login token when its last renewal is a week old, and
   * keeps the new one in Redis. A failed renewal is tried again next run.
   * Unified login tokens never expire, so they are left as they are.
   */
  async renewTokenIfDue(now = new Date()): Promise<TokenRenewal> {
    const configured = configuredToken();
    if (!configured) return 'not-configured';
    if (tokenKind(configured) === 'unified') return 'never-expires';

    const stored = await this.storedToken(configured);
    if (
      stored &&
      now.getTime() - Date.parse(stored.renewedAt) < RENEW_AFTER_MS
    ) {
      return 'not-due';
    }

    try {
      const { data } = await axios.get<{ access_token?: unknown }>(
        `${INSTAGRAM_GRAPH_HOST}/refresh_access_token`,
        {
          params: {
            grant_type: 'ig_refresh_token',
            access_token: stored?.token ?? configured,
          },
          timeout: REQUEST_TIMEOUT_MS,
        },
      );
      if (typeof data.access_token !== 'string' || !data.access_token) {
        throw new Error('The answer had no access_token');
      }
      const renewed: StoredToken = {
        token: data.access_token,
        source: fingerprint(configured),
        renewedAt: now.toISOString(),
      };
      await this.redisService.set(TOKEN_KEY, renewed, TOKEN_TTL_SECONDS);
      return 'renewed';
    } catch (error) {
      this.logger.warn(`Instagram token renewal failed: ${describe(error)}`);
      return 'failed';
    }
  }

  /**
   * Creates a Reels container for a public MP4 and returns its id. Instagram
   * then fetches and processes the video; containerStatus says when it is
   * ready for publishReadyContainer. Throws InstagramApiError, which tells a
   * refusal from no answer.
   */
  async createReelContainer(reel: ReelUpload): Promise<string> {
    const token = await this.requireToken();
    const accountId = await this.account(token);
    return this.createContainer(
      accountId,
      {
        media_type: 'REELS',
        video_url: reel.videoUrl,
        caption: reel.caption,
        share_to_feed: String(reel.shareToFeed),
        ...(reel.coverUrl ? { cover_url: reel.coverUrl } : {}),
        // Both volumes default to full; the videos carry no sound of their own.
        ...(reel.audioId
          ? {
              audio_configuration: JSON.stringify({ audio_id: reel.audioId }),
            }
          : {}),
      },
      token,
    );
  }

  /**
   * Music from Instagram's own library (the Audio API, June 2026): the
   * tracks a keyword search finds, or without one the trending tracks. It
   * holds only what Meta licenses for use by apps, so any of them may go on
   * a reel (ReelUpload.audioId). Unified login has the Audio API; Instagram
   * Login doesn't, so its tokens are refused here.
   */
  async searchMusic(
    query: string | null,
    limit = 25,
  ): Promise<InstagramAudio[]> {
    const token = await this.requireToken();
    if (tokenKind(token) !== 'unified') {
      throw new InstagramApiError(
        "Instagram's music needs a Unified login token: the Audio API isn't on Instagram Login",
        true,
      );
    }
    const accountId = await this.account(token);
    const answer = await this.retryTransient(() =>
      this.get<{ audio?: AudioItem[]; data?: AudioItem[] }>(
        '/ig_audio',
        {
          audio_type: 'music',
          user_id: accountId,
          limit: String(limit),
          ...(query ? { search_query: query } : {}),
        },
        token,
      ),
    );
    return (answer.audio ?? answer.data ?? []).flatMap((item) =>
      item.audio_id !== undefined && item.title
        ? [
            {
              audioId: String(item.audio_id),
              title: item.title,
              artist: item.display_artist || null,
              durationMs:
                typeof item.duration_in_ms === 'number'
                  ? item.duration_in_ms
                  : null,
              coverUrl: item.cover_artwork_thumbnail_uri || null,
              previewUrl: item.download_url || null,
            },
          ]
        : [],
    );
  }

  /**
   * What a published reel's sound is, as Instagram sees it: MUSIC (a track
   * from its library) or ORIGINAL_SOUND; null when it doesn't say.
   */
  async mediaAudioType(mediaId: string): Promise<string | null> {
    const token = await this.requireToken();
    const media = await this.get<{ media_audio_type?: string }>(
      `/${mediaId}`,
      { fields: 'media_audio_type' },
      token,
    );
    return media.media_audio_type ?? null;
  }

  /**
   * How many posts the account published through the API in the last 24
   * hours, and how many it may (content_publishing_limit): a free read, done
   * before a run publishes. Meta's page says 50 when the answer has no
   * limit. Null without a token or an answer: the runs then go ahead, as the
   * schedules stay below the limit.
   */
  async publishingQuota(): Promise<PublishingQuota | null> {
    const token = await this.currentToken();
    if (!token) return null;
    try {
      const accountId = await this.account(token);
      const limit = await this.get<{
        data?: { quota_usage?: number; config?: { quota_total?: number } }[];
      }>(
        `/${accountId}/content_publishing_limit`,
        { fields: 'quota_usage,config' },
        token,
      );
      const quota = limit.data?.[0];
      if (typeof quota?.quota_usage !== 'number') {
        throw new Error('it answered without quota_usage');
      }
      return {
        used: quota.quota_usage,
        total: quota.config?.quota_total ?? DEFAULT_PUBLISHING_LIMIT,
      };
    } catch (error) {
      this.logger.warn(
        `Couldn't read the account's publishing limit: ${describe(error)}`,
      );
      return null;
    }
  }

  /**
   * A container's status_code: IN_PROGRESS, FINISHED (ready to publish),
   * PUBLISHED, ERROR or EXPIRED (24 hours unpublished).
   */
  async containerStatus(
    containerId: string,
  ): Promise<{ statusCode: string; status: string | null }> {
    const token = await this.requireToken();
    const container = await this.retryTransient(() =>
      this.get<{ status_code?: string; status?: string }>(
        `/${containerId}`,
        { fields: 'status_code,status' },
        token,
      ),
    );
    return {
      statusCode: container.status_code ?? 'UNKNOWN',
      status: container.status ?? null,
    };
  }

  /** media_publish for a container that is FINISHED. */
  async publishReadyContainer(containerId: string): Promise<PublishResult> {
    const token = await this.currentToken();
    if (!token) {
      return { status: 'failed', error: 'INSTAGRAM_ACCESS_TOKEN is not set' };
    }
    let accountId: string;
    try {
      accountId = await this.account(token);
    } catch (error) {
      return { status: 'failed', error: describe(error) };
    }
    return this.publishContainer(accountId, containerId, token);
  }

  /**
   * The account's newest posts (stories aren't listed), newest first: what
   * finds a post whose media_publish gave no clear answer
   * (instagram-media-match.ts). A read.
   */
  async recentMedia(limit = 25): Promise<AccountMedia[]> {
    const token = await this.requireToken();
    const accountId = await this.account(token);
    const media = await this.get<{ data?: MediaItem[] }>(
      `/${accountId}/media`,
      { fields: MEDIA_FIELDS, limit: String(limit) },
      token,
    );
    return (media.data ?? []).flatMap((item) => {
      const found = accountMedia(item);
      return found ? [found] : [];
    });
  }

  /**
   * Every post on the account (stories aren't listed), newest first, up to
   * `max`, page by page: what the insights job reads. A read.
   */
  async allMedia(max: number): Promise<AccountMedia[]> {
    const token = await this.requireToken();
    const accountId = await this.account(token);
    const media: AccountMedia[] = [];
    let after: string | undefined;
    while (media.length < max) {
      const page = await this.get<{
        data?: MediaItem[];
        paging?: { cursors?: { after?: string }; next?: string };
      }>(
        `/${accountId}/media`,
        {
          fields: LISTING_FIELDS,
          limit: String(Math.min(MEDIA_PAGE_SIZE, max - media.length)),
          ...(after ? { after } : {}),
        },
        token,
      );
      for (const item of page.data ?? []) {
        const found = accountMedia(item);
        if (found) media.push(found);
      }
      // Only a page with a next one carries a cursor worth following.
      after = page.paging?.next ? page.paging.cursors?.after : undefined;
      if (!after || !page.data?.length) break;
    }
    return media.slice(0, max);
  }

  /**
   * A post's insights, metric name to number (Media Insights). Needs
   * instagram_manage_insights; without it Instagram answers code 10, as it
   * does for a post with too few viewers, and code 100 for a metric the
   * post doesn't support. A read.
   */
  async mediaInsights(
    mediaId: string,
    metrics: readonly string[],
  ): Promise<Record<string, number>> {
    const token = await this.requireToken();
    const body = await this.get<unknown>(
      `/${mediaId}/insights`,
      { metric: metrics.join(',') },
      token,
    );
    return parseInsights(body);
  }

  /** How many items a carousel holds. A read. */
  async childCount(mediaId: string): Promise<number> {
    const token = await this.requireToken();
    const children = await this.get<{ data?: unknown[] }>(
      `/${mediaId}/children`,
      { fields: 'id' },
      token,
    );
    return children.data?.length ?? 0;
  }

  /**
   * A post by its ID, with the username of the account that made it, for a
   * person confirming which post a publication made. Throws
   * InstagramApiError (refused) for a post the token can't read: not the
   * account's. A read.
   */
  async mediaDetails(
    mediaId: string,
  ): Promise<AccountMedia & { username: string | null }> {
    const token = await this.requireToken();
    const item = await this.get<MediaItem>(
      `/${mediaId}`,
      { fields: `${MEDIA_FIELDS},username` },
      token,
    );
    const found = accountMedia(item);
    if (!found) {
      throw new InstagramApiError(`Instagram has no post ${mediaId}`, true);
    }
    return { ...found, username: item.username ?? null };
  }

  /** Whether INSTAGRAM_DELETE_ACCESS_TOKEN is set. */
  canDelete(): boolean {
    return deleteToken() !== null;
  }

  /**
   * Deletes a post (a whole carousel, a story or a reel) with
   * INSTAGRAM_DELETE_ACCESS_TOKEN: Meta documents DELETE /<media-id> only
   * for Instagram API with Facebook Login, with a Facebook user token that
   * has instagram_manage_contents. Never tried again here; the cleanup
   * decides. Throws InstagramApiError.
   */
  async deleteMedia(mediaId: string): Promise<void> {
    const token = deleteToken();
    if (!token) {
      throw new InstagramApiError(
        'INSTAGRAM_DELETE_ACCESS_TOKEN is not set',
        true,
      );
    }
    const answer = await request(() =>
      axios.delete<{ success?: boolean }>(graphUrl(`/${mediaId}`, token), {
        params: { access_token: token },
        timeout: REQUEST_TIMEOUT_MS,
      }),
    );
    if (answer.success !== true) {
      throw new InstagramApiError(
        'Instagram answered the deletion without success',
        false,
      );
    }
  }

  /** The account's own ID and username. A read. */
  async accountProfile(): Promise<{ id: string; username: string | null }> {
    const token = await this.requireToken();
    const id = await this.account(token);
    const profile = await this.get<{ username?: string }>(
      `/${id}`,
      { fields: 'username' },
      token,
    );
    return { id, username: profile.username ?? null };
  }

  private async requireToken(): Promise<string> {
    const token = await this.currentToken();
    if (!token) {
      throw new InstagramApiError('INSTAGRAM_ACCESS_TOKEN is not set', true);
    }
    return token;
  }

  /** The newest token: the one renewed in Redis, else INSTAGRAM_ACCESS_TOKEN. */
  private async currentToken(): Promise<string | null> {
    const configured = configuredToken();
    if (!configured) return null;
    return (await this.storedToken(configured))?.token ?? configured;
  }

  /* The renewed token, unless INSTAGRAM_ACCESS_TOKEN has changed since: a
   * new token set on Railway replaces it. */
  private async storedToken(configured: string): Promise<StoredToken | null> {
    const stored = await this.redisService.get<StoredToken>(TOKEN_KEY);
    return stored?.source === fingerprint(configured) ? stored : null;
  }

  /* The professional account's id: INSTAGRAM_USER_ID, or else the account
   * the token is for. With Unified login /me is the business's system user,
   * so the account comes from /me/assigned_instagram_accounts; with
   * Instagram Login it is /me's user_id. */
  private async account(token: string): Promise<string> {
    const configured = process.env.INSTAGRAM_USER_ID?.trim();
    if (configured) return configured;
    if (this.accountId) return this.accountId;

    let id: string | number | undefined;
    if (tokenKind(token) === 'unified') {
      const assigned = await this.get<{ data?: { id?: string | number }[] }>(
        '/me/assigned_instagram_accounts',
        {},
        token,
      );
      id = assigned.data?.[0]?.id;
    } else {
      const me = await this.get<{
        user_id?: string | number;
        data?: { user_id?: string | number }[];
      }>('/me', { fields: 'user_id,username' }, token);
      id = me.user_id ?? me.data?.[0]?.user_id;
    }
    if (id === undefined) {
      throw new Error(
        'No Instagram account came with the token; set INSTAGRAM_USER_ID',
      );
    }
    this.accountId = String(id);
    return this.accountId;
  }

  /* media_publish, the only call that puts anything on the account, then
   * the post's link. Without a clear answer the post may have gone out. */
  private async publishContainer(
    accountId: string,
    containerId: string,
    token: string,
  ): Promise<PublishResult> {
    const target: PublishTarget = { accountId, containerId };
    let mediaId: string;
    try {
      const published = await this.post<{ id?: string }>(
        `/${accountId}/media_publish`,
        { creation_id: containerId },
        token,
      );
      if (!published.id)
        throw new Error('media_publish answered without an id');
      mediaId = String(published.id);
    } catch (error) {
      const refused = error instanceof InstagramApiError && error.refused;
      return {
        status: refused ? 'failed' : 'unknown',
        error: describe(error),
        ...target,
      };
    }

    const permalink = await this.get<{ permalink?: string }>(
      `/${mediaId}`,
      { fields: 'permalink' },
      token,
    )
      .then((media) => media.permalink ?? null)
      .catch(() => null);
    return { status: 'published', mediaId, permalink, ...target };
  }

  /* A slide's or a story's container, with its tags and a slide's alt text
   * (stories take none). Instagram's docs don't say whether a carousel's
   * slides take user tags, and an account can refuse to be tagged, so a
   * picture whose tags are refused goes untagged. Alt text has been in the
   * docs since March 2025, but a slide whose alt text is refused goes
   * without it rather than holding the post back. */
  private async createTaggedContainer(
    accountId: string,
    params: Record<string, string>,
    userTags: object[],
    token: string,
    altText = '',
  ): Promise<string> {
    const described = altText ? { ...params, alt_text: altText } : params;
    const attempts: { params: Record<string, string>; drops: string }[] = [];
    if (userTags.length > 0) {
      attempts.push({
        params: { ...described, user_tags: JSON.stringify(userTags) },
        drops: 'tags; it goes untagged',
      });
    }
    if (altText) {
      attempts.push({
        params: described,
        drops: 'alt text; it goes without',
      });
    }
    for (const attempt of attempts) {
      try {
        return await this.createContainer(accountId, attempt.params, token);
      } catch (error) {
        if (!(error instanceof InstagramApiError) || !error.refused)
          throw error;
        this.logger.warn(
          `Instagram refused a picture's ${attempt.drops}: ${describe(error)}`,
        );
      }
    }
    return this.createContainer(accountId, params, token);
  }

  private async createContainer(
    accountId: string,
    params: Record<string, string>,
    token: string,
  ): Promise<string> {
    const container = await this.retryTransient(() =>
      this.post<{ id?: string }>(`/${accountId}/media`, params, token),
    );
    if (!container.id) throw new Error('A container was made without an id');
    return String(container.id);
  }

  /* Waits until Instagram has fetched and processed a container's media. */
  private async waitUntilReady(
    containerId: string,
    token: string,
  ): Promise<void> {
    for (let check = 1; check <= MAX_STATUS_CHECKS; check++) {
      const container = await this.retryTransient(() =>
        this.get<{ status_code?: string; status?: string }>(
          `/${containerId}`,
          { fields: 'status_code,status' },
          token,
        ),
      );
      if (container.status_code === 'FINISHED') return;
      if (
        container.status_code === 'ERROR' ||
        container.status_code === 'EXPIRED'
      ) {
        throw new Error(
          `Container ${containerId} is ${container.status_code} (${container.status ?? 'no detail'})`,
        );
      }
      if (check < MAX_STATUS_CHECKS) await this.sleep(STATUS_CHECK_INTERVAL_MS);
    }
    throw new Error(`Container ${containerId} wasn't ready after two minutes`);
  }

  /* Sends a request again after a server error or no answer. Instagram
   * refusing it (a 4xx answer) is final. */
  private async retryTransient<T>(send: () => Promise<T>): Promise<T> {
    for (let retry = 0; ; retry++) {
      try {
        return await send();
      } catch (error) {
        const delay = TRANSIENT_RETRY_DELAYS_MS[retry];
        if (
          delay === undefined ||
          !(error instanceof InstagramApiError) ||
          error.refused
        ) {
          throw error;
        }
        this.logger.warn(
          `Instagram didn't answer clearly; trying again: ${describe(error)}`,
        );
        await this.sleep(delay);
      }
    }
  }

  /* Waits between status checks and retries; the specs replace it. */
  private sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  private get<T>(
    path: string,
    params: Record<string, string>,
    token: string,
  ): Promise<T> {
    return request(() =>
      axios.get<T>(graphUrl(path, token), {
        params: { ...params, access_token: token },
        timeout: REQUEST_TIMEOUT_MS,
      }),
    );
  }

  private post<T>(
    path: string,
    params: Record<string, string>,
    token: string,
  ): Promise<T> {
    return request(() =>
      axios.post<T>(
        graphUrl(path, token),
        new URLSearchParams({ ...params, access_token: token }),
        { timeout: REQUEST_TIMEOUT_MS },
      ),
    );
  }
}

async function request<T>(send: () => Promise<AxiosResponse<T>>): Promise<T> {
  try {
    return (await send()).data;
  } catch (error) {
    throw toApiError(error);
  }
}

/* Instagram Login tokens start with IG; Unified login's, like every
 * Facebook token, with EAA. */
function tokenKind(token: string): TokenKind {
  return token.startsWith('IG') ? 'instagram-login' : 'unified';
}

function graphUrl(path: string, token: string): string {
  const host =
    tokenKind(token) === 'unified' ? FACEBOOK_GRAPH_HOST : INSTAGRAM_GRAPH_HOST;
  const version =
    process.env.INSTAGRAM_GRAPH_API_VERSION?.trim() || DEFAULT_API_VERSION;
  return `${host}/${version}${path}`;
}

function configuredToken(): string | null {
  return process.env.INSTAGRAM_ACCESS_TOKEN?.trim() || null;
}

/* The Facebook Login user token that may delete posts, kept apart from the
 * publishing token (docs/instagram-content-lifecycle.md). */
function deleteToken(): string | null {
  return process.env.INSTAGRAM_DELETE_ACCESS_TOKEN?.trim() || null;
}

function accountMedia(item: MediaItem): AccountMedia | null {
  if (item.id === undefined) return null;
  return {
    mediaId: String(item.id),
    timestamp: item.timestamp ?? null,
    permalink: item.permalink ?? null,
    mediaType: item.media_type ?? null,
    mediaProductType: item.media_product_type ?? null,
    ...(typeof item.caption === 'string' ? { caption: item.caption } : {}),
  };
}

/* A token's hash, to recognise it without keeping it twice. */
function fingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 16);
}

function toApiError(error: unknown): InstagramApiError {
  if (error instanceof InstagramApiError) return error;
  if (!axios.isAxiosError(error)) {
    return new InstagramApiError(
      error instanceof Error ? error.message : String(error),
      false,
    );
  }
  const status = error.response?.status;
  const body = (error.response?.data as GraphErrorBody | undefined)?.error;
  const message = body?.message
    ? body.error_user_msg
      ? `${body.message} (${body.error_user_msg})`
      : body.message
    : status
      ? `HTTP ${status}`
      : (error.code ?? 'no answer');
  return new InstagramApiError(
    message,
    status !== undefined && status < 500,
    body?.code,
    body?.error_subcode,
  );
}

/** An Instagram error for the logs and the history, never with the token. */
export function instagramErrorMessage(error: unknown): string {
  return describe(error);
}

/* An error for the logs and the run's result, never with the token. */
function describe(error: unknown): string {
  const apiError = toApiError(error);
  const codes = [apiError.code, apiError.subcode]
    .filter((code) => code !== undefined)
    .join('/');
  const tokenProblem =
    (apiError.code !== undefined && TOKEN_ERROR_CODES.has(apiError.code)) ||
    (apiError.subcode !== undefined &&
      TOKEN_ERROR_SUBCODES.has(apiError.subcode));
  return [
    apiError.message,
    codes && `[${codes}]`,
    tokenProblem &&
      '- the access token is expired or lacks a permission: set a new INSTAGRAM_ACCESS_TOKEN (docs/instagram-posts.md)',
  ]
    .filter(Boolean)
    .join(' ');
}
