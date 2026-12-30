/*
 * Keeps the media IDs of what the API published on Instagram before the
 * ledger (social_media_posts) existed. Their only record is the publishing
 * history, whose rows go with their events: CleanupService deletes events
 * after the Monday and Thursday scrapes, so a carousel's media ID is lost a
 * few days after its events end. This reads the history (feed posts) and
 * the reels' publications, adds what is new to
 * apps/api/instagram-history/media-snapshot.json and writes the report for
 * archiving them by hand (apps/api/instagram-history/README.md). It never
 * drops an entry and never writes to Supabase: its only calls are selects
 * (AGENTS.md). It reads only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * from the env file.
 *
 *   pnpm --dir apps/api instagram:media-snapshot
 *   pnpm --dir apps/api instagram:media-snapshot --env <main checkout>/apps/api/.env
 *   pnpm --dir apps/api instagram:media-snapshot --railway-logs logs.jsonl
 *
 * --railway-logs adds New Year carousels that only the logs name (one whose
 * events had all been shown before leaves no history row): the output of
 * `railway logs -s tulum-api -d --since 3d --json -n 5000`.
 * docs/instagram-content-lifecycle.md#posts-from-before-the-ledger.
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import {
  calendarDateInZone,
  zonedTimeToUtc,
} from '../scrape/shared/scraper.helpers';
import {
  ContentLifecycle,
  ContentSpec,
  newYearContent,
  reelContent,
  weeklyPostContent,
} from './instagram-content-lifecycle';
import { newYearCampaign } from './instagram-new-year-rules';
import { POST_TIME_ZONE } from './instagram-post-rules';

const PAGE_ROWS = 1000;

const SNAPSHOT_FILE = 'instagram-history/media-snapshot.json';
const REPORT_FILE = 'instagram-history/README.md';

/** A post the API published before the ledger, as the snapshot keeps it. */
export interface SnapshotMedia {
  mediaId: string;
  permalink: string | null;
  /** What the ledger would call it. */
  contentType: 'weekly_post' | 'campaign_post' | 'reel';
  /** The post's kind, the campaign's slot, or the reel's theme. */
  kind: string;
  runKey: string;
  publishedAt: string;
  lifecycle: ContentLifecycle;
  /** When the ledger's rules would have it expire. */
  expiresAt: string | null;
  /** The history's rows for it: a carousel's first showings of events. */
  eventRows: number;
  source:
    | 'social_media_publications'
    | 'social_media_video_publications'
    | 'railway-logs';
  /** The first snapshot that had it, YYYY-MM-DD. */
  firstSeen: string;
}

export interface MediaSnapshot {
  about: string;
  /** The days it was taken. */
  snapshots: string[];
  media: SnapshotMedia[];
}

/** A feed post's row in social_media_publications. */
export interface FeedRow {
  media_id: string;
  permalink: string | null;
  run_key: string;
  published_at: string | null;
  created_at: string;
}

/** A reel's row in social_media_video_publications, with its video. */
export interface ReelRow {
  media_id: string;
  permalink: string | null;
  published_at: string | null;
  created_at: string;
  social_media_videos: {
    video_key: string;
    theme: string;
    video_date: string;
  } | null;
}

/** A New Year carousel a log line names. */
export interface LoggedPost {
  mediaId: string;
  permalink: string | null;
  slot: string;
  at: string;
}

const ABOUT =
  'Media the API published on Instagram before social_media_posts existed, kept from the publishing history before its rows go with their events. Taken by src/instagram-posts/instagram-media-snapshot.ts; never edited by hand. These posts are only ever archived by hand (README.md here); nothing deletes them automatically.';

/** The snapshot's entries for the history's feed posts, one per media item. */
export function feedEntries(rows: FeedRow[], today: string): SnapshotMedia[] {
  const byMedia = new Map<string, FeedRow[]>();
  for (const row of rows) {
    byMedia.set(row.media_id, [...(byMedia.get(row.media_id) ?? []), row]);
  }
  return [...byMedia.values()].flatMap((group): SnapshotMedia[] => {
    const first = group[0];
    const publishedAt = earliest(
      group.map((row) => row.published_at ?? row.created_at),
    );
    const post = feedPost(first.run_key, publishedAt);
    if (!post) return [];
    return [
      {
        mediaId: first.media_id,
        permalink: group.find((row) => row.permalink)?.permalink ?? null,
        contentType: post.content.contentType as SnapshotMedia['contentType'],
        kind: post.kind,
        runKey: first.run_key,
        publishedAt,
        lifecycle: post.content.lifecycle,
        expiresAt: post.content.expiresAt?.toISOString() ?? null,
        eventRows: group.length,
        source: 'social_media_publications',
        firstSeen: today,
      },
    ];
  });
}

