/*
 * Where the capacity research reads from: Google Maps places and Instagram
 * profiles as Apify's actors return them, and the venues' own websites. A
 * website is read politely: robots.txt is followed, each request has a
 * timeout and a size cap, and at most a few pages per site are read, the
 * ones whose links promise a capacity (about, rent, events, the hall).
 */
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

export interface PlaceRecord {
  title: string;
  placeId: string | null;
  url: string | null;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  website: string | null;
  description: string | null;
  categories: string[];
  /** Google's details, flattened: "Crowd: Groups; Offerings: Late-night food". */
  details: string | null;
  reviews: { text: string; url: string | null }[];
  images: string[];
  permanentlyClosed: boolean;
  /** The name searched for ("Freestyler"), or "place_id:…" for a re-read. */
  searchString: string | null;
}

export interface InstagramRecord {
  username: string;
  url: string;
  biography: string | null;
  externalUrls: string[];
  posts: {
    url: string | null;
    text: string;
    image: string | null;
    isVideo: boolean;
  }[];
}

export interface SitePage {
  url: string;
  text: string;
}

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === 'object',
      )
    : [];

/** A place from compass/crawler-google-places, or null for an error item. */
export function toPlaceRecord(
  item: Record<string, unknown>,
): PlaceRecord | null {
  const title = str(item.title);
  if (!title) return null;
  const location = (item.location ?? {}) as { lat?: unknown; lng?: unknown };
  // additionalInfo is { "Crowd": [{ "Groups": true }], ... }.
  const details = Object.entries(
    (item.additionalInfo ?? {}) as Record<string, unknown>,
  )
    .map(([group, values]) => {
      const on = records(values).flatMap((entry) =>
        Object.entries(entry)
          .filter(([, value]) => value === true)
          .map(([key]) => key),
      );
      return on.length ? `${group}: ${on.join(', ')}` : null;
    })
    .filter(Boolean)
    .join('; ');
  const imageUrls = Array.isArray(item.imageUrls)
    ? item.imageUrls.filter((url): url is string => typeof url === 'string')
    : records(item.images)
        .map((image) => str(image.imageUrl))
        .filter((url): url is string => url !== null);

  return {
    title,
    placeId: str(item.placeId),
    url: str(item.url),
    latitude: typeof location.lat === 'number' ? location.lat : null,
    longitude: typeof location.lng === 'number' ? location.lng : null,
    address: str(item.address),
    website: str(item.website),
    description: str(item.description),
    categories: Array.isArray(item.categories)
      ? item.categories.filter((c): c is string => typeof c === 'string')
      : [],
    details: details || null,
    reviews: records(item.reviews)
      .map((review) => ({
        text: [str(review.text), str(review.textTranslated)]
          .filter(Boolean)
          .join(' / '),
        url: str(review.reviewUrl),
      }))
      .filter((review) => review.text),
    images: [...new Set([str(item.imageUrl), ...imageUrls])].filter(
      (url): url is string => !!url,
    ),
    permanentlyClosed: item.permanentlyClosed === true,
    searchString: str(item.searchString),
  };
}

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'đ',
  е: 'e',
  ж: 'ž',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'ć',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'č',
  џ: 'dž',
  ш: 'š',
};

/** A Serbian Cyrillic name in Latin letters ("Калдрма бар" → "Kaldrma bar"). */
export function toLatin(value: string): string {
  return value.replace(/[\u0400-\u04ff]/g, (letter) => {
    const lower = letter.toLowerCase();
    const latin = CYRILLIC[lower] ?? letter;
    return letter === lower
      ? latin
      : latin.charAt(0).toUpperCase() + latin.slice(1);
  });
}

/** A profile from apify/instagram-profile-scraper, or null for an error. */
export function toInstagramRecord(
  item: Record<string, unknown>,
): InstagramRecord | null {
  const username = str(item.username);
  if (!username || item.error) return null;
  return {
    username: username.toLowerCase(),
    url: str(item.url) ?? `https://www.instagram.com/${username}/`,
    biography: str(item.biography),
    externalUrls: records(item.externalUrls)
      .map((link) => str(link.url))
      .filter((url): url is string => url !== null),
    posts: records(item.latestPosts).map((post) => ({
      url: str(post.url),
      text: [str(post.caption), str(post.alt)].filter(Boolean).join(' / '),
      image: str(post.displayUrl),
      isVideo: post.type === 'Video',
    })),
  };
}

/** Sites that aren't the venue's own: social profiles and link pages. */
const NOT_OWN_SITE =
  /(^|\.)(instagram|facebook|fb|tiktok|linktr|linktree|google|goo|bit|beacons|youtube|wa|t)\.(com|me|ly|ee|gl|co)$/i;

export function isOwnSite(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return /^https?:$/.test(protocol) && !NOT_OWN_SITE.test(hostname);
  } catch {
    return false;
  }
}

