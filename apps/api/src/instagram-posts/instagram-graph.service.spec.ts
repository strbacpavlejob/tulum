import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import axios, { AxiosError, AxiosHeaders, AxiosResponse } from 'axios';
import { RedisService } from '../redis/redis.service';
import {
  CarouselSlide,
  InstagramGraphService,
  StoryImage,
} from './instagram-graph.service';

// A Unified login system-user token, and an Instagram Login token.
const TOKEN = 'EAA-token-from-railway';
const IG_TOKEN = 'IGAA-token-from-railway';
const ENV_KEYS = [
  'INSTAGRAM_ACCESS_TOKEN',
  'INSTAGRAM_USER_ID',
  'INSTAGRAM_GRAPH_API_VERSION',
  'INSTAGRAM_DELETE_ACCESS_TOKEN',
];

interface Call {
  method: 'get' | 'post';
  url: string;
  /** The path without the API version. */
  path: string;
  params: Record<string, string>;
}

interface GraphBehaviour {
  tags?: 'refuse';
  altText?: 'refuse';
  containerStatus?: string;
  /** How many container calls get a server error before one goes through. */
  containerServerErrors?: number;
  publish?: 'refuse' | 'timeout' | 'server-error' | 'expired-token';
  renewal?: 'fail';
  /** The account's media list, for reconciling a reel. */
  recentMedia?: object[];
  /** Posts by ID, as GET /<id> answers them; a missing one is refused. */
  media?: Record<string, object>;
  /** A carousel's items, for GET /<id>/children. */
  children?: number;
  /** content_publishing_limit answers without its config. */
  quotaWithoutConfig?: boolean;
  /** The account's media list page by page, each after the last's cursor. */
  mediaPages?: object[][];
  /** GET /<id>/insights answers by post; a missing post lacks permission. */
  insights?: Record<string, object>;
}

function graphError(
  status: number,
  message: string,
  code?: number,
  subcode?: number,
): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
    status,
    statusText: '',
    headers: {},
    config,
    data: { error: { message, code, error_subcode: subcode } },
  } as AxiosResponse);
}

/* A fake graph.facebook.com and graph.instagram.com behind axios, recording
 * every call. */