/** The snapshot's entries for the reels. */
export function reelEntries(rows: ReelRow[], today: string): SnapshotMedia[] {
  return rows.flatMap((row): SnapshotMedia[] => {
    const video = row.social_media_videos;
    if (!video) return [];
    const content = reelContent(video.theme, video.video_date);
    return [
      {
        mediaId: row.media_id,
        permalink: row.permalink,
        contentType: 'reel',
        kind: video.theme,
        runKey: `${video.video_key}:instagram`,
        publishedAt: iso(row.published_at ?? row.created_at),
        lifecycle: content.lifecycle,
        expiresAt: content.expiresAt?.toISOString() ?? null,
        eventRows: 0,
        source: 'social_media_video_publications',
        firstSeen: today,
      },
    ];
  });
}

/**
 * The New Year carousels a Railway log export names: its
 * `instagram-new-year.published` lines of published posts.
 */
export function loggedPosts(log: string): LoggedPost[] {
  return log.split('\n').flatMap((line): LoggedPost[] => {
    let message = line;
    let at: string | null = null;
    try {
      const entry = JSON.parse(line) as {
        message?: string;
        timestamp?: string;
      };
      message = entry.message ?? '';
      at = entry.timestamp ?? null;
    } catch {
      // A plain text line.
    }
    const found = /instagram-new-year\.published (\{.*\})/.exec(message);
    if (!found) return [];
    try {
      const fields = JSON.parse(found[1]) as {
        format?: string;
        status?: string;
        mediaId?: string;
        permalink?: string;
        slot?: string;
      };
      if (
        fields.format !== 'post' ||
        fields.status !== 'published' ||
        !fields.mediaId
      ) {
        return [];
      }
      return [
        {
          mediaId: fields.mediaId,
          permalink: fields.permalink ?? null,
          slot: fields.slot ?? 'manual',
          at: at ? iso(at) : '',
        },
      ];
    } catch {
      return [];
    }
  });
}

/** The snapshot's entries for New Year carousels only the logs name. */
export function loggedEntries(
  posts: LoggedPost[],
  today: string,
): SnapshotMedia[] {
  return posts.flatMap((post): SnapshotMedia[] => {
    const publishedAt = post.at || slotTime(post.slot);
    if (!publishedAt) return [];
    const found = feedPost(`feed:new-year:${post.slot}:logs`, publishedAt);
    if (!found) return [];
    return [
      {
        mediaId: post.mediaId,
        permalink: post.permalink,
        contentType: 'campaign_post',
        kind: found.kind,
        runKey: `feed:new-year:${post.slot}`,
        publishedAt,
        lifecycle: found.content.lifecycle,
        expiresAt: found.content.expiresAt?.toISOString() ?? null,
        eventRows: 0,
        source: 'railway-logs',
        firstSeen: today,
      },
    ];
  });
}

/**
 * The snapshot with the new entries added: an entry already there stays as
 * it was (the history only loses rows over time), and none is dropped.
 */
export function mergeSnapshot(
  previous: MediaSnapshot | null,
  entries: SnapshotMedia[],
  today: string,
): { snapshot: MediaSnapshot; added: SnapshotMedia[] } {
  const media = [...(previous?.media ?? [])];
  const known = new Set(media.map((entry) => entry.mediaId));
  const added: SnapshotMedia[] = [];
  for (const entry of entries) {
    if (known.has(entry.mediaId)) continue;
    known.add(entry.mediaId);
    media.push(entry);
    added.push(entry);
  }
  media.sort(
    (a, b) =>
      a.publishedAt.localeCompare(b.publishedAt) ||
      a.mediaId.localeCompare(b.mediaId),
  );
  const snapshots = [...new Set([...(previous?.snapshots ?? []), today])];
  return { snapshot: { about: ABOUT, snapshots, media }, added };
}

