import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { downloadPicture } from '../common/download-picture';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';
import {
  ContentLedgerMissingError,
  InstagramContentLedgerService,
} from './instagram-content-ledger.service';
import { venueFeatureContent } from './instagram-content-lifecycle';
import { COPY, instagramLanguage } from './instagram-copy';
import {
  InstagramGraphService,
  PublishResult,
} from './instagram-graph.service';
import { hasNewYearPostOn, newYearSchedules } from './instagram-new-year-rules';
import { POST_TIME_ZONE } from './instagram-post-rules';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { dailyLimit, publishingAllowance } from './instagram-publishing-budget';
import {
  renderVenueFeature,
  VenueFeatureImage,
  venueFeatureAltText,
} from './instagram-slides';
import {
  buildVenueFeatureCaption,
  featureCandidates,
  FeatureVenue,
  MIN_PICTURE_SIZE,
  parseVenueFeatureSchedule,
  VenueFeatureSchedule,
  venueFeatureKey,
  venueFeatureMentions,
  venueFeatureWords,
} from './instagram-venue-feature-rules';

/*
 * The evergreen venue features (docs/instagram-content-lifecycle.md#venue-features):
 * on the days INSTAGRAM_VENUE_FEATURES_SCHEDULE names, one imported venue
 * that was never featured, the most followed first, as one picture that
 * stays up for good. A venue is featured once: the ledger's dedupe key
 * holds its handle (or its row), so without the ledger nothing goes out.
 * It steps aside on the New Year campaign's carousel days, and gives way
 * to every other post in the account's daily budget.
 */

export type VenueFeatureOutcome =
  | 'published'
  /** Dry run: drawn and stored to look at; nothing went out. */
  | 'previewed'
  | 'already-published'
  | 'in-progress'
  | 'nothing-scheduled'
  /** The New Year campaign posts a carousel today. */
  | 'campaign-day'
  /** Instagram, R2 or the ledger isn't set up. */
  | 'not-configured'
  | 'over-budget'
  /** Every venue was featured, or none has a usable picture. */
  | 'no-venue'
  | 'failed'
  | 'unknown';

export interface VenueFeatureRun {
  date: string;
  dryRun: boolean;
  outcome: VenueFeatureOutcome;
  venue?: Pick<
    FeatureVenue,
    'id' | 'name' | 'address' | 'instagramHandle' | 'group'
  >;
  caption?: string;
  /** A dry run's picture, to look at. */
  imageUrl?: string;
  mediaId?: string;
  permalink?: string | null;
  /** Venues passed over this run, and why. */
  skipped: { venueId: string; name: string; why: string }[];
  error?: string;
}

/** What happened to a day's feature, so that it goes out once. */
export interface FeatureRecord {
  status: 'publishing' | 'published' | 'unknown';
  at: string;
  venueId?: string;
  mediaId?: string;
  permalink?: string | null;
}

const RECORD_KEY_PREFIX = 'instagram-venue-features:published';

/* A claim outlives a run that dies, not the next hourly one. */
const CLAIM_TTL_SECONDS = 50 * 60;
const RECORD_TTL_SECONDS = 3 * 24 * 60 * 60;

/* Venues tried a run, when pictures won't download or are too small. */
const PICK_TRIES = 5;

const FOLDER = 'instagram-venue-features/';
const PREVIEW_FOLDER = 'instagram-venue-features/preview/';

@Injectable()
export class InstagramVenueFeaturesService {
  private readonly logger = new Logger(InstagramVenueFeaturesService.name);

  constructor(
    private readonly data: InstagramPostsDataService,
    private readonly graph: InstagramGraphService,
    private readonly r2Service: R2Service,
    private readonly redisService: RedisService,
    private readonly ledger: InstagramContentLedgerService,
  ) {}

  /** The cron's run: today's feature, on a scheduled day that isn't a campaign's. */
  async publishScheduled(now = new Date()): Promise<VenueFeatureRun> {
    const date = calendarDateInZone(now, POST_TIME_ZONE);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (!this.schedule().weekdays.has(weekday)) {
      return emptyRun(date, 'nothing-scheduled');
    }
    if (hasNewYearPostOn(date, now, newYearSchedules().posts.times)) {
      return emptyRun(date, 'campaign-day');
    }
    return this.publish({ now });
  }

