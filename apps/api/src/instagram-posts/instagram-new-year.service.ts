import { Injectable, Logger } from '@nestjs/common';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { addCalendarDays } from '../scrape/shared/scraper.helpers';
import { InstagramGraphService } from './instagram-graph.service';
import {
  DailyUsage,
  estimateDailyUsage,
  NewYearCampaign,
  newYearCampaign,
  newYearCooldowns,
  NewYearCoverage,
  newYearCoverage,
  NewYearPromotion,
  newYearSchedules,
  NewYearSlot,
  newYearSlots,
  nextNewYearSlots,
} from './instagram-new-year-rules';
import { parseSchedule, PostEvent } from './instagram-post-rules';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { PublishingQuota } from './instagram-publishing-budget';
import { parseStorySchedule, storyEventRange } from './instagram-story-rules';
import {
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';

/**
 * A showing the campaign made. The history all jobs share has one row per
 * event, its first showing, so the campaign keeps every showing here, in
 * Redis, for as long as it needs them.
 */
export interface NewYearShowing extends NewYearPromotion {
  /** The run that made it, e.g. feed:new-year:2026-12-05T20:00:mih3k2. */
  runKey: string;
  /** 'unknown' when media_publish gave no clear answer: it may be up. */
  status: 'published' | 'unknown';
  mediaId?: string;
  permalink?: string | null;
}

/** The campaign at a glance, for GET /instagram-new-year/plan. */
export interface NewYearOverview {
  /** New Year's Eve, YYYY-MM-DD. */
  eve: string;
  /** Its slots, "2026-12-03T20:00 ×5", and the entries left out. */
  schedule: { posts: string[]; stories: string[]; invalid: string[] };
  /** The next ten slots of either format. */
  upcoming: { slot: string; format: 'post' | 'story'; events: number }[];
  cooldowns: { feed: number; story: number; lastMinuteFrom: string };
  coverage: NewYearCoverage;
  /** Each campaign day's publications at most, the busiest, and the account's last 24 hours. */
  usage: {
    days: DailyUsage[];
    peak: DailyUsage | null;
    quota: PublishingQuota | null;
  };
  error?: string;
}

interface Ledger {
  showings: NewYearShowing[];
}

/* The campaign's showings outlive it by a month, for the plan. */
const LEDGER_TTL_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The New Year campaign's history and overview: every showing of a New
 * Year's Eve or Day event, from the campaign's own record and the history
 * all jobs share, and how far the campaign has got. Its runs are in the
 * posts' and stories' services; docs/instagram-posts.md has its rules.
 */
@Injectable()
export class InstagramNewYearService {
  private readonly logger = new Logger(InstagramNewYearService.name);

  constructor(
    private readonly redisService: RedisService,
    private readonly history: PublicationHistoryService,
    private readonly data: InstagramPostsDataService,
    private readonly r2Service: R2Service,
    private readonly graph: InstagramGraphService,
  ) {}

  /**
   * Every showing of the campaign's events: its own, and the first showings
   * of any job in the shared history (once each, as the campaign's first
   * showings are in both).
   */
  async promotions(campaign: NewYearCampaign): Promise<NewYearPromotion[]> {
    const [showings, shared] = await Promise.all([
      this.showings(campaign),
      this.sharedPromotions(campaign),
    ]);
    const recorded = new Set(
      showings.map((showing) => `${showing.eventId} ${showing.runKey}`),
    );
    return [
      ...showings.map(promotion),
      ...shared
        .filter((row) => !recorded.has(`${row.eventId} ${row.runKey}`))
        .map(promotion),
    ];
  }

  /** The campaign's own showings, oldest first. */
  async showings(campaign: NewYearCampaign): Promise<NewYearShowing[]> {
    const ledger = await this.redisService.get<Ledger>(ledgerKey(campaign));
    return ledger?.showings ?? [];
  }

  /**
   * Adds showings to the campaign's record. Its runs hold the publishing
   * lock, so no two add at once.
   */
  async record(
    campaign: NewYearCampaign,
    showings: NewYearShowing[],
  ): Promise<void> {
    if (showings.length === 0) return;
    const earlier = await this.showings(campaign);
    const ttlSeconds = Math.ceil(
      (campaign.until.getTime() + LEDGER_TTL_AFTER_MS - Date.now()) / 1000,
    );
    await this.redisService.set(
      ledgerKey(campaign),
      { showings: [...earlier, ...showings] },
      Math.max(ttlSeconds, 24 * 60 * 60),
    );
  }

  /** The schedule, the next slots, the coverage and the API use. Changes nothing. */
  async overview(now = new Date()): Promise<NewYearOverview> {
    const campaign = newYearCampaign(now);
    const schedules = newYearSchedules();
    const cooldowns = newYearCooldowns();
    const label = (slot: NewYearSlot) => `${slot.key} ×${slot.events}`;
    const days = estimateDailyUsage(campaign, schedules, {
      dailyStoryRuns: parseStorySchedule(process.env.INSTAGRAM_STORIES_SCHEDULE)
        .times.length,
      dailyStoryEvents: storyEventRange(process.env.INSTAGRAM_STORIES_EVENTS)
        .max,
      weeklyPostWeekdays: new Set(
        parseSchedule(process.env.INSTAGRAM_POSTS_SCHEDULE).byWeekday.keys(),
      ),
      reelsPerDay: 1,
    });

    const overview: NewYearOverview = {
      eve: campaign.eve,
      schedule: {
        posts: newYearSlots(campaign, schedules.posts.times).map(label),
        stories: newYearSlots(campaign, schedules.stories.times).map(label),
        invalid: [...schedules.posts.invalid, ...schedules.stories.invalid],
      },
      upcoming: [
        ...nextNewYearSlots(now, schedules.posts.times, 10).map((slot) => ({
          slot: slot.key,
          format: 'post' as const,
          events: slot.events,
        })),
        ...nextNewYearSlots(now, schedules.stories.times, 10).map((slot) => ({
          slot: slot.key,
          format: 'story' as const,
          events: slot.events,
        })),
      ]
        .sort((a, b) => a.slot.localeCompare(b.slot))
        .slice(0, 10),
      cooldowns: {
        feed: cooldowns.feed,
        story: cooldowns.story,
        lastMinuteFrom: addCalendarDays(campaign.eve, cooldowns.lastMinuteFrom),
      },
      coverage: newYearCoverage([], []),
      usage: {
        days,
        peak: days.reduce<DailyUsage | null>(
          (busiest, day) =>
            !busiest || day.total > busiest.total ? day : busiest,
          null,
        ),
        quota: null,
      },
    };

    try {
      const [events, promotions, quota] = await Promise.all([
        this.campaignEvents(campaign),
        this.promotions(campaign),
        this.graph.publishingQuota(),
      ]);
      return {
        ...overview,
        coverage: newYearCoverage(events, promotions),
        usage: { ...overview.usage, quota },
      };
    } catch (error) {
      return { ...overview, error: message(error) };
    }
  }

  /* One line per happening: its name, then its fields as JSON, as the
   * stories log theirs. */
  log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`instagram-new-year.${event} ${JSON.stringify(fields)}`);
  }

  /* The campaign's events, started or not: active, at imported venues, with
   * a picture in R2. */
  private async campaignEvents(
    campaign: NewYearCampaign,
  ): Promise<PostEvent[]> {
    const events = await this.data.fetchEvents(campaign.from, campaign.until);
    return events.filter(
      (event) => this.r2Service.extractKeyFromUrl(event.pictureUrl) !== null,
    );
  }

  /* The shared history's rows for the campaign's events: an event's first
   * showing by any job. None while its migration isn't applied. */
  private async sharedPromotions(
    campaign: NewYearCampaign,
  ): Promise<(NewYearPromotion & { runKey: string })[]> {
    try {
      const rows = await this.history.promotedEvents(
        campaign.from,
        campaign.until,
      );
      // The campaign has no reels; a reel's events are shown in its turn.
      return rows.flatMap((row) =>
        row.format === 'reel'
          ? []
          : [
              {
                eventId: row.eventId,
                title: row.title,
                format: row.format,
                at: row.createdAt,
                runKey: row.runKey,
              },
            ],
      );
    } catch (error) {
      if (error instanceof PublicationHistoryMissingError) return [];
      throw error;
    }
  }
}

function promotion({
  eventId,
  title,
  format,
  at,
}: NewYearPromotion): NewYearPromotion {
  return { eventId, title, format, at };
}

/* Each night keeps its own showings, so that an act listed on both isn't
 * held back on the second. */
function ledgerKey(campaign: NewYearCampaign): string {
  return campaign.occasion === 'new-year'
    ? `instagram-new-year:${campaign.year}:showings`
    : `instagram-new-year:${campaign.year}:${campaign.occasion}:showings`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