/** Text of an HTML page: no scripts, styles or tags, entities decoded. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_m, code: string) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** Links on a page whose words promise the venue's size. */
const RELATED_LINK =
  /about|o-nama|onama|o_nama|kontakt|contact|prostor|space|iznajmlj|rent|najam|event|dogadjaj|doga%C4%91aj|događaj|sala|hall|kapacitet|capacity|venue|proslav|booking|rezervac|info/i;

export function relatedLinks(html: string, pageUrl: string): string[] {
  const base = new URL(pageUrl);
  const links = new Set<string>();
  for (const match of html.matchAll(
    /<a\s[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    try {
      const url = new URL(match[1], base);
      if (url.hostname !== base.hostname) continue;
      if (/\.(pdf|jpe?g|png|webp|gif|zip|mp4)$/i.test(url.pathname)) continue;
      if (RELATED_LINK.test(url.pathname) || RELATED_LINK.test(match[2])) {
        url.hash = '';
        links.add(url.toString());
      }
    } catch {
      // Not a link.
    }
  }
  links.delete(base.toString());
  return [...links];
}

/** The path prefixes robots.txt keeps from every crawler. */
export function disallowedPaths(robots: string): string[] {
  const paths: string[] = [];
  let forEveryone = false;
  for (const raw of robots.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const [field, ...rest] = line.split(':');
    const value = rest.join(':').trim();
    if (/^user-agent$/i.test(field)) forEveryone = value === '*';
    else if (forEveryone && /^disallow$/i.test(field) && value) {
      paths.push(value);
    }
  }
  return paths;
}

const FETCH_TIMEOUT_MS = 10000;
const MAX_PAGE_BYTES = 1500000;
/** The part of a page kept on disk; capacities are said near the top. */
const MAX_HTML_CHARS = 300000;
/** The home page and this many related pages per site. */
const MAX_RELATED_PAGES = 3;
const USER_AGENT =
  'TulumCapacityResearch/1.0 (+https://tulum-app.com; venue capacity research)';

const hash = (value: string) =>
  createHash('sha1').update(value).digest('hex').slice(0, 16);

/** Reads websites once: every answer, refusals too, is kept on disk. */
export class SiteReader {
  constructor(private readonly cacheDir: string) {
    mkdirSync(cacheDir, { recursive: true });
  }

  /** A site's home page and its related pages, as text. */
  async readSite(
    siteUrl: string,
  ): Promise<{ pages: SitePage[]; warnings: string[] }> {
    const warnings: string[] = [];
    const home = await this.fetchPage(siteUrl);
    if (!home.html) {
      return { pages: [], warnings: [`${siteUrl}: ${home.error}`] };
    }
    const pages: SitePage[] = [{ url: siteUrl, text: htmlToText(home.html) }];
    for (const url of relatedLinks(home.html, siteUrl).slice(
      0,
      MAX_RELATED_PAGES,
    )) {
      const page = await this.fetchPage(url);
      if (page.html) pages.push({ url, text: htmlToText(page.html) });
      else warnings.push(`${url}: ${page.error}`);
    }
    return { pages, warnings };
  }

  private async fetchPage(
    url: string,
  ): Promise<{ html: string | null; error?: string }> {
    const file = join(this.cacheDir, `${hash(url)}.json`);
    if (existsSync(file)) {
      return JSON.parse(readFileSync(file, 'utf8')) as { html: string | null };
    }
    const answer = await this.download(url);
    writeFileSync(
      file,
      JSON.stringify({ url, at: new Date().toISOString(), ...answer }),
    );
    return answer;
  }

  private robots = new Map<string, Promise<string[]>>();

  private async allowed(url: URL): Promise<boolean> {
    let rules = this.robots.get(url.origin);
    if (!rules) {
      rules = this.get(`${url.origin}/robots.txt`).then(
        (answer) => (answer.ok ? disallowedPaths(answer.body) : []),
        () => [],
      );
      this.robots.set(url.origin, rules);
    }
    const disallowed = await rules;
    return !disallowed.some((path) => url.pathname.startsWith(path));
  }

  private async download(
    url: string,
  ): Promise<{ html: string | null; error?: string }> {
    try {
      const parsed = new URL(url);
      if (!(await this.allowed(parsed))) {
        return { html: null, error: 'robots.txt disallows it' };
      }
      const answer = await this.get(url);
      if (!answer.ok) return { html: null, error: `HTTP ${answer.status}` };
      if (!/html|text/i.test(answer.type)) {
        return { html: null, error: `not a page (${answer.type})` };
      }
      return { html: answer.body.slice(0, MAX_HTML_CHARS) };
    } catch (error) {
      return { html: null, error: (error as Error).message };
    }
  }

  private async get(url: string) {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const buffer = await response.arrayBuffer();
    return {
      ok: response.ok,
      status: response.status,
      type: response.headers.get('content-type') ?? '',
      body: new TextDecoder().decode(buffer.slice(0, MAX_PAGE_BYTES)),
    };
  }
}
