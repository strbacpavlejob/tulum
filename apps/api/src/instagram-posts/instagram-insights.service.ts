import { Injectable, Logger } from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';
import {
  AccountMedia,
  InstagramApiError,
  InstagramGraphService,
  instagramErrorMessage,
} from './instagram-graph.service';
import {
  BASIC_METRICS,
  dueCapture,
  InsightsCapture,
  InsightsProduct,
  insightsEnabled,
  insightsProduct,
  isPermissionError,
  isTooFewViewers,
  isUnsupportedMetric,
  metricsFor,
} from './instagram-insights-rules';

/*
 * Reads Instagram's insights of the account's posts, two days and a week
 * after each went up, into social_media_post_insights
 * (migrations/20270102150000_social_media_post_insights.sql), so that posts
 * can be compared by reach, shares, saves and follows. It reads Instagram
 * and writes only that table: nothing is published, changed or taken down.
 * Until the token has instagram_manage_insights every read is refused, and
 * a run stops at the first refusal with one log line.
 * docs/instagram-posts.md#insights.
 */

const TABLE = 'social_media_post_insights';

const MIGRATION = 'migrations/20270102150000_social_media_post_insights.sql';

const PLATFORM = 'instagram';

/* The account's posts listed per run: years of them at today's pace. */
const MAX_MEDIA = 1_000;

/* Posts read per run: enough for the first run to read every post so far,
 * far below Instagram's rate limits. */
export const INSIGHTS_PER_RUN = 60;

const PAGE_ROWS = 1_000;

/** A post's insights read in a run. */
export interface InsightsCaptureRow {
  mediaId: string;
  capture: InsightsCapture;
  metrics: Record<string, number>;
}

export interface InsightsRun {
  /** Posts whose insights were asked for. */
  checked: number;
  stored: InsightsCaptureRow[];
  /** Posts due beyond this run's share, read by the next one. */
  left: number;
  /** Why the run did nothing, or stopped. */
  skipped?: 'off' | 'not-configured' | 'table-missing' | 'no-permission';
}

/** A row of the table, as the admin route lists it. */
export interface StoredInsights {
  mediaId: string;
  mediaProductType: InsightsProduct;
  mediaType: string | null;
  permalink: string | null;
  publishedAt: string;
  capture: InsightsCapture;
  capturedAt: string;
  metrics: Record<string, number>;
}

/** social_media_post_insights isn't there: its migration isn't applied. */
export class InsightsTableMissingError extends Error {
  constructor() {
    super(`${TABLE} is missing: apply ${MIGRATION}`);
  }
}

interface DueRead {
  media: AccountMedia & { timestamp: string };
  product: InsightsProduct;
  capture: InsightsCapture;
}

@Injectable()
export class InstagramInsightsService {
  private readonly logger = new Logger(InstagramInsightsService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly graph: InstagramGraphService,
  ) {}