/** The report for archiving the snapshot's posts by hand. */
export function snapshotReport(snapshot: MediaSnapshot, now: Date): string {
  const rows = snapshot.media.map((entry) => {
    const expired = entry.expiresAt
      ? Date.parse(entry.expiresAt) <= now.getTime()
      : false;
    return `| ${belgradeTime(entry.publishedAt)} | ${label(entry)} | ${entry.expiresAt ? belgradeTime(entry.expiresAt) : 'never'} | ${expired ? 'archive' : 'wait'} | ${entry.permalink ? `[open](${entry.permalink})` : 'no link'} | \`${entry.mediaId}\` |`;
  });
  const count = (
    type: SnapshotMedia['contentType'],
    one: string,
    many: string,
  ) => {
    const n = snapshot.media.filter(
      (entry) => entry.contentType === type,
    ).length;
    return `${n} ${n === 1 ? one : many}`;
  };
  return [
    '# Instagram posts from before the ledger',
    '',
    `The ${snapshot.media.length} posts the API published on @tulum_app before`,
    '`social_media_posts` kept a row for each, with the expiry the ledger’s',
    `rules would give them: ${count('weekly_post', 'weekly post', 'weekly posts')},`,
    `${count('campaign_post', 'New Year carousel', 'New Year carousels')} and ${count('reel', 'reel', 'reels')}.`,
    `Snapshots: ${snapshot.snapshots.join(', ')}.`,
    '',
    'Nothing removes these automatically. Archive each one by hand in the',
    'Instagram app once its expiry has passed ("archive"): open the post, tap',
    '⋯, then Archive. Archiving hides it from the grid and keeps its likes,',
    'comments and insights; Your activity → Archived brings it back.',
    '',
    'Generated by `pnpm --dir apps/api instagram:media-snapshot`',
    '(src/instagram-posts/instagram-media-snapshot.ts) from',
    '`media-snapshot.json`; edits here are lost on the next run.',
    `Expiries are as of ${belgradeTime(now.toISOString())} (Belgrade).`,
    '',
    '| Published (Belgrade) | Post | Expires | Now | Link | Media ID |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

/* What the ledger would make of a history run key: feed:<date>:<kind>:<run>
 * or feed:new-year:<slot>:<run>. */
function feedPost(
  runKey: string,
  publishedAt: string,
): { content: ContentSpec; kind: string } | null {
  const newYear = /^feed:new-year:(.+):[^:]+$/.exec(runKey);
  if (newYear) {
    const at = new Date(publishedAt);
    return {
      content: newYearContent(
        'carousel',
        newYearCampaign(at),
        calendarDateInZone(at, POST_TIME_ZONE),
      ),
      kind: `new-year ${newYear[1]}`,
    };
  }
  const weekly = /^feed:(\d{4}-\d{2}-\d{2}):([a-z]+):[^:]+$/.exec(runKey);
  return weekly
    ? { content: weeklyPostContent(weekly[2], weekly[1]), kind: weekly[2] }
    : null;
}

function label(entry: SnapshotMedia): string {
  switch (entry.contentType) {
    case 'reel':
      return `Reel (${entry.kind})`;
    case 'campaign_post':
      return `New Year carousel (${entry.kind.replace('new-year ', '')})`;
    default:
      return entry.kind === 'week' ? 'Week post' : `Weekly ${entry.kind} post`;
  }
}

/* "2026-12-28 18:19" in Belgrade. */
function belgradeTime(isoTime: string): string {
  const at = new Date(isoTime);
  const clock = at.toLocaleTimeString('en-GB', {
    timeZone: POST_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${calendarDateInZone(at, POST_TIME_ZONE)} ${clock}`;
}

/* A New Year slot's time, "2026-12-29T20:00" in Belgrade, as an instant. */
function slotTime(slot: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(slot);
  return match
    ? zonedTimeToUtc(match[1], match[2], POST_TIME_ZONE).toISOString()
    : null;
}

function earliest(times: string[]): string {
  return times.map(iso).sort()[0];
}

function iso(time: string): string {
  return new Date(time).toISOString();
}

/* Only the two Supabase variables, without overriding the shell's: the
 * env file also holds secrets this script has no use for. */
function readEnv(file: string): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match =
      /^\s*(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

/* Every page of a select. */
async function readAll<T>(
  table: string,
  page: (
    from: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await page(from);
    if (error) throw new Error(`Reading ${table}: ${error.message}`);
    const pageRows = (data ?? []) as T[];
    rows.push(...pageRows);
    if (pageRows.length < PAGE_ROWS) return rows;
  }
}

function option(args: string[], name: string): string | null {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + 1] ?? null) : null;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  readEnv(resolve(option(args, '--env') ?? '.env'));
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (apps/api/.env, or --env <file>)',
    );
  }
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const now = new Date();
  const today = calendarDateInZone(now, POST_TIME_ZONE);
  // Selects only, a page at a time.
  const feed = await readAll<FeedRow>('social_media_publications', (from) =>
    db
      .from('social_media_publications')
      .select('media_id, permalink, run_key, published_at, created_at')
      .eq('platform', 'instagram')
      .eq('format', 'feed')
      .not('media_id', 'is', null)
      .order('created_at', { ascending: true })
      .range(from, from + PAGE_ROWS - 1),
  );
  const reels = await readAll<ReelRow>(
    'social_media_video_publications',
    (from) =>
      db
        .from('social_media_video_publications')
        .select(
          'media_id, permalink, published_at, created_at, social_media_videos(video_key, theme, video_date)',
        )
        .eq('platform', 'instagram')
        .not('media_id', 'is', null)
        .order('created_at', { ascending: true })
        .range(from, from + PAGE_ROWS - 1),
  );
  const logs = option(args, '--railway-logs');
  const logged = logs ? loggedPosts(readFileSync(resolve(logs), 'utf8')) : [];

  const file = resolve(SNAPSHOT_FILE);
  const previous = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as MediaSnapshot)
    : null;
  const { snapshot, added } = mergeSnapshot(
    previous,
    [
      ...feedEntries(feed, today),
      ...reelEntries(reels, today),
      ...loggedEntries(logged, today),
    ],
    today,
  );
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
  writeFileSync(resolve(REPORT_FILE), snapshotReport(snapshot, now));

  console.log(
    `Read ${feed.length} feed rows and ${reels.length} reels${logs ? ` and ${logged.length} logged carousels` : ''}; ` +
      `added ${added.length}, ${snapshot.media.length} in ${SNAPSHOT_FILE}.`,
  );
  for (const entry of added) {
    console.log(`  + ${entry.publishedAt} ${label(entry)} ${entry.mediaId}`);
  }
}

if (require.main === module) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