function graphApi(behaviour: GraphBehaviour = {}): Call[] {
  const calls: Call[] = [];
  let items = 0;
  let serverErrors = behaviour.containerServerErrors ?? 0;
  const pathOf = (url: string) =>
    new URL(url).pathname.replace(/^\/v\d+\.\d+/, '');

  jest
    .spyOn(axios, 'get')
    .mockImplementation(
      (url: string, config?: { params?: Record<string, string> }) => {
        const call: Call = {
          method: 'get',
          url,
          path: pathOf(url),
          params: config?.params ?? {},
        };
        calls.push(call);
        if (call.path === '/refresh_access_token') {
          return behaviour.renewal === 'fail'
            ? Promise.reject(graphError(400, 'Token too new'))
            : Promise.resolve({
                data: {
                  access_token: `IGAA-renewed-${calls.length}`,
                  expires_in: 5183944,
                },
              });
        }
        if (call.path === '/me/assigned_instagram_accounts') {
          return Promise.resolve({ data: { data: [{ id: '1789' }] } });
        }
        if (call.path === '/me') {
          return Promise.resolve({ data: { data: [{ user_id: 1789 }] } });
        }
        if (call.params.fields === 'status_code,status') {
          return Promise.resolve({
            data: {
              status_code: behaviour.containerStatus ?? 'FINISHED',
              status: '2207003',
            },
          });
        }
        if (call.path === '/1789/media' && behaviour.mediaPages) {
          const page = Number(call.params.after ?? 0);
          const more = page + 1 < behaviour.mediaPages.length;
          return Promise.resolve({
            data: {
              data: behaviour.mediaPages[page] ?? [],
              paging: more
                ? {
                    cursors: { after: String(page + 1) },
                    next: 'https://graph.facebook.com/v27.0/1789/media?after=next',
                  }
                : { cursors: { after: 'last' } },
            },
          });
        }
        if (call.path === '/1789/media') {
          return Promise.resolve({
            data: { data: behaviour.recentMedia ?? [] },
          });
        }
        if (call.path.endsWith('/insights')) {
          const answer = behaviour.insights?.[call.path.split('/')[1]];
          return answer
            ? Promise.resolve({ data: answer })
            : Promise.reject(
                graphError(
                  400,
                  '(#10) Application does not have permission for this action',
                  10,
                ),
              );
        }
        if (call.path === '/1789' && call.params.fields === 'username') {
          return Promise.resolve({ data: { username: 'tulum_app' } });
        }
        if (call.path.endsWith('/children')) {
          return Promise.resolve({
            data: {
              data: Array.from({ length: behaviour.children ?? 0 }, (_, i) => ({
                id: `child-${i}`,
              })),
            },
          });
        }
        if (call.params.fields?.endsWith(',username')) {
          const item = behaviour.media?.[call.path.slice(1)];
          return item
            ? Promise.resolve({ data: item })
            : Promise.reject(
                graphError(
                  400,
                  'Object does not exist, cannot be loaded due to missing permissions',
                  100,
                  33,
                ),
              );
        }
        if (call.params.fields === 'permalink') {
          return Promise.resolve({
            data: { permalink: 'https://www.instagram.com/p/abc/' },
          });
        }
        if (call.params.fields === 'media_audio_type') {
          return Promise.resolve({ data: { media_audio_type: 'MUSIC' } });
        }
        if (call.path === '/1789/content_publishing_limit') {
          return Promise.resolve({
            data: {
              data: [
                behaviour.quotaWithoutConfig
                  ? { quota_usage: 4 }
                  : { quota_usage: 12, config: { quota_total: 100 } },
              ],
            },
          });
        }
        if (call.path === '/ig_audio') {
          return Promise.resolve({
            data: {
              audio: [
                {
                  audio_id: 587784541076604,
                  title: call.params.search_query ? 'Disco Nights' : 'Fire',
                  display_artist: 'Scott Dugdale',
                  duration_in_ms: 102_000,
                  cover_artwork_thumbnail_uri: 'https://scontent.example/c.jpg',
                  download_url: 'https://scontent.example/p.m4a',
                  audio_type: 'music',
                },
                { title: 'No id' },
                { audio_id: '2', title: 'Untitled artist' },
              ],
              paging: { cursors: { after: 'abc' } },
            },
          });
        }
        return Promise.reject(new Error(`Unexpected GET ${call.path}`));
      },
    );

  jest
    .spyOn(axios, 'post')
    .mockImplementation((url: string, body: URLSearchParams) => {
      const call: Call = {
        method: 'post',
        url,
        path: pathOf(url),
        params: Object.fromEntries(body),
      };
      calls.push(call);
      if (call.path.endsWith('/media')) {
        if (serverErrors > 0) {
          serverErrors -= 1;
          return Promise.reject(
            graphError(503, 'Service temporarily unavailable', 2),
          );
        }
        if (call.params.media_type === 'CAROUSEL') {
          return Promise.resolve({ data: { id: 'carousel' } });
        }
        if (call.params.user_tags && behaviour.tags === 'refuse') {
          return Promise.reject(graphError(400, 'Invalid user tag', 100));
        }
        if (call.params.alt_text && behaviour.altText === 'refuse') {
          return Promise.reject(graphError(400, 'Invalid parameter', 100));
        }
        if (call.params.media_type === 'STORIES') {
          return Promise.resolve({ data: { id: 'story' } });
        }
        if (call.params.media_type === 'REELS') {
          return Promise.resolve({ data: { id: 'reel-container' } });
        }
        items += 1;
        return Promise.resolve({ data: { id: `item-${items}` } });
      }
      if (call.path.endsWith('/media_publish')) {
        switch (behaviour.publish) {
          case 'refuse':
            return Promise.reject(
              graphError(400, 'Too many posts', 9, 2207042),
            );
          case 'expired-token':
            return Promise.reject(graphError(400, 'Session expired', 190, 463));
          case 'server-error':
            return Promise.reject(graphError(500, 'An unknown error occurred'));
          case 'timeout':
            return Promise.reject(
              new AxiosError('timeout of 30000ms exceeded', 'ECONNABORTED'),
            );
          default:
            return Promise.resolve({ data: { id: 'media-1' } });
        }
      }
      return Promise.reject(new Error(`Unexpected POST ${call.path}`));
    });

  return calls;
}

/* Just enough of RedisService, keeping values in a Map. */
function fakeRedis() {
  const store = new Map<string, unknown>();
  return {
    store,
    get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    set: jest.fn((key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    }),
  };
}

function serviceWith(redis = fakeRedis()) {
  const service = new InstagramGraphService(redis as unknown as RedisService);
  // No waiting between status checks.
  Object.assign(service, { sleep: () => Promise.resolve() });
  return { service, redis };
}

const SLIDES: CarouselSlide[] = [
  {
    imageUrl: 'https://img.tulum-app.com/instagram-posts/x/01.jpg',
    userTags: [],
    altText: 'This week in Belgrade 30 Nov – 6 Dec: 2 picks',
  },
  {
    imageUrl: 'https://img.tulum-app.com/instagram-posts/x/02.jpg',
    userTags: [{ username: 'kptm.bar', x: 0.5, y: 0.44 }],
    altText: 'Jazz night, Fri 4 Dec 21:00, KPTM',
  },
  {
    imageUrl: 'https://img.tulum-app.com/instagram-posts/x/03.jpg',
    userTags: [],
    altText: '',
  },
];

