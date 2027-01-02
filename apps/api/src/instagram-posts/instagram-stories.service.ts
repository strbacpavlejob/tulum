import { Injectable, Logger } from '@nestjs/common';
import { downloadPicture } from '../common/download-picture';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';
import {
  InstagramContentLedgerService,
  LedgerEntry,
  ledgerEvent,
} from './instagram-content-ledger.service';
import {
  ContentSpec,
  newYearContent,
  storyContent,
} from './instagram-content-lifecycle';
import {
  InstagramGraphService,
  PublishResult,
} from './instagram-graph.service';
import { InstagramLanguage, instagramLanguage } from './instagram-copy';
import {
  DEFAULT_STORY_EVENTS,
  dueNewYearSlot,
  NewYearCampaign,
  newYearCampaign,
  NewYearCooldowns,
  newYearCooldowns,
  NewYearPromotion,
  newYearReservation,
  NewYearSchedule,
  newYearSchedules,
  NewYearSlot,
  newYearStoryDay,
  newYearStoryWindow,
  NewYearTiers,
  newYearTiers,
  nextNewYearSlots,
  pickNewYearStories,
  withoutReserved,
} from './instagram-new-year-rules';
import { InstagramNewYearService } from './instagram-new-year.service';
import {
  byStart,
  EventGroup,
  EventWindow,
  POST_TIME_ZONE,
  PostEvent,
  venueTagsEnabled,
  withoutPromoted,
} from './instagram-post-rules';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { publishDelay } from './instagram-publish-delay';
import {
  dailyLimit,
  PublishingPriority,
  publishingAllowance,
} from './instagram-publishing-budget';
import { withPublishingLock } from './instagram-publishing-lock';
import { renderStory, SlideLook } from './instagram-slides';
import {
  dueSlot,
  hasStoryTitle,
  nextSlot,
  parseStoryMentions,
  parseStorySchedule,
  pickStoryEvents,
  retryAt,
  storyCount,
  storyDay,
  StoryEventRange,
  storyEventRange,
  storyMentions,
  StorySchedule,
  StorySlot,
  storyWindow,
  storyWindowHours,
} from './instagram-story-rules';
import {
  belowVenueLimit,
  promotedIn,
  venuePromotionCounts,
  venueWeeklyLimit,
} from './instagram-promotion-rules';
import {
  Publication,
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';

export type InstagramStoryOutcome =
  /** At least one story went out. */
  | 'published'
  /** Dry run: the stories were drawn and stored to look at. */
  | 'previewed'
  /** No event can have a story: none is coming up, or all are promoted. */
  | 'nothing-to-publish'
  /** The account is at Instagram's publishing limit for 24 hours. */
  | 'over-budget'
  /** The slot's run is done, or may be. */
  | 'already-done'
  /** Another run is publishing now. */
  | 'in-progress'
  /** A failed slot waits for its next try. */
  | 'waiting'
  /** INSTAGRAM_ACCESS_TOKEN, R2 or the history table isn't set up. */
  | 'not-configured'
  | 'failed'
  /** media_publish got no clear answer: look at the account. */
  | 'unknown';

export interface StoryResult {
  eventId: string;
  title: string;
  venue: string;
  group: EventGroup;
  startsAt: string;
  /** "Tonight", "Tomorrow", "Saturday", as the story says. */
  day: string;
  status: PublishResult['status'] | 'previewed' | 'skipped';
  mediaId?: string;
  permalink?: string | null;
  /** A dry run's story, to look at. */
  imageUrl?: string;
  error?: string;
}

export interface InstagramStoryRun {
  /** The slot ("2026-11-27T10:00"), or "manual". */
  slot: string;
  dryRun: boolean;
  outcome: InstagramStoryOutcome;
  /** Events that could have had a story. */
  eligible: number;
  stories: StoryResult[];
  /** The slot's tries so far, failed ones included. */
  attempts?: number;
  /** When a failed slot is tried again. */
  retryAt?: string;
  error?: string;
}

/** What happened to a slot, so that no later tick runs it again. */
export interface StorySlotRecord {
  status: 'done' | 'retrying';
  outcome: InstagramStoryOutcome;
  at: string;
  attempts: number;
  retryAt?: string;
  stories: { eventId: string; mediaId?: string; permalink?: string | null }[];
  error?: string;
}

export interface PlannedStoryEvent {
  id: string;
  title: string;
  venue: string;
  group: EventGroup;
  startsAt: string;
  day: string;
}

export interface InstagramStoryPlan {
  /** Belgrade times, from INSTAGRAM_STORIES_SCHEDULE or the default. */
  schedule: string[];
  windowHours: number;
  events: StoryEventRange;
  configured: { instagram: boolean; r2: boolean; history: boolean };
  /** The slot running now, if one is, and its record. */
  dueSlot: { slot: string; record: StorySlotRecord | null } | null;
  nextSlot: string | null;
  /** The events a run now could show. */
  eligible: PlannedStoryEvent[];
  /** A random pick from them, as a run now might make. */
  samplePick: PlannedStoryEvent[];
  /** The last day's stories, newest first. */
  recentStories: {
    eventId: string;
    title: string;
    status: string;
    at: string;
  }[];
  error?: string;
}

export interface NewYearStoryPlan {
  configured: { instagram: boolean; r2: boolean; history: boolean };
  dueSlot: { slot: string; record: StorySlotRecord | null } | null;
  nextSlot: string | null;
  /** Events a run of the due or next slot shows. */
  events: number;
  /** The events a campaign run now could show… */
  eligible: number;
  /** …of which never shown… */
  unshown: number;
  /** …and those left out: shown today, or too recently in a story. */
  held: { shownToday: number; coolingDown: number };
  /** A random pick, as a run now might make. */
  samplePick: PlannedStoryEvent[];
  error?: string;
}

interface Candidates {
  eligible: PostEvent[];
  recent: Publication[];
  recentVenueIds: Set<string>;
}

interface EventWithPicture {
  event: PostEvent;
  picture: Buffer;
}

/* Picks `count` events from the pool, `picked` being the run's earlier
 * picks; only the new ones come back. */
type StoryPicker = (
  pool: readonly PostEvent[],
  count: number,
  picked: readonly PostEvent[],
) => PostEvent[];

/* A run's stories: the daily ones', or the New Year campaign's. Both go
 * out the same way (run). */
interface StoryRunSpec {
  /** "2026-11-27T10:00", "new-year:2026-12-28T12:00" or "manual". */
  slot: string;
  /** The run's key in the history and folder in R2, before its id. */
  runKey: string;
  folder: string;
  /** What its stories are in the ledger: ephemeral. */
  content: ContentSpec;
  window: EventWindow;
  /** Events it leaves out: the New Year campaign's, for the daily stories. */
  reserved: EventWindow | null;
  /** How many stories it shows. */
  count: () => number;
  /** What a story calls its event's day. */
  day: (startsAt: string) => string;
  look: SlideLook;
  /** The language of its stories: INSTAGRAM_LANGUAGE's. */
  language: InstagramLanguage;
  /** Which content it is, for Instagram's publishing limit. */
  priority: PublishingPriority;
  /**
   * A New Year campaign's run. The campaign shows events again, so events
   * the history has stay candidates, its claims only record first
   * showings, and its own record keeps every showing.
   */
  newYear?: { campaign: NewYearCampaign; cooldowns: NewYearCooldowns };
}

const SLOT_KEY_PREFIX = 'instagram-stories:slot';
const NEW_YEAR_SLOT_KEY_PREFIX = 'instagram-stories:new-year-slot';

/* A done slot's record outlives its day; a failed one's lasts until its
 * tries are over. */
const DONE_TTL_SECONDS = 3 * 24 * 60 * 60;
const RETRYING_TTL_SECONDS = 2 * 60 * 60;

/* The last day's stories steer the picks to other venues. */
const RECENT_STORIES_MS = 24 * 60 * 60 * 1000;

/* How many times events whose picture won't download, or that another run
 * took, are swapped for other picks. */
const PICK_ROUNDS = 3;

/* Pictures stay in R2 only while Instagram fetches them; a dry run's stay
 * until the next dry run. */
const STORIES_FOLDER = 'instagram-stories/';
const PREVIEW_FOLDER = 'instagram-stories/preview/';

/**
 * Instagram Stories of the next two days' events, three times a day: picks
 * two or three events at random, draws a 9:16 story for each, stores it in
 * R2 for Instagram to fetch, and publishes it. An event is promoted once:
 * the history it shares with the weekly posts records it before its story
 * goes out, and marks it published once Instagram confirms. The New Year
 * campaign's stories go out the same way, at its own times, and may show an
 * event again after a cooldown; the daily ones leave its events to it.
 * Rules and settings are in docs/instagram-posts.md.
 */
@Injectable()
export class InstagramStoriesService {
  private readonly logger = new Logger(InstagramStoriesService.name);

  /* The picks' chance; the specs replace it. */
  private random: () => number = Math.random;

  constructor(
    private readonly data: InstagramPostsDataService,
    private readonly history: PublicationHistoryService,
    private readonly graph: InstagramGraphService,
    private readonly r2Service: R2Service,
    private readonly redisService: RedisService,
    private readonly newYear: InstagramNewYearService,
    private readonly ledger: InstagramContentLedgerService,
  ) {}

  /**
   * The cron's run: publishes the due slot's stories, unless the slot is
   * done or waiting for its next try. Null when no slot is due.
   */
  async publishDueStories(now = new Date()): Promise<InstagramStoryRun | null> {
    const slot = dueSlot(now, this.schedule().times, publishDelay('stories'));
    if (!slot) return null;
    return this.publishSlot(
      slot,
      `${SLOT_KEY_PREFIX}:${slot.key}`,
      now,
      this.dailyRun(slot.key, now),
    );
  }

  /**
   * The New Year campaign's cron run: publishes its due slot's stories,
   * like publishDueStories does the daily ones'. Null when no slot is due.
   */
  async publishDueNewYearStories(
    now = new Date(),
  ): Promise<InstagramStoryRun | null> {
    const slot = dueNewYearSlot(
      now,
      this.newYearSchedule().times,
      publishDelay('new-year'),
    );
    if (!slot) return null;
    const run = await this.publishSlot(
      slot,
      `${NEW_YEAR_SLOT_KEY_PREFIX}:${slot.key}`,
      now,
      this.newYearRun(slot, now),
    );
    if (
      run.outcome === 'nothing-to-publish' ||
      run.outcome === 'over-budget' ||
      run.outcome === 'not-configured'
    ) {
      this.newYear.log('log', 'slot-skipped', {
        format: 'story',
        slot: slot.key,
        reason: run.outcome,
        eligible: run.eligible,
        error: run.error,
      });
    }
    return run;
  }

  /**
   * Publishes a run's stories now, outside the schedule. With dryRun they
   * are drawn and stored in R2 to look at, and nothing goes out. No event
   * is promoted twice either way.
   */
  async publish({
    dryRun = false,
    now = new Date(),
  }: { dryRun?: boolean; now?: Date } = {}): Promise<InstagramStoryRun> {
    return this.publishNow(this.dailyRun('manual', now), now, dryRun);
  }

  /**
   * Like publish, a run of the New Year campaign's stories. A dry run
   * writes no history and uses no slot.
   */
  async publishNewYearStories({
    dryRun = false,
    now = new Date(),
  }: { dryRun?: boolean; now?: Date } = {}): Promise<InstagramStoryRun> {
    return this.publishNow(this.newYearRun(null, now), now, dryRun);
  }

  /** The schedule, the due slot and the events a run now could show. */
  async plan(now = new Date()): Promise<InstagramStoryPlan> {
    const schedule = this.schedule();
    const delay = publishDelay('stories');
    const slot = dueSlot(now, schedule.times, delay);
    const plan: InstagramStoryPlan = {
      schedule: schedule.times,
      windowHours: windowHours(),
      events: eventRange(),
      configured: {
        instagram: this.graph.isConfigured(),
        r2: this.r2Service.isConfigured(),
        history: true,
      },
      dueSlot: slot
        ? {
            slot: slot.key,
            record: await this.redisService.get<StorySlotRecord>(
              `${SLOT_KEY_PREFIX}:${slot.key}`,
            ),
          }
        : null,
      nextSlot: nextSlot(now, schedule.times, delay)?.key ?? null,
      eligible: [],
      samplePick: [],
      recentStories: [],
    };

    try {
      const spec = this.dailyRun('manual', now);
      const candidates = await this.candidates(spec, now);
      const pick = this.picker(
        spec,
        candidates,
        [],
        now,
      )(candidates.eligible, spec.count(), []);
      return {
        ...plan,
        eligible: candidates.eligible.map((event) => plannedEvent(event, spec)),
        samplePick: pick.map((event) => plannedEvent(event, spec)),
        recentStories: candidates.recent.map((story) => ({
          eventId: story.eventId,
          title: story.title,
          status: story.status,
          at: story.createdAt,
        })),
      };
    } catch (error) {
      const missing = error instanceof PublicationHistoryMissingError;
      return {
        ...plan,
        configured: { ...plan.configured, history: !missing },
        error: message(error),
      };
    }
  }

  /**
   * What a run of the campaign's stories now would show, and why. Changes
   * nothing.
   */
  async planNewYearStories(now = new Date()): Promise<NewYearStoryPlan> {
    const schedule = this.newYearSchedule();
    const delay = publishDelay('new-year');
    const slot = dueNewYearSlot(now, schedule.times, delay);
    const next = nextNewYearSlots(now, schedule.times, 1, delay)[0] ?? null;
    const spec = this.newYearRun(slot ?? next, now);
    const plan: NewYearStoryPlan = {
      configured: {
        instagram: this.graph.isConfigured(),
        r2: this.r2Service.isConfigured(),
        history: true,
      },
      dueSlot: slot
        ? {
            slot: slot.key,
            record: await this.redisService.get<StorySlotRecord>(
              `${NEW_YEAR_SLOT_KEY_PREFIX}:${slot.key}`,
            ),
          }
        : null,
      nextSlot: next?.key ?? null,
      events: spec.count(),
      eligible: 0,
      unshown: 0,
      held: { shownToday: 0, coolingDown: 0 },
      samplePick: [],
    };

    try {
      const [candidates, promotions] = await Promise.all([
        this.candidates(spec, now),
        this.newYear.promotions(newYearCampaign(now)),
      ]);
      const tiers = this.tiers(spec, candidates.eligible, promotions, now);
      const pick = this.picker(
        spec,
        candidates,
        promotions,
        now,
      )(candidates.eligible, spec.count(), []);
      return {
        ...plan,
        eligible: candidates.eligible.length,
        unshown: tiers?.unshown.length ?? 0,
        held: {
          shownToday: tiers?.shownToday.length ?? 0,
          coolingDown: tiers?.coolingDown.length ?? 0,
        },
        samplePick: pick.map((event) => plannedEvent(event, spec)),
      };
    } catch (error) {
      const missing = error instanceof PublicationHistoryMissingError;
      return {
        ...plan,
        configured: { ...plan.configured, history: !missing },
        error: message(error),
      };
    }
  }

  /* The daily stories: the next two days' events, but the New Year
   * campaign's. */
  private dailyRun(slot: string, now: Date): StoryRunSpec {
    const language = instagramLanguage();
    return {
      slot,
      runKey: `story:${slot}`,
      folder: slot.replace(':', ''),
      content: storyContent(calendarDateInZone(now, POST_TIME_ZONE)),
      window: storyWindow(now, windowHours()),
      reserved: newYearReservation(now, newYearSchedules()),
      count: () => storyCount(eventRange(), this.random),
      day: (startsAt) => storyDay(startsAt, now, language),
      look: 'standard',
      language,
      priority: 'daily-story',
    };
  }

  /* The New Year campaign's stories: the slot's events of New Year's Eve
   * and Day still to come, in the campaign's look. */
  private newYearRun(slot: NewYearSlot | null, now: Date): StoryRunSpec {
    const campaign = newYearCampaign(now);
    const key = slot?.key ?? 'manual';
    const events = slot?.events ?? DEFAULT_STORY_EVENTS;
    const language = instagramLanguage();
    return {
      slot: `new-year:${key}`,
      runKey: `story:new-year:${key}`,
      folder: `new-year-${key.replace(':', '')}`,
      content: newYearContent(
        'story',
        campaign,
        calendarDateInZone(now, POST_TIME_ZONE),
      ),
      window: newYearStoryWindow(now, campaign),
      reserved: null,
      count: () => events,
      day: (startsAt) => newYearStoryDay(startsAt, language, campaign.occasion),
      look: 'new-year',
      language,
      priority: 'campaign-story',
      newYear: { campaign, cooldowns: newYearCooldowns() },
    };
  }

  /* A slot's run, once: the cron's ticks after it find its record, and a
   * failed run is tried again 10 and 30 minutes after the slot's time. */
  private async publishSlot(
    slot: StorySlot,
    key: string,
    now: Date,
    spec: StoryRunSpec,
  ): Promise<InstagramStoryRun> {
    const recorded = await this.redisService.get<StorySlotRecord>(key);
    const settled = settledOutcome(recorded, now);
    if (settled) return recordedRun(spec.slot, settled, recorded);

    return this.withLock(spec.slot, now, async () => {
      // Another run may have finished the slot since the check above.
      const latest = await this.redisService.get<StorySlotRecord>(key);
      const outcome = settledOutcome(latest, now);
      if (outcome) return recordedRun(spec.slot, outcome, latest);

      const attempts = (latest?.attempts ?? 0) + 1;
      const run = await this.runSlot(spec, now);
      return this.recordSlot(slot, spec.slot, key, run, attempts, now);
    });
  }

  /* A run outside the schedule, under the same rules. */
  private async publishNow(
    spec: StoryRunSpec,
    now: Date,
    dryRun: boolean,
  ): Promise<InstagramStoryRun> {
    const notReady = this.missingSetup(dryRun);
    if (notReady) {
      return {
        ...emptyRun(spec.slot, 'not-configured', dryRun),
        error: notReady,
      };
    }
    if (dryRun) return this.run(spec, now, { dryRun: true });
    return this.withLock(spec.slot, now, () => this.run(spec, now));
  }

  /* A slot's run, unless the history shows one of its runs got as far as
   * claiming events: the slot's record can be lost, the history can't. */
  private async runSlot(
    spec: StoryRunSpec,
    now: Date,
  ): Promise<InstagramStoryRun> {
    const notReady = this.missingSetup(false);
    if (notReady) {
      this.log('warn', 'not-configured', { slot: spec.slot, error: notReady });
      return { ...emptyRun(spec.slot, 'not-configured'), error: notReady };
    }
    try {
      if (await this.history.hasRun(`${spec.runKey}:`)) {
        return emptyRun(spec.slot, 'already-done');
      }
    } catch (error) {
      return this.notPublished(spec.slot, error);
    }
    return this.run(spec, now);
  }

  /* Picks the events, claims them, and publishes a story for each. */
  private async run(
    spec: StoryRunSpec,
    now: Date,
    { dryRun = false }: { dryRun?: boolean } = {},
  ): Promise<InstagramStoryRun> {
    const { slot } = spec;
    const id = runId();
    const runKey = `${spec.runKey}:${id}`;
    const run = emptyRun(slot, 'failed', dryRun);

    let candidates: Candidates;
    let promotions: NewYearPromotion[] = [];
    try {
      [candidates, promotions] = await Promise.all([
        this.candidates(spec, now),
        spec.newYear
          ? this.newYear.promotions(spec.newYear.campaign)
          : Promise.resolve([]),
      ]);
    } catch (error) {
      // Without the history, a story could repeat an event.
      return this.notPublished(slot, error);
    }
    run.eligible = candidates.eligible.length;
    if (run.eligible === 0) {
      this.log('log', 'nothing-to-publish', { slot });
      return { ...run, outcome: 'nothing-to-publish' };
    }
    const tiers = this.tiers(spec, candidates.eligible, promotions, now);
    if (tiers && tiers.shownToday.length + tiers.coolingDown.length > 0) {
      this.newYear.log('log', 'cooldown', {
        format: 'story',
        slot,
        shownToday: tiers.shownToday.length,
        coolingDown: tiers.coolingDown.length,
      });
    }

    let wanted = spec.count();
    if (!dryRun) {
      const quota = await this.graph.publishingQuota();
      const allowed = publishingAllowance(
        quota,
        spec.priority,
        wanted,
        dailyLimit(process.env.INSTAGRAM_DAILY_LIMIT),
      );
      if (allowed < wanted) {
        const fields = { slot, wanted, allowed, ...quota };
        if (spec.newYear) {
          this.newYear.log('warn', 'publishing-limit', {
            format: 'story',
            ...fields,
          });
        } else {
          this.log('warn', 'publishing-limit', fields);
        }
      }
      if (allowed === 0) return { ...run, outcome: 'over-budget' };
      wanted = allowed;
    }

    let chosen: EventWithPicture[];
    try {
      chosen = await this.pickAndClaim(
        candidates.eligible,
        wanted,
        this.picker(spec, candidates, promotions, now),
        runKey,
        { dryRun, exclusive: !spec.newYear, now },
      );
    } catch (error) {
      return this.notPublished(slot, error);
    }
    if (chosen.length === 0) {
      this.log('warn', 'nothing-to-publish', {
        slot,
        eligible: run.eligible,
        reason: tiers
          ? 'every event was shown today, or too recently'
          : "the picks' pictures didn't download, or other runs took them",
      });
      return { ...run, outcome: 'nothing-to-publish' };
    }

    const folder = dryRun
      ? PREVIEW_FOLDER
      : `${STORIES_FOLDER}${spec.folder}-${id}/`;
    if (dryRun) await this.deleteFolder(PREVIEW_FOLDER);
    try {
      run.stories = await this.publishStories(chosen, runKey, folder, now, {
        spec,
        dryRun,
      });
    } finally {
      // Instagram keeps its own copies once the containers are ready.
      if (!dryRun) await this.deleteFolder(folder);
    }

    const count = (status: StoryResult['status']) =>
      run.stories.filter((story) => story.status === status).length;
    run.outcome = dryRun
      ? 'previewed'
      : count('published') > 0
        ? 'published'
        : count('unknown') > 0
          ? 'unknown'
          : 'failed';
    run.error = run.stories.find((story) => story.error)?.error;
    this.log(run.outcome === 'failed' ? 'error' : 'log', 'run-finished', {
      slot,
      runKey,
      outcome: run.outcome,
      eligible: run.eligible,
      published: count('published'),
      failed: count('failed'),
      unknown: count('unknown'),
      skipped: count('skipped'),
    });
    if (spec.newYear && !dryRun && tiers) {
      await this.recordShowings(spec.newYear.campaign, run, runKey, now, tiers);
    }
    return run;
  }

  /* Adds a campaign run's stories that are up, or may be, to its record. */
  private async recordShowings(
    campaign: NewYearCampaign,
    run: InstagramStoryRun,
    runKey: string,
    now: Date,
    tiers: NewYearTiers,
  ): Promise<void> {
    const shown = run.stories.filter(
      (story) => story.status === 'published' || story.status === 'unknown',
    );
    await this.newYear.record(
      campaign,
      shown.map((story) => ({
        eventId: story.eventId,
        title: story.title,
        format: 'story',
        at: now.toISOString(),
        runKey,
        status: story.status === 'published' ? 'published' : 'unknown',
        mediaId: story.mediaId,
        permalink: story.permalink,
      })),
    );
    if (shown.length === 0) return;
    const unshown = new Set(tiers.unshown.map((event) => event.id));
    this.newYear.log('log', 'published', {
      format: 'story',
      slot: run.slot,
      events: shown.length,
      repeats: shown.filter((story) => !unshown.has(story.eventId)).length,
      unknown: shown.filter((story) => story.status === 'unknown').length,
    });
  }

  /* The events that can have a story now: starting within the run's
   * window, at imported venues, with a picture in R2 and a title, not
   * reserved and, for the daily stories, not in a story yet and not at a
   * venue at its weekly limit. */
  private async candidates(
    { window, reserved, newYear }: StoryRunSpec,
    now: Date,
  ): Promise<Candidates> {
    const [events, promoted, recent, week] = await Promise.all([
      this.data.fetchEvents(window.from, window.until),
      this.history.promotedEvents(window.from, window.until),
      this.history.storiesSince(new Date(now.getTime() - RECENT_STORIES_MS)),
      newYear ? Promise.resolve([]) : this.history.weekPromotions(now),
    ]);
    const shown = withoutPromoted(
      withoutReserved(events, reserved).filter(
        (event) =>
          this.r2Service.extractKeyFromUrl(event.pictureUrl) !== null &&
          hasStoryTitle(event),
      ),
      // The campaign takes promoted events in their turn.
      newYear ? [] : promotedIn(promoted, 'story'),
    );
    // The campaign keeps its own rules (instagram-new-year-rules.ts).
    const eligible = newYear
      ? shown
      : belowVenueLimit(
          shown,
          venuePromotionCounts(week),
          venueWeeklyLimit(process.env.INSTAGRAM_VENUE_WEEKLY_LIMIT),
        );
    return {
      eligible,
      recent,
      recentVenueIds: new Set(recent.map((story) => story.venueId)),
    };
  }

  /* The campaign's tiers of the candidates for a story; null for the
   * daily stories. */
  private tiers(
    spec: StoryRunSpec,
    eligible: readonly PostEvent[],
    promotions: readonly NewYearPromotion[],
    now: Date,
  ): NewYearTiers | null {
    if (!spec.newYear) return null;
    const { campaign, cooldowns } = spec.newYear;
    return newYearTiers(
      eligible,
      promotions,
      'story',
      now,
      campaign,
      cooldowns,
    );
  }

  /* How a run picks: at random for variety, and for the campaign from its
   * tiers, never-shown events first. */
  private picker(
    spec: StoryRunSpec,
    { recentVenueIds }: Candidates,
    promotions: readonly NewYearPromotion[],
    now: Date,
  ): StoryPicker {
    const options = { recentVenueIds, random: this.random };
    return (pool, count, picked) => {
      const tiers = this.tiers(spec, pool, promotions, now);
      return tiers
        ? pickNewYearStories(tiers, count, { ...options, picked })
        : pickStoryEvents(pool, count, {
            ...options,
            picked,
            soonestFirst: true,
          });
    };
  }

  /* Picks the run's events, downloads their pictures and claims them in
   * the history. An event whose picture won't download, or (unless the run
   * may show events again) that another run claimed meanwhile, is swapped
   * for another pick. */
  private async pickAndClaim(
    eligible: readonly PostEvent[],
    count: number,
    pick: StoryPicker,
    runKey: string,
    {
      dryRun,
      exclusive,
      now,
    }: { dryRun: boolean; exclusive: boolean; now: Date },
  ): Promise<EventWithPicture[]> {
    const chosen: EventWithPicture[] = [];
    let pool = [...eligible];
    for (
      let round = 1;
      round <= PICK_ROUNDS && chosen.length < count;
      round++
    ) {
      const picks = pick(
        pool,
        count,
        chosen.map(({ event }) => event),
      );
      if (picks.length === 0) break;
      pool = pool.filter((event) => !picks.includes(event));

      const downloads = await Promise.all(
        picks.map((event) => downloadPicture(event.pictureUrl)),
      );
      const withPictures = picks.flatMap((event, i): EventWithPicture[] => {
        const download = downloads[i];
        if ('picture' in download) {
          return [{ event, picture: download.picture }];
        }
        this.log('warn', 'picture-not-downloaded', {
          eventId: event.id,
          error: download.error,
        });
        return [];
      });

      const claimed = dryRun
        ? new Set(withPictures.map(({ event }) => event.id))
        : await this.history.claim(
            withPictures.map(({ event }) => event.id),
            'story',
            runKey,
            now,
          );
      for (const pick of withPictures) {
        if (!exclusive || claimed.has(pick.event.id)) chosen.push(pick);
        else
          this.log('warn', 'event-taken', { eventId: pick.event.id, runKey });
      }
    }
    return chosen.sort((a, b) => byStart(a.event, b.event));
  }

  /* Draws, stores and publishes the stories in date order, and records
   * each outcome in the history. After a failure the rest are skipped and
   * their claims let go: the next story would most likely fail the same way. */
  private async publishStories(
    chosen: EventWithPicture[],
    runKey: string,
    folder: string,
    now: Date,
    { spec, dryRun }: { spec: StoryRunSpec; dryRun: boolean },
  ): Promise<StoryResult[]> {
    if (!dryRun) await this.graph.renewTokenIfDue(now);

    const { slot } = spec;
    const results: StoryResult[] = [];
    let failed = false;
    for (const [index, { event, picture }] of chosen.entries()) {
      const story: StoryResult = {
        eventId: event.id,
        title: event.title,
        venue: event.venueName,
        group: event.group,
        startsAt: event.startsAt,
        day: spec.day(event.startsAt),
        status: 'skipped',
      };
      results.push(story);
      if (failed) {
        await this.writeHistory('release', event.id, () =>
          this.history.release([event.id], runKey),
        );
        continue;
      }

      let result: PublishResult;
      let entry: LedgerEntry | null = null;
      try {
        const jpeg = await renderStory(
          { event, picture, day: story.day },
          spec.look,
          spec.language,
        );
        const imageUrl = await this.r2Service.uploadBuffer(
          `${folder}${String(index + 1).padStart(2, '0')}.jpg`,
          jpeg,
          'image/jpeg',
        );
        if (dryRun) {
          story.status = 'previewed';
          story.imageUrl = imageUrl;
          continue;
        }
        // The ledger has the story before it goes out; without the ledger,
        // it goes out unrecorded, as before.
        entry = await this.ledger.begin({
          content: spec.content,
          runKey,
          caption: null,
          events: [ledgerEvent(event)],
          startedAt: now,
        });
        result = await this.graph.publishStory({
          imageUrl,
          mentions: venueTagsEnabled(process.env.INSTAGRAM_VENUE_TAGS)
            ? storyMentions(
                event.instagramHandle,
                parseStoryMentions(process.env.INSTAGRAM_STORY_MENTIONS),
              )
            : [],
        });
      } catch (error) {
        result = { status: 'failed', error: message(error) };
      }
      await this.ledger.settle(entry, result);

      story.status = result.status;
      if (result.status === 'published') {
        const media = { mediaId: result.mediaId, permalink: result.permalink };
        Object.assign(story, media);
        await this.writeHistory('mark-published', event.id, () =>
          this.history.markPublished([event.id], runKey, media, new Date()),
        );
        this.log('log', 'story-published', {
          slot,
          eventId: event.id,
          ...media,
        });
        continue;
      }

      const error = result.error;
      story.error = error;
      if (dryRun) continue;
      if (result.status === 'unknown') {
        // Kept: the story may be up, so the event isn't promoted again.
        await this.writeHistory('mark-unknown', event.id, () =>
          this.history.markUnknown([event.id], runKey, error),
        );
        this.log('error', 'story-unknown', {
          slot,
          eventId: event.id,
          error,
          action: 'check the account; the event stays recorded',
        });
      } else {
        await this.writeHistory('release', event.id, () =>
          this.history.release([event.id], runKey),
        );
        this.log('error', 'story-failed', { slot, eventId: event.id, error });
      }
      failed = true;
    }
    return results;
  }

  /* A history write after Instagram has answered (the history tries it
   * three times). If it never goes through, the claim stays: the event
   * isn't promoted twice, but a published story's row isn't marked so. */
  private async writeHistory(
    action: string,
    eventId: string,
    write: () => Promise<void>,
  ): Promise<void> {
    try {
      await write();
    } catch (error) {
      this.log('error', 'history-not-written', {
        action,
        eventId,
        error: message(error),
      });
    }
  }

  /* Keeps what happened to the slot: done, or failed and waiting for its
   * next try. */
  private async recordSlot(
    slot: StorySlot,
    name: string,
    key: string,
    run: InstagramStoryRun,
    attempts: number,
    now: Date,
  ): Promise<InstagramStoryRun> {
    const next = run.outcome === 'failed' ? retryAt(slot, attempts) : null;
    const record: StorySlotRecord = {
      status: next ? 'retrying' : 'done',
      outcome: run.outcome,
      at: now.toISOString(),
      attempts,
      retryAt: next?.toISOString(),
      stories: run.stories
        .filter(
          (story) => story.status === 'published' || story.status === 'unknown',
        )
        .map((story) => ({
          eventId: story.eventId,
          mediaId: story.mediaId,
          permalink: story.permalink,
        })),
      error: run.error,
    };
    await this.redisService.set(
      key,
      record,
      next ? RETRYING_TTL_SECONDS : DONE_TTL_SECONDS,
    );
    if (run.outcome === 'failed') {
      this.log('error', next ? 'slot-retrying' : 'slot-given-up', {
        slot: name,
        attempts,
        retryAt: record.retryAt,
        error: run.error,
      });
    }
    return { ...run, attempts, retryAt: record.retryAt };
  }

  /* Runs work while holding the lock every story run and campaign post
   * shares. */
  private async withLock(
    slot: string,
    now: Date,
    work: () => Promise<InstagramStoryRun>,
  ): Promise<InstagramStoryRun> {
    const result = await withPublishingLock(this.redisService, slot, now, work);
    // Without the lock and the slot's record, the next tick could post the
    // slot again.
    if (result === 'unavailable') {
      return this.notPublished(slot, new Error("Redis didn't answer"));
    }
    if (result === 'busy') return emptyRun(slot, 'in-progress');
    return result;
  }

  private notPublished(slot: string, error: unknown): InstagramStoryRun {
    const missing = error instanceof PublicationHistoryMissingError;
    this.log('error', 'not-published', { slot, error: message(error) });
    return {
      ...emptyRun(slot, missing ? 'not-configured' : 'failed'),
      error: message(error),
    };
  }

  /* What isn't set up for a run, or null. */
  private missingSetup(dryRun: boolean): string | null {
    if (!this.r2Service.isConfigured()) return 'R2 is not set up';
    if (!dryRun && !this.graph.isConfigured()) {
      return 'INSTAGRAM_ACCESS_TOKEN is not set';
    }
    return null;
  }

  private async deleteFolder(folder: string): Promise<void> {
    try {
      await this.r2Service.deleteFolder(folder);
    } catch (error) {
      this.log('warn', 'pictures-not-deleted', {
        folder,
        error: message(error),
      });
    }
  }

  private schedule(): StorySchedule {
    const schedule = parseStorySchedule(process.env.INSTAGRAM_STORIES_SCHEDULE);
    if (schedule.invalid.length > 0) {
      this.logger.warn(
        `INSTAGRAM_STORIES_SCHEDULE: left out ${schedule.invalid.join(', ')}`,
      );
    }
    return schedule;
  }

  private newYearSchedule(): NewYearSchedule {
    const schedule = newYearSchedules().stories;
    if (schedule.invalid.length > 0) {
      this.logger.warn(
        `INSTAGRAM_NEW_YEAR_STORIES: left out ${schedule.invalid.join('; ')}`,
      );
    }
    return schedule;
  }

  /* One line per happening: its name, then its fields as JSON, so that the
   * logs can be searched by either. */
  private log(
    level: 'log' | 'warn' | 'error',
    event: string,
    fields: Record<string, unknown>,
  ): void {
    this.logger[level](`instagram-stories.${event} ${JSON.stringify(fields)}`);
  }
}

function windowHours(): number {
  return storyWindowHours(process.env.INSTAGRAM_STORIES_WINDOW_HOURS);
}

function eventRange(): StoryEventRange {
  return storyEventRange(process.env.INSTAGRAM_STORIES_EVENTS);
}

/* A run's own id: Cloudflare caches a stored file for a day, so a run that
 * tries again never gets the pictures an earlier run drew. */
function runId(): string {
  return Date.now().toString(36);
}

/* What a slot's record says about a run now; null when it may run. */
function settledOutcome(
  record: StorySlotRecord | null,
  now: Date,
): InstagramStoryOutcome | null {
  if (!record) return null;
  if (record.status === 'done') return 'already-done';
  return record.retryAt && now.getTime() < Date.parse(record.retryAt)
    ? 'waiting'
    : null;
}

function recordedRun(
  slot: string,
  outcome: InstagramStoryOutcome,
  record: StorySlotRecord | null,
): InstagramStoryRun {
  return {
    ...emptyRun(slot, outcome),
    attempts: record?.attempts,
    retryAt: record?.retryAt,
    error: record?.error,
  };
}

function emptyRun(
  slot: string,
  outcome: InstagramStoryOutcome,
  dryRun = false,
): InstagramStoryRun {
  return { slot, dryRun, outcome, eligible: 0, stories: [] };
}

function plannedEvent(event: PostEvent, spec: StoryRunSpec): PlannedStoryEvent {
  return {
    id: event.id,
    title: event.title,
    venue: event.venueName,
    group: event.group,
    startsAt: event.startsAt,
    day: spec.day(event.startsAt),
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