  /** Reads the insights of the posts that are due: the daily run. */
  async captureDue(now = new Date()): Promise<InsightsRun> {
    const run: InsightsRun = { checked: 0, stored: [], left: 0 };
    if (!insightsEnabled(process.env.INSTAGRAM_INSIGHTS)) {
      return { ...run, skipped: 'off' };
    }
    if (!this.graph.isConfigured()) {
      return { ...run, skipped: 'not-configured' };
    }

    let captured: Map<string, Set<InsightsCapture>>;
    try {
      captured = await this.captured();
    } catch (error) {
      if (error instanceof InsightsTableMissingError) {
        return { ...run, skipped: 'table-missing' };
      }
      throw error;
    }

    const due = dueReads(await this.graph.allMedia(MAX_MEDIA), captured, now);
    run.left = Math.max(0, due.length - INSIGHTS_PER_RUN);
    for (const read of due.slice(0, INSIGHTS_PER_RUN)) {
      run.checked++;
      let metrics: Record<string, number>;
      try {
        metrics = await this.read(read);
      } catch (error) {
        if (error instanceof InstagramApiError && isPermissionError(error)) {
          this.log('warn', 'no-permission', {
            error: instagramErrorMessage(error),
          });
          return { ...run, skipped: 'no-permission' };
        }
        this.log('warn', 'read-failed', {
          mediaId: read.media.mediaId,
          capture: read.capture,
          error: instagramErrorMessage(error),
        });
        continue;
      }
      try {
        await this.store(read, metrics, now);
      } catch (error) {
        if (error instanceof InsightsTableMissingError) {
          return { ...run, skipped: 'table-missing' };
        }
        this.log('warn', 'store-failed', {
          mediaId: read.media.mediaId,
          capture: read.capture,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
      run.stored.push({
        mediaId: read.media.mediaId,
        capture: read.capture,
        metrics,
      });
    }
    if (run.checked > 0) {
      this.log('log', 'run', {
        checked: run.checked,
        stored: run.stored.length,
        left: run.left,
      });
    }
    return run;
  }

  /** The newest captures, for the admin route. */
  async list(limit: number): Promise<StoredInsights[]> {
    const { data, error } = await this.client()
      .from(TABLE)
      .select(
        'media_id,media_product_type,media_type,permalink,published_at,capture,captured_at,metrics',
      )
      .eq('platform', PLATFORM)
      .order('published_at', { ascending: false })
      .order('capture', { ascending: true })
      .limit(limit);
    if (error) throw tableError(error, 'read');
    return ((data ?? []) as InsightsRow[]).map((row) => ({
      mediaId: row.media_id,
      mediaProductType: row.media_product_type,
      mediaType: row.media_type,
      permalink: row.permalink,
      publishedAt: row.published_at,
      capture: row.capture,
      capturedAt: row.captured_at,
      metrics: row.metrics ?? {},
    }));
  }

  /* A post's insights. Instagram refuses the whole request for one metric
   * the post doesn't support, so that one asks again for the basic ones;
   * a post with too few viewers has none to give. */
  private async read(read: DueRead): Promise<Record<string, number>> {
    try {
      return await this.graph.mediaInsights(
        read.media.mediaId,
        metricsFor(read.product),
      );
    } catch (error) {
      if (!(error instanceof InstagramApiError)) throw error;
      if (isTooFewViewers(error)) return {};
      if (isUnsupportedMetric(error)) {
        return this.graph.mediaInsights(read.media.mediaId, BASIC_METRICS);
      }
      throw error;
    }
  }

  /* The captures the table has, by media ID. */
  private async captured(): Promise<Map<string, Set<InsightsCapture>>> {
    const captured = new Map<string, Set<InsightsCapture>>();
    for (let from = 0; ; from += PAGE_ROWS) {
      const { data, error } = await this.client()
        .from(TABLE)
        .select('media_id,capture')
        .eq('platform', PLATFORM)
        .order('media_id', { ascending: true })
        .order('capture', { ascending: true })
        .range(from, from + PAGE_ROWS - 1);
      if (error) throw tableError(error, 'read');
      const rows = (data ?? []) as Pick<InsightsRow, 'media_id' | 'capture'>[];
      for (const row of rows) {
        const captures = captured.get(row.media_id) ?? new Set();
        captures.add(row.capture);
        captured.set(row.media_id, captures);
      }
      if (rows.length < PAGE_ROWS) return captured;
    }
  }

  /* A capture, once: a second run's row for it is skipped. */
  private async store(
    read: DueRead,
    metrics: Record<string, number>,
    now: Date,
  ): Promise<void> {
    const { error } = await this.client().from(TABLE).upsert(
      {
        platform: PLATFORM,
        media_id: read.media.mediaId,
        media_product_type: read.product,
        media_type: read.media.mediaType,
        permalink: read.media.permalink,
        published_at: read.media.timestamp,
        capture: read.capture,
        captured_at: now.toISOString(),
        metrics,
      },
      { onConflict: 'platform,media_id,capture', ignoreDuplicates: true },
    );
    if (error) throw tableError(error, 'write');
  }

  private client() {
    return this.supabaseService.getClient();
  }

  private log(level: 'log' | 'warn', event: string, fields: unknown): void {
    this.logger[level](`instagram-insights.${event} ${JSON.stringify(fields)}`);
  }
}

interface InsightsRow {
  media_id: string;
  media_product_type: InsightsProduct;
  media_type: string | null;
  permalink: string | null;
  published_at: string;
  capture: InsightsCapture;
  captured_at: string;
  metrics: Record<string, number> | null;
}

/**
 * The reads due now, oldest post first: every feed post and reel with a
 * time, each with the capture it is due (instagram-insights-rules.ts).
 */
export function dueReads(
  media: readonly AccountMedia[],
  captured: ReadonlyMap<string, ReadonlySet<InsightsCapture>>,
  now: Date,
): DueRead[] {
  return media
    .flatMap((item): DueRead[] => {
      const product = insightsProduct(item);
      if (!product || !item.timestamp) return [];
      const capture = dueCapture(
        item.timestamp,
        captured.get(item.mediaId) ?? new Set(),
        now,
      );
      return capture
        ? [{ media: { ...item, timestamp: item.timestamp }, product, capture }]
        : [];
    })
    .sort(
      (a, b) =>
        Date.parse(a.media.timestamp) - Date.parse(b.media.timestamp) ||
        a.media.mediaId.localeCompare(b.media.mediaId),
    );
}

function tableError(
  error: { code?: string; message: string },
  what: 'read' | 'write',
): Error {
  return isMissingTableOrColumn(error)
    ? new InsightsTableMissingError()
    : new Error(`Couldn't ${what} ${TABLE}: ${error.message}`);
}