describe('InstagramGraphService', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
    process.env.INSTAGRAM_ACCESS_TOKEN = TOKEN;
    delete process.env.INSTAGRAM_USER_ID;
    delete process.env.INSTAGRAM_GRAPH_API_VERSION;
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    jest.restoreAllMocks();
  });

  describe('publishCarousel', () => {
    it('makes a container per slide and one for the carousel, then publishes it', async () => {
      const calls = graphApi();
      const { service } = serviceWith();

      await expect(
        service.publishCarousel(SLIDES, 'This week in Belgrade'),
      ).resolves.toEqual({
        status: 'published',
        mediaId: 'media-1',
        permalink: 'https://www.instagram.com/p/abc/',
        accountId: '1789',
        containerId: 'carousel',
      });

      expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
        'get /me/assigned_instagram_accounts',
        'post /1789/media',
        'post /1789/media',
        'post /1789/media',
        'get /item-1',
        'get /item-2',
        'get /item-3',
        'post /1789/media',
        'get /carousel',
        'post /1789/media_publish',
        'get /media-1',
      ]);
      expect(calls[1].params).toEqual({
        image_url: SLIDES[0].imageUrl,
        is_carousel_item: 'true',
        alt_text: SLIDES[0].altText,
        access_token: TOKEN,
      });
      expect(calls[2].params.alt_text).toBe(SLIDES[1].altText);
      // A slide without alt text sends none.
      expect(calls[3].params).not.toHaveProperty('alt_text');
      expect(JSON.parse(calls[2].params.user_tags)).toEqual([
        { username: 'kptm.bar', x: 0.5, y: 0.44 },
      ]);
      expect(calls[7].params).toMatchObject({
        media_type: 'CAROUSEL',
        children: 'item-1,item-2,item-3',
        caption: 'This week in Belgrade',
      });
      expect(calls[9].params).toMatchObject({ creation_id: 'carousel' });
      expect(
        calls.every((call) =>
          call.url.startsWith('https://graph.facebook.com/v27.0/'),
        ),
      ).toBe(true);
      expect(calls.every((call) => call.params.access_token === TOKEN)).toBe(
        true,
      );
    });

    it('uses graph.instagram.com and /me with an Instagram Login token', async () => {
      process.env.INSTAGRAM_ACCESS_TOKEN = IG_TOKEN;
      const calls = graphApi();
      const { service } = serviceWith();

      await expect(
        service.publishCarousel(SLIDES, 'caption'),
      ).resolves.toMatchObject({ status: 'published' });

      expect(calls[0]).toMatchObject({
        url: 'https://graph.instagram.com/v27.0/me',
        params: { fields: 'user_id,username' },
      });
      expect(calls[1].url).toBe('https://graph.instagram.com/v27.0/1789/media');
    });

    it('uses INSTAGRAM_USER_ID when it is set', async () => {
      process.env.INSTAGRAM_USER_ID = '42';
      const calls = graphApi();
      const { service } = serviceWith();

      await service.publishCarousel(SLIDES, 'caption');

      expect(calls.some((call) => /^\/me(\/|$)/.test(call.path))).toBe(false);
      expect(calls[0].path).toBe('/42/media');
    });

    it('posts a slide untagged when Instagram refuses its tags', async () => {
      const calls = graphApi({ tags: 'refuse' });
      const { service } = serviceWith();

      const result = await service.publishCarousel(SLIDES, 'caption');

      expect(result.status).toBe('published');
      const slideCalls = calls.filter(
        (call) => call.path === '/1789/media' && !call.params.media_type,
      );
      expect(slideCalls).toHaveLength(4);
      expect(slideCalls[1].params.user_tags).toBeDefined();
      expect(slideCalls[2].params.user_tags).toBeUndefined();
      expect(slideCalls[2].params.image_url).toBe(SLIDES[1].imageUrl);
      // The untagged slide keeps its alt text.
      expect(slideCalls[2].params.alt_text).toBe(SLIDES[1].altText);
    });

    it('posts a slide without alt text when Instagram refuses it', async () => {
      const calls = graphApi({ altText: 'refuse' });
      const { service } = serviceWith();

      const result = await service.publishCarousel(SLIDES, 'caption');

      expect(result.status).toBe('published');
      const slideCalls = calls
        .filter(
          (call) => call.path === '/1789/media' && !call.params.media_type,
        )
        .map((call) => ({
          image: call.params.image_url,
          alt: call.params.alt_text,
          tags: Boolean(call.params.user_tags),
        }));
      expect(slideCalls).toEqual([
        { image: SLIDES[0].imageUrl, alt: SLIDES[0].altText, tags: false },
        { image: SLIDES[0].imageUrl, alt: undefined, tags: false },
        { image: SLIDES[1].imageUrl, alt: SLIDES[1].altText, tags: true },
        { image: SLIDES[1].imageUrl, alt: SLIDES[1].altText, tags: false },
        { image: SLIDES[1].imageUrl, alt: undefined, tags: false },
        { image: SLIDES[2].imageUrl, alt: undefined, tags: false },
      ]);
    });

    it('publishes nothing when a container fails', async () => {
      const calls = graphApi({ containerStatus: 'ERROR' });
      const { service } = serviceWith();

      const result = await service.publishCarousel(SLIDES, 'caption');

      expect(result).toEqual({
        status: 'failed',
        error: expect.stringContaining('is ERROR (2207003)'),
      });
      expect(calls.some((call) => call.path.endsWith('/media_publish'))).toBe(
        false,
      );
    });

    it('reports a refused media_publish as failed, and no clear answer as unknown', async () => {
      graphApi({ publish: 'refuse' });
      await expect(
        serviceWith().service.publishCarousel(SLIDES, 'caption'),
      ).resolves.toEqual({
        status: 'failed',
        error: 'Too many posts [9/2207042]',
        accountId: '1789',
        containerId: 'carousel',
      });
      jest.restoreAllMocks();

      // The container tells later whether the post went out.
      graphApi({ publish: 'timeout' });
      await expect(
        serviceWith().service.publishCarousel(SLIDES, 'caption'),
      ).resolves.toEqual({
        status: 'unknown',
        error: 'ECONNABORTED',
        accountId: '1789',
        containerId: 'carousel',
      });
      jest.restoreAllMocks();

      graphApi({ publish: 'server-error' });
      await expect(
        serviceWith().service.publishCarousel(SLIDES, 'caption'),
      ).resolves.toMatchObject({ status: 'unknown' });
    });

    it('says when the token has expired, and never shows it', async () => {
      graphApi({ publish: 'expired-token' });
      const result = await serviceWith().service.publishCarousel(
        SLIDES,
        'caption',
      );

      expect(result.status).toBe('failed');
      const error = 'error' in result ? result.error : '';
      expect(error).toContain('set a new INSTAGRAM_ACCESS_TOKEN');
      expect(error).not.toContain(TOKEN);
    });

    it('calls nothing without a token', async () => {
      delete process.env.INSTAGRAM_ACCESS_TOKEN;
      const calls = graphApi();
      const { service } = serviceWith();

      expect(service.isConfigured()).toBe(false);
      await expect(service.publishCarousel(SLIDES, 'caption')).resolves.toEqual(
        { status: 'failed', error: 'INSTAGRAM_ACCESS_TOKEN is not set' },
      );
      expect(calls).toHaveLength(0);
    });
  });

  describe('publishImage', () => {
    it('makes one container with the caption and alt text, then publishes it', async () => {
      const calls = graphApi();
      const { service } = serviceWith();

      await expect(
        service.publishImage(
          'https://img.tulum-app.com/instagram-venue-features/x/01.jpg',
          '📍 Meet KPTM',
          'A place to know: KPTM',
        ),
      ).resolves.toMatchObject({ status: 'published', mediaId: 'media-1' });

      const containers = calls.filter((call) => call.path === '/1789/media');
      expect(containers).toHaveLength(1);
      expect(containers[0].params).toMatchObject({
        image_url:
          'https://img.tulum-app.com/instagram-venue-features/x/01.jpg',
        caption: '📍 Meet KPTM',
        alt_text: 'A place to know: KPTM',
      });
      expect(
        calls.filter((call) => call.path.endsWith('/media_publish')),
      ).toHaveLength(1);
    });
  });

  describe('publishStory', () => {
    const STORY: StoryImage = {
      imageUrl: 'https://img.tulum-app.com/instagram-stories/x/01.jpg',
      mentions: ['kptm.bar'],
    };

    it('makes a story container that mentions the venue, then publishes it', async () => {
      const calls = graphApi();
      const { service } = serviceWith();

      await expect(service.publishStory(STORY)).resolves.toEqual({
        status: 'published',
        mediaId: 'media-1',
        permalink: 'https://www.instagram.com/p/abc/',
        accountId: '1789',
        containerId: 'story',
      });

      expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
        'get /me/assigned_instagram_accounts',
        'post /1789/media',
        'get /story',
        'post /1789/media_publish',
        'get /media-1',
      ]);
      expect(calls[1].params).toMatchObject({
        media_type: 'STORIES',
        image_url: STORY.imageUrl,
      });
      // A story's tags take no position.
      expect(JSON.parse(calls[1].params.user_tags)).toEqual([
        { username: 'kptm.bar' },
      ]);
      expect(calls[3].params).toMatchObject({ creation_id: 'story' });
    });

    it('posts the story without the mention when Instagram refuses it', async () => {
      const calls = graphApi({ tags: 'refuse' });
      const { service } = serviceWith();

      await expect(service.publishStory(STORY)).resolves.toMatchObject({
        status: 'published',
      });
      const containers = calls.filter((call) => call.path === '/1789/media');
      expect(containers).toHaveLength(2);
      expect(containers[1].params.user_tags).toBeUndefined();
      expect(containers[1].params.media_type).toBe('STORIES');
    });

    it('sends nothing to tag without a venue handle', async () => {
      const calls = graphApi();

      await serviceWith().service.publishStory({ ...STORY, mentions: [] });

      expect(calls[1].params.user_tags).toBeUndefined();
    });

    it('reports a story whose media_publish got no clear answer as unknown', async () => {
      graphApi({ publish: 'timeout' });

      await expect(serviceWith().service.publishStory(STORY)).resolves.toEqual({
        status: 'unknown',
        error: 'ECONNABORTED',
        accountId: '1789',
        containerId: 'story',
      });
    });
  });

  describe('deleteMedia', () => {
    it('deletes with the delete token, never the publishing one', async () => {
      process.env.INSTAGRAM_DELETE_ACCESS_TOKEN = 'EAA-user-token';
      const remove = jest
        .spyOn(axios, 'delete')
        .mockResolvedValue({ data: { success: true, deleted_id: 'm1' } });
      const { service } = serviceWith();

      expect(service.canDelete()).toBe(true);
      await service.deleteMedia('m1');

      expect(remove).toHaveBeenCalledTimes(1);
      const [url, config] = remove.mock.calls[0] as [
        string,
        { params: Record<string, string> },
      ];
      expect(url).toBe('https://graph.facebook.com/v27.0/m1');
      expect(config.params.access_token).toBe('EAA-user-token');
    });

    it('sends nothing without the delete token, and reports a refusal or an unclear answer', async () => {
      const remove = jest.spyOn(axios, 'delete');
      const { service } = serviceWith();

      expect(service.canDelete()).toBe(false);
      await expect(service.deleteMedia('m1')).rejects.toMatchObject({
        message: 'INSTAGRAM_DELETE_ACCESS_TOKEN is not set',
        refused: true,
      });
      expect(remove).not.toHaveBeenCalled();

      process.env.INSTAGRAM_DELETE_ACCESS_TOKEN = 'EAA-user-token';
      remove.mockRejectedValueOnce(
        graphError(400, 'Media Type Not Supported', -1, 2207073),
      );
      await expect(service.deleteMedia('m1')).rejects.toMatchObject({
        refused: true,
        subcode: 2207073,
      });
      remove.mockResolvedValueOnce({ data: { success: false } });
      await expect(service.deleteMedia('m1')).rejects.toMatchObject({
        refused: false,
      });
    });
  });

  describe('server errors', () => {
    it('tries a container again after a server error', async () => {
      const calls = graphApi({ containerServerErrors: 2 });
      const { service } = serviceWith();

      await expect(
        service.publishStory({
          imageUrl: 'https://img.tulum-app.com/s.jpg',
          mentions: [],
        }),
      ).resolves.toMatchObject({ status: 'published' });
      expect(calls.filter((call) => call.path === '/1789/media')).toHaveLength(
        3,
      );
    });

    it('gives up on a container after three server errors', async () => {
      const calls = graphApi({ containerServerErrors: 3 });
      const { service } = serviceWith();

      await expect(
        service.publishStory({
          imageUrl: 'https://img.tulum-app.com/s.jpg',
          mentions: [],
        }),
      ).resolves.toEqual({
        status: 'failed',
        error: 'Service temporarily unavailable [2]',
      });
      expect(calls.filter((call) => call.path === '/1789/media')).toHaveLength(
        3,
      );
      expect(calls.some((call) => call.path.endsWith('/media_publish'))).toBe(
        false,
      );
    });

    it('never sends media_publish twice', async () => {
      const calls = graphApi({ publish: 'server-error' });

      await expect(
        serviceWith().service.publishCarousel(SLIDES, 'caption'),
      ).resolves.toMatchObject({ status: 'unknown' });
      expect(
        calls.filter((call) => call.path.endsWith('/media_publish')),
      ).toHaveLength(1);
    });
  });

  describe('renewTokenIfDue', () => {
    const now = new Date('2026-12-01T17:05:00Z');
    const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

    it('leaves a Unified login token alone: it never expires', async () => {
      const calls = graphApi();
      const { service, redis } = serviceWith();

      await expect(service.renewTokenIfDue(now)).resolves.toBe('never-expires');
      expect(calls).toHaveLength(0);
      expect(redis.set).not.toHaveBeenCalled();
    });

    it('renews an Instagram Login token and posts with the renewed one from then on', async () => {
      process.env.INSTAGRAM_ACCESS_TOKEN = IG_TOKEN;
      const calls = graphApi();
      const { service } = serviceWith();

      await expect(service.renewTokenIfDue(now)).resolves.toBe('renewed');
      expect(calls[0]).toMatchObject({
        url: 'https://graph.instagram.com/refresh_access_token',
        params: { grant_type: 'ig_refresh_token', access_token: IG_TOKEN },
      });

      await service.publishCarousel(SLIDES, 'caption');
      expect(calls[1].params.access_token).toBe('IGAA-renewed-1');
    });

    it('renews it once a week, starting from the renewed token', async () => {
      process.env.INSTAGRAM_ACCESS_TOKEN = IG_TOKEN;
      const calls = graphApi();
      const { service } = serviceWith();

      await service.renewTokenIfDue(now);
      await expect(service.renewTokenIfDue(days(6))).resolves.toBe('not-due');
      await expect(service.renewTokenIfDue(days(8))).resolves.toBe('renewed');

      expect(calls).toHaveLength(2);
      expect(calls[1].params.access_token).toBe('IGAA-renewed-1');
    });

    it('starts again from a new INSTAGRAM_ACCESS_TOKEN', async () => {
      process.env.INSTAGRAM_ACCESS_TOKEN = IG_TOKEN;
      const calls = graphApi();
      const { service } = serviceWith();
      await service.renewTokenIfDue(now);

      process.env.INSTAGRAM_ACCESS_TOKEN = 'IGAA-a-new-token';
      await expect(service.renewTokenIfDue(days(1))).resolves.toBe('renewed');

      expect(calls[1].params.access_token).toBe('IGAA-a-new-token');
    });

    it('keeps the token when a renewal fails', async () => {
      process.env.INSTAGRAM_ACCESS_TOKEN = IG_TOKEN;
      graphApi({ renewal: 'fail' });
      const { service, redis } = serviceWith();

      await expect(service.renewTokenIfDue(now)).resolves.toBe('failed');
      expect(redis.set).not.toHaveBeenCalled();
    });

    it('does nothing without a token', async () => {
      delete process.env.INSTAGRAM_ACCESS_TOKEN;
      const calls = graphApi();

      await expect(serviceWith().service.renewTokenIfDue(now)).resolves.toBe(
        'not-configured',
      );
      expect(calls).toHaveLength(0);
    });
  });
  describe('reels', () => {
    const REEL = {
      videoUrl: 'https://img.tulum-app.com/social-media/temp/videos/v-1.mp4',
      coverUrl: 'https://img.tulum-app.com/social-media/temp/covers/v-1.jpg',
      caption: 'SAVE THIS FOR LATER 📌\nWhere to go tonight',
      shareToFeed: true,
    };

    it('creates a Reels container for the stored MP4 and its cover', async () => {
      const calls = graphApi();

      await expect(
        serviceWith().service.createReelContainer(REEL),
      ).resolves.toBe('reel-container');

      const create = calls.find((call) => call.path === '/1789/media');
      expect(create?.params).toMatchObject({
        media_type: 'REELS',
        video_url: REEL.videoUrl,
        cover_url: REEL.coverUrl,
        caption: REEL.caption,
        share_to_feed: 'true',
      });
      // Nothing is posted until media_publish.
      expect(calls.some((call) => call.path.endsWith('/media_publish'))).toBe(
        false,
      );
    });

    it('leaves the cover out when there is none', async () => {
      const calls = graphApi();

      await serviceWith().service.createReelContainer({
        ...REEL,
        coverUrl: null,
        shareToFeed: false,
      });

      const create = calls.find((call) => call.path === '/1789/media');
      expect(create?.params.cover_url).toBeUndefined();
      expect(create?.params.share_to_feed).toBe('false');
    });

    it("reads a container's status", async () => {
      graphApi({ containerStatus: 'IN_PROGRESS' });

      await expect(
        serviceWith().service.containerStatus('reel-container'),
      ).resolves.toEqual({ statusCode: 'IN_PROGRESS', status: '2207003' });
    });

    it('publishes a ready container once, with its link', async () => {
      const calls = graphApi();

      await expect(
        serviceWith().service.publishReadyContainer('reel-container'),
      ).resolves.toEqual({
        status: 'published',
        mediaId: 'media-1',
        permalink: 'https://www.instagram.com/p/abc/',
        accountId: '1789',
        containerId: 'reel-container',
      });
      const publishes = calls.filter((call) =>
        call.path.endsWith('/media_publish'),
      );
      expect(publishes).toHaveLength(1);
      expect(publishes[0].params.creation_id).toBe('reel-container');
    });

    it('says unknown when media_publish gets no clear answer', async () => {
      graphApi({ publish: 'timeout' });

      await expect(
        serviceWith().service.publishReadyContainer('reel-container'),
      ).resolves.toMatchObject({ status: 'unknown' });
    });

    it("lists the account's newest posts, as the recovery reads them", async () => {
      const calls = graphApi({
        recentMedia: [
          {
            id: 'reel-1',
            media_type: 'VIDEO',
            media_product_type: 'REELS',
            timestamp: '2026-12-05T11:02:00+0000',
            permalink: 'https://www.instagram.com/reel/xyz/',
            caption: REEL.caption,
          },
          { id: 42, media_type: 'CAROUSEL_ALBUM' },
          { media_type: 'IMAGE' },
        ],
      });

      await expect(serviceWith().service.recentMedia()).resolves.toEqual([
        {
          mediaId: 'reel-1',
          timestamp: '2026-12-05T11:02:00+0000',
          permalink: 'https://www.instagram.com/reel/xyz/',
          mediaType: 'VIDEO',
          mediaProductType: 'REELS',
          caption: REEL.caption,
        },
        // A caption the token can't read stays undefined.
        {
          mediaId: '42',
          timestamp: null,
          permalink: null,
          mediaType: 'CAROUSEL_ALBUM',
          mediaProductType: null,
        },
      ]);
      const list = calls.find((call) => call.path === '/1789/media');
      expect(list?.method).toBe('get');
      expect(list?.params).toMatchObject({
        fields: 'id,timestamp,permalink,media_type,media_product_type,caption',
        limit: '25',
      });
    });

    it("counts a carousel's items, and reads a post with its account's username", async () => {
      graphApi({
        children: 10,
        media: {
          'media-9': {
            id: 'media-9',
            media_type: 'CAROUSEL_ALBUM',
            media_product_type: 'FEED',
            timestamp: '2026-12-28T17:19:30+0000',
            username: 'tulum_app',
          },
        },
      });
      const { service } = serviceWith();

      await expect(service.childCount('media-9')).resolves.toBe(10);
      await expect(service.mediaDetails('media-9')).resolves.toMatchObject({
        mediaId: 'media-9',
        mediaType: 'CAROUSEL_ALBUM',
        username: 'tulum_app',
      });
      await expect(service.accountProfile()).resolves.toEqual({
        id: '1789',
        username: 'tulum_app',
      });
    });

    it("refuses a post the token can't read: it isn't the account's", async () => {
      graphApi({ media: {} });

      await expect(
        serviceWith().service.mediaDetails('someone-elses'),
      ).rejects.toMatchObject({ refused: true, code: 100 });
    });

    it('refuses without a token, and says so without sending anything', async () => {
      delete process.env.INSTAGRAM_ACCESS_TOKEN;
      const calls = graphApi();

      await expect(
        serviceWith().service.createReelContainer(REEL),
      ).rejects.toThrow('INSTAGRAM_ACCESS_TOKEN is not set');
      expect(calls).toHaveLength(0);
    });

    it("adds a track from Instagram's library to the container", async () => {
      const calls = graphApi();

      await serviceWith().service.createReelContainer({
        ...REEL,
        audioId: '587784541076604',
      });

      const create = calls.find((call) => call.path === '/1789/media');
      expect(create?.params.audio_configuration).toBe(
        '{"audio_id":"587784541076604"}',
      );
    });

    it('reads what a published reel plays', async () => {
      graphApi();

      await expect(
        serviceWith().service.mediaAudioType('media-1'),
      ).resolves.toBe('MUSIC');
    });
  });

  describe('insights', () => {
    const item = (id: number) => ({
      id,
      timestamp: '2026-12-30T19:16:22+0000',
      permalink: `https://www.instagram.com/p/${id}/`,
      media_type: 'CAROUSEL_ALBUM',
      media_product_type: 'FEED',
    });

    it('lists every post, following the pages', async () => {
      const calls = graphApi({
        mediaPages: [[item(1), item(2)], [item(3)], [item(4)]],
      });

      const media = await serviceWith().service.allMedia(1000);

      expect(media.map((m) => m.mediaId)).toEqual(['1', '2', '3', '4']);
      expect(media[0]).toEqual({
        mediaId: '1',
        timestamp: '2026-12-30T19:16:22+0000',
        permalink: 'https://www.instagram.com/p/1/',
        mediaType: 'CAROUSEL_ALBUM',
        mediaProductType: 'FEED',
      });
      const pages = calls.filter((call) => call.path === '/1789/media');
      expect(pages.map((call) => call.params.after)).toEqual([
        undefined,
        '1',
        '2',
      ]);
      expect(pages[0].params).toMatchObject({
        fields: 'id,timestamp,permalink,media_type,media_product_type',
        limit: '100',
      });
    });

    it('stops at the most it was asked for', async () => {
      const calls = graphApi({ mediaPages: [[item(1), item(2)], [item(3)]] });

      const media = await serviceWith().service.allMedia(2);

      expect(media.map((m) => m.mediaId)).toEqual(['1', '2']);
      expect(calls.filter((call) => call.path === '/1789/media')).toHaveLength(
        1,
      );
    });

    it("reads a post's insights as metric name to number", async () => {
      const calls = graphApi({
        insights: {
          '18088561820541087': {
            data: [
              { name: 'reach', period: 'lifetime', values: [{ value: 61 }] },
              { name: 'shares', period: 'lifetime', values: [{ value: 2 }] },
            ],
          },
        },
      });

      await expect(
        serviceWith().service.mediaInsights('18088561820541087', [
          'reach',
          'shares',
        ]),
      ).resolves.toEqual({ reach: 61, shares: 2 });
      expect(calls.at(-1)).toMatchObject({
        method: 'get',
        path: '/18088561820541087/insights',
        params: { metric: 'reach,shares', access_token: TOKEN },
      });
    });

    it('passes on the refusal of a token without the insights permission', async () => {
      graphApi();

      await expect(
        serviceWith().service.mediaInsights('18088561820541087', ['reach']),
      ).rejects.toMatchObject({
        code: 10,
        refused: true,
        message: '(#10) Application does not have permission for this action',
      });
    });
  });

  describe('publishingQuota', () => {
    it("reads the account's posts of the last 24 hours and its limit", async () => {
      const calls = graphApi();

      await expect(serviceWith().service.publishingQuota()).resolves.toEqual({
        used: 12,
        total: 100,
      });
      expect(calls.at(-1)).toMatchObject({
        method: 'get',
        path: '/1789/content_publishing_limit',
        params: { fields: 'quota_usage,config' },
      });
    });

    it("takes Meta's 50 when the answer has no limit", async () => {
      graphApi({ quotaWithoutConfig: true });

      await expect(serviceWith().service.publishingQuota()).resolves.toEqual({
        used: 4,
        total: 50,
      });
    });

    it('answers null without a token or an answer, so runs go ahead', async () => {
      jest
        .spyOn(axios, 'get')
        .mockRejectedValue(new AxiosError('socket hang up', 'ECONNRESET'));
      await expect(serviceWith().service.publishingQuota()).resolves.toBeNull();

      delete process.env.INSTAGRAM_ACCESS_TOKEN;
      await expect(serviceWith().service.publishingQuota()).resolves.toBeNull();
    });
  });

  describe('searchMusic', () => {
    it("searches Instagram's music library, and lists what trends without a search", async () => {
      const calls = graphApi();
      const { service } = serviceWith();

      const found = await service.searchMusic('disco');
      const trending = await service.searchMusic(null, 50);

      expect(found).toEqual([
        {
          audioId: '587784541076604',
          title: 'Disco Nights',
          artist: 'Scott Dugdale',
          durationMs: 102_000,
          coverUrl: 'https://scontent.example/c.jpg',
          previewUrl: 'https://scontent.example/p.m4a',
        },
        {
          audioId: '2',
          title: 'Untitled artist',
          artist: null,
          durationMs: null,
          coverUrl: null,
          previewUrl: null,
        },
      ]);
      expect(trending[0].title).toBe('Fire');
      const searches = calls.filter((call) => call.path === '/ig_audio');
      expect(searches.map((call) => call.url)).toEqual([
        'https://graph.facebook.com/v27.0/ig_audio',
        'https://graph.facebook.com/v27.0/ig_audio',
      ]);
      expect(searches[0].params).toMatchObject({
        audio_type: 'music',
        user_id: '1789',
        search_query: 'disco',
        limit: '25',
      });
      expect(searches[1].params).toMatchObject({ limit: '50' });
      expect(searches[1].params.search_query).toBeUndefined();
    });

    it('refuses an Instagram Login token: the Audio API needs Unified login', async () => {
      process.env.INSTAGRAM_ACCESS_TOKEN = IG_TOKEN;
      const calls = graphApi();

      await expect(serviceWith().service.searchMusic('disco')).rejects.toThrow(
        /Unified login/,
      );
      expect(calls.some((call) => call.path === '/ig_audio')).toBe(false);
    });
  });
});