  /**
   * A feature now, under the same rules, once a day. With dryRun the
   * picture is drawn and stored to look at, and nothing goes out.
   */
  async publish({
    dryRun = false,
    now = new Date(),
  }: { dryRun?: boolean; now?: Date } = {}): Promise<VenueFeatureRun> {
    const date = calendarDateInZone(now, POST_TIME_ZONE);
    const run: VenueFeatureRun = { ...emptyRun(date, 'failed'), dryRun };
    if (!this.r2Service.isConfigured()) {
      return { ...run, outcome: 'not-configured', error: 'R2 is not set up' };
    }
    if (!dryRun && !this.graph.isConfigured()) {
      return {
        ...run,
        outcome: 'not-configured',
        error: 'INSTAGRAM_ACCESS_TOKEN is not set',
      };
    }

    const key = `${RECORD_KEY_PREFIX}:${date}`;
    if (!dryRun) {
      const record = await this.redisService.get<FeatureRecord>(key);
      if (record) return recorded(run, record);
    }

    let featured: Set<string>;
    try {
      featured = await this.ledger.activeDedupeKeys('venue_feature');
    } catch (error) {
      // Without the ledger a venue could be featured twice.
      if (!(error instanceof ContentLedgerMissingError)) throw error;
      return { ...run, outcome: 'not-configured', error: error.message };
    }

    if (!dryRun) {
      const quota = await this.graph.publishingQuota();
      const limit = dailyLimit(process.env.INSTAGRAM_DAILY_LIMIT);
      if (publishingAllowance(quota, 'evergreen', 1, limit) === 0) {
        this.log('warn', 'publishing-limit', { date, ...quota });
        return { ...run, outcome: 'over-budget' };
      }
    }

    const picked = await this.pick(featured, run);
    if (!picked) {
      this.log('warn', 'no-venue', { date, skipped: run.skipped });
      return { ...run, outcome: 'no-venue' };
    }
    const { venue, picture } = picked;
    const language = instagramLanguage();
    const image: VenueFeatureImage = {
      venue,
      picture,
      ...venueFeatureWords(language),
    };
    const caption = buildVenueFeatureCaption(
      venue,
      COPY[language].groups[venue.group],
      date,
      language,
      venueFeatureMentions(process.env.INSTAGRAM_VENUE_FEATURE_MENTIONS),
    );
    Object.assign(run, { venue: summary(venue), caption });

    if (dryRun) {
      await this.deleteFolder(PREVIEW_FOLDER);
      const imageUrl = await this.r2Service.uploadBuffer(
        `${PREVIEW_FOLDER}${date}-${venue.id}.jpg`,
        await renderVenueFeature(image, language),
        'image/jpeg',
      );
      return { ...run, outcome: 'previewed', imageUrl };
    }

    const claimed = await this.redisService.setIfAbsent(
      key,
      { status: 'publishing', at: now.toISOString(), venueId: venue.id },
      CLAIM_TTL_SECONDS,
    );
    if (claimed === null) {
      return { ...run, error: "Redis didn't answer, so nothing was posted" };
    }
    if (!claimed) {
      return recorded(run, await this.redisService.get<FeatureRecord>(key));
    }

    const entry = await this.ledger.begin({
      content: venueFeatureContent(date),
      runKey: `venue-feature:${date}:${Date.now().toString(36)}`,
      caption,
      events: [],
      venue: { ...summary(venue), followers: venue.followers },
      dedupeKey: venueFeatureKey(venue),
      startedAt: now,
    });
    if (!entry) {
      await this.redisService.del(key);
      const error =
        "The ledger couldn't record the feature, so it wasn't published (a venue is featured once)";
      this.log('error', 'not-recorded', { date, venueId: venue.id, error });
      return { ...run, error };
    }

    await this.graph.renewTokenIfDue(now);
    const folder = `${FOLDER}${date}-${venue.id}/`;
    let result: PublishResult;
    try {
      const imageUrl = await this.r2Service.uploadBuffer(
        `${folder}01.jpg`,
        await renderVenueFeature(image, language),
        'image/jpeg',
      );
      result = await this.graph.publishImage(
        imageUrl,
        caption,
        venueFeatureAltText(image),
      );
    } catch (error) {
      result = {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      // Instagram keeps its own copy once the container is ready.
      await this.deleteFolder(folder);
    }
    await this.ledger.settle(entry, result);
    return this.record(key, venue, run, result, now);
  }

  /** What today's feature would show, and the schedule. Changes nothing. */
  async plan(now = new Date()) {
    const date = calendarDateInZone(now, POST_TIME_ZONE);
    const schedule = this.schedule();
    let featured: Set<string> | null = null;
    let error: string | undefined;
    try {
      featured = await this.ledger.activeDedupeKeys('venue_feature');
    } catch (failure) {
      if (!(failure instanceof ContentLedgerMissingError)) throw failure;
      error = failure.message;
    }
    const venues = await this.data.fetchFeatureVenues();
    const next = featureCandidates(venues, featured ?? new Set());
    return {
      date,
      schedule: [...schedule.weekdays].sort(),
      campaignDay: hasNewYearPostOn(date, now, newYearSchedules().posts.times),
      configured: {
        instagram: this.graph.isConfigured(),
        r2: this.r2Service.isConfigured(),
        ledger: featured !== null,
      },
      featured: featured?.size ?? 0,
      venuesLeft: next.length,
      next: next.slice(0, 10).map(summary),
      record: await this.redisService.get<FeatureRecord>(
        `${RECORD_KEY_PREFIX}:${date}`,
      ),
      ...(error ? { error } : {}),
    };
  }

  /* The next venue whose picture downloads and is big enough. */
  private async pick(
    featured: Set<string>,
    run: VenueFeatureRun,
  ): Promise<{ venue: FeatureVenue; picture: Buffer } | null> {
    const candidates = featureCandidates(
      await this.data.fetchFeatureVenues(),
      featured,
    );
    for (const venue of candidates.slice(0, PICK_TRIES)) {
      const download = await downloadPicture(venue.pictureUrl);
      if ('error' in download) {
        run.skipped.push({
          venueId: venue.id,
          name: venue.name,
          why: download.error,
        });
        continue;
      }
      const { width = 0, height = 0 } = await sharp(
        download.picture,
      ).metadata();
      if (Math.min(width, height) < MIN_PICTURE_SIZE) {
        run.skipped.push({
          venueId: venue.id,
          name: venue.name,
          why: `its picture is ${width}×${height}`,
        });
        continue;
      }
      return { venue, picture: download.picture };
    }
    return null;
  }

  private async record(
    key: string,
    venue: FeatureVenue,
    run: VenueFeatureRun,
    result: PublishResult,
    now: Date,
  ): Promise<VenueFeatureRun> {
    if (result.status === 'failed') {
      await this.redisService.del(key);
      this.log('error', 'failed', { venueId: venue.id, error: result.error });
      return { ...run, outcome: 'failed', error: result.error };
    }
    const record: FeatureRecord =
      result.status === 'published'
        ? {
            status: 'published',
            at: now.toISOString(),
            venueId: venue.id,
            mediaId: result.mediaId,
            permalink: result.permalink,
          }
        : { status: 'unknown', at: now.toISOString(), venueId: venue.id };
    await this.redisService.set(key, record, RECORD_TTL_SECONDS);
    if (result.status === 'unknown') {
      this.log('error', 'unknown', { venueId: venue.id, error: result.error });
      return { ...run, outcome: 'unknown', error: result.error };
    }
    this.log('log', 'published', {
      venueId: venue.id,
      mediaId: result.mediaId,
      permalink: result.permalink,
    });
    return {
      ...run,
      outcome: 'published',
      mediaId: result.mediaId,
      permalink: result.permalink,
    };
  }

  private schedule(): VenueFeatureSchedule {
    const schedule = parseVenueFeatureSchedule(
      process.env.INSTAGRAM_VENUE_FEATURES_SCHEDULE,
    );
    if (schedule.invalid.length > 0) {
      this.logger.warn(
        `INSTAGRAM_VENUE_FEATURES_SCHEDULE: left out ${schedule.invalid.join(', ')}`,
      );
    }
    return schedule;
  }

  private async deleteFolder(folder: string): Promise<void> {
    try {
      await this.r2Service.deleteFolder(folder);
    } catch (error) {
      this.log('warn', 'picture-not-deleted', {
        folder,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](
      `instagram-venue-features.${event} ${JSON.stringify(fields)}`,
    );
  }
}

function emptyRun(date: string, outcome: VenueFeatureOutcome): VenueFeatureRun {
  return { date, dryRun: false, outcome, skipped: [] };
}

function recorded(
  run: VenueFeatureRun,
  record: FeatureRecord | null,
): VenueFeatureRun {
  return {
    ...run,
    outcome:
      record?.status === 'publishing' ? 'in-progress' : 'already-published',
    mediaId: record?.mediaId,
    permalink: record?.permalink,
  };
}

function summary(venue: FeatureVenue) {
  return {
    id: venue.id,
    name: venue.name,
    address: venue.address,
    instagramHandle: venue.instagramHandle,
    group: venue.group,
  };
}
