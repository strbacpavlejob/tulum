import { Injectable, Logger } from '@nestjs/common';
import { downloadPicture } from '../common/download-picture';
import { R2Service } from '../r2/r2.service';
import { RedisService } from '../redis/redis.service';
import { calendarDateInZone } from '../scrape/shared/scraper.helpers';
import {
  CarouselSlide,
  InstagramGraphService,
  PublishResult,
} from './instagram-graph.service';
import {
  buildNewYearCaption,
  dueNewYearSlot,
  isNewYearsDay,
  newYearCampaign,
  newYearCountdown,
  newYearDateRange,
  newYearPart,
  newYearPostWindow,
  newYearReservation,
  NewYearSchedule,
  newYearSchedules,
  newYearSlots,
  nextNewYearSlot,
  usableEvents,
  withoutReserved,
} from './instagram-new-year-rules';
import {
  buildCaption,
  eventDate,
  EventGroup,
  EventWindow,
  formatDateRange,
  GROUP_ORDER,
  maxSlides,
  MIN_EVENTS_PER_POST,
  parseSchedule,
  pickEvents,
  POST_TIME_ZONE,
  PostEvent,
  PostKind,
  PostSchedule,
  postWindow,
  PromotedEvent,
  withoutPromoted,
} from './instagram-post-rules';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import {
  renderSlide,
  Slide,
  SlideLook,
  VENUE_TAG_POSITION,
} from './instagram-slides';
import { retryAt, StorySlot } from './instagram-story-rules';
import {
  PublicationHistoryMissingError,
  PublicationHistoryService,
} from './publication-history.service';

export type InstagramPostOutcome =
  | 'published'
  /** Dry run: the slides were drawn and stored to look at; nothing went out. */
  | 'previewed'
  /** Today's post of this kind went out already, or may have. */
  | 'already-published'
  /** Another run is publishing it now. */
  | 'in-progress'
  | 'not-enough-events'
  | 'nothing-scheduled'
  /** INSTAGRAM_ACCESS_TOKEN or R2 isn't set up. */
  | 'not-configured'
  | 'failed'
  /** media_publish got no clear answer: look at the account before posting again. */
  | 'unknown'
  /** A New Year slot's run is over, whatever came of it. */
  | 'already-done'
  /** A failed New Year slot waits for its next try. */
  | 'waiting';

export interface PlannedEvent {
  id: string;
  title: string;
  venue: string;
  group: EventGroup;
  startsAt: string;
  guestCount: number;
  instagramHandle: string | null;
}

export interface InstagramPostRun {
  /** The post's day, Belgrade time. */
  date: string;
  kind: PostKind | null;
  /** A New Year campaign post's slot ("2026-12-28T20:00"), or "manual". */
  newYearSlot?: string;
  dryRun: boolean;
  outcome: InstagramPostOutcome;
  events: PlannedEvent[];
  caption: string | null;
  /** A dry run's slides, to look at. */
  slideUrls: string[];
  mediaId?: string;
  permalink?: string | null;
  error?: string;
  /** A New Year slot's tries so far, failed ones included. */
  attempts?: number;
  /** When a failed New Year slot is tried again. */
  retryAt?: string;
}

export interface InstagramPostPlan {
  date: string;
  kind: PostKind | null;
  /** The post on each weekday, from INSTAGRAM_POSTS_SCHEDULE or the default. */
  schedule: Record<string, PostKind>;
  configured: { instagram: boolean; r2: boolean };
  events: PlannedEvent[];
  caption: string | null;
  /** Today's post of this kind, when one went out or is going out. */
  record: PostRecord | null;
}

export interface NewYearPostPlan {
  /** New Year's Eve, YYYY-MM-DD. */
  eve: string;
  /** The campaign's post slots, from INSTAGRAM_NEW_YEAR_POSTS or the default. */
  schedule: string[];
  /** Schedule entries left out. */
  invalid: string[];
  configured: { instagram: boolean; r2: boolean };
  /** The slot running now, if one is, and its record. */
  dueSlot: { slot: string; record: NewYearSlotRecord | null } | null;
  nextSlot: string | null;
  /** Events a post now could show… */
  available: number;
  /** …less those left to the eve itself, before it. */
  keptForTheEve: number;
  events: PlannedEvent[];
  caption: string | null;
}

/** What happened to a day's post, so that no later run posts it again. */
export interface PostRecord {
  status: 'publishing' | 'published' | 'unknown';
  at: string;
  mediaId?: string;
  permalink?: string | null;
  error?: string;
}

/** What happened to a New Year slot, so that no later tick runs it again. */
export interface NewYearSlotRecord {
  status: 'done' | 'retrying';
  outcome: InstagramPostOutcome;
  at: string;
  attempts: number;
  retryAt?: string;
  mediaId?: string;
  permalink?: string | null;
  error?: string;
}

interface EventWithPicture {
  event: PostEvent;
  picture: Buffer;
}

/* A post's events in the history the posts share with the Stories, while
 * the post goes out. Null where the history table isn't there yet. */
interface HistoryClaim {
  runKey: string;
  eventIds: string[];
}

/* A slide to draw, and the venue tagged on it. */
interface SlideToStore {
  slide: Slide;
  venueHandle: string | null;
}

/* A carousel to publish: a weekly post, or one of the New Year campaign's.
 * Both go out the same way (publishCarousel). */
interface CarouselPost {
  /** The post's day, Belgrade time. */
  date: string;
  /** Its groups: one, or with 'week' every group in turns. */
  kind: PostKind;
  newYearSlot?: string;
  /** "week post for 2026-11-30", for the logs. */
  name: string;
  /** Its record in Redis, so that it goes out once. */
  recordKey: string;
  /** Its runs' key in the history and folder in R2, before a run's id. */
  runKey: string;
  folder: string;
  window: EventWindow;
  /** Events it leaves out: the New Year campaign's, for the weekly posts. */
  reserved: EventWindow | null;
  look: SlideLook;
  /** The most events it shows, of `available` candidates. */
  maxEvents: (available: number) => number;
  /** What its picks are spread over, as in pickEvents. */
  spreadBy: (event: PostEvent) => string;
  caption: (events: readonly PostEvent[]) => string;
  cover: (events: readonly PostEvent[]) => Slide;
  closing: Slide;
}

const RECORD_KEY_PREFIX = 'instagram-posts:published';

const NEW_YEAR_SLOT_KEY_PREFIX = 'instagram-posts:new-year-slot';

/* A run's claim on the day's post. If the process dies while publishing, the
 * claim runs out before the next hourly run, which tries again. */
const CLAIM_TTL_SECONDS = 50 * 60;

/* A post's record outlives its week. */
const RECORD_TTL_SECONDS = 8 * 24 * 60 * 60;

/* A done New Year slot's record outlives its day; a failed one's lasts
 * until its tries are over. */
const SLOT_DONE_TTL_SECONDS = 3 * 24 * 60 * 60;
const SLOT_RETRYING_TTL_SECONDS = 2 * 60 * 60;

/* Slides stay in R2 only while Instagram fetches them; a dry run's stay
 * until the next dry run. */
const SLIDES_FOLDER = 'instagram-posts/';
const PREVIEW_FOLDER = 'instagram-posts/preview/';

/* How many times events whose picture won't download are swapped for
 * others. */
const PICTURE_ROUNDS = 3;

const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * The weekly Instagram posts and the New Year campaign's: picks the events
 * for a post, draws its slides, stores them in R2 for Instagram to fetch,
 * and publishes them as a carousel. A day's post goes out once, however
 * many runs try, and an event is promoted once: a post leaves out the
 * events the Stories or an earlier post showed, through the history they
 * share. While the New Year campaign is on, the weekly posts leave New
 * Year's Eve and Day to it.
 */
@Injectable()
export class InstagramPostsService {
  private readonly logger = new Logger(InstagramPostsService.name);

  constructor(
    private readonly data: InstagramPostsDataService,
    private readonly graph: InstagramGraphService,
    private readonly r2Service: R2Service,
    private readonly redisService: RedisService,
    private readonly history: PublicationHistoryService,
  ) {}

  /** Today's scheduled post, unless it went out already: the cron's run. */
  async publishScheduledPost(now = new Date()): Promise<InstagramPostRun> {
    const window = postWindow(now);
    const kind = this.schedule().byWeekday.get(window.weekday) ?? null;
    if (!kind) return emptyRun(window.date, null, 'nothing-scheduled');
    if (!this.graph.isConfigured()) {
      return emptyRun(window.date, kind, 'not-configured');
    }
    return this.publish(kind, { now });
  }

  /**
   * What a post of kind (by default today's) would show today, and what
   * happened to today's. Draws nothing and changes nothing.
   */
  async plan(kind?: PostKind, now = new Date()): Promise<InstagramPostPlan> {
    const window = postWindow(now);
    const schedule = this.schedule();
    const planned = kind ?? schedule.byWeekday.get(window.weekday) ?? null;
    const post = planned ? this.weeklyPost(planned, now) : null;
    const events = post
      ? pickEvents(
          await this.candidates(post.window, post.reserved),
          post.kind,
          maxEventsPerPost(),
        )
      : [];

    return {
      date: window.date,
      kind: planned,
      schedule: Object.fromEntries(
        [...schedule.byWeekday].map(([day, scheduled]) => [
          WEEKDAY_NAMES[day],
          scheduled,
        ]),
      ),
      configured: {
        instagram: this.graph.isConfigured(),
        r2: this.r2Service.isConfigured(),
      },
      events: events.map(plannedEvent),
      caption:
        post && events.length >= MIN_EVENTS_PER_POST
          ? post.caption(events)
          : null,
      record: post
        ? await this.redisService.get<PostRecord>(post.recordKey)
        : null,
    };
  }

  /**
   * Draws a post of kind and publishes it now. With dryRun the slides are
   * stored in R2 to look at, and nothing goes out.
   */
  async publish(
    kind: PostKind,
    { dryRun = false, now = new Date() }: { dryRun?: boolean; now?: Date } = {},
  ): Promise<InstagramPostRun> {
    return this.publishCarousel(this.weeklyPost(kind, now), { dryRun, now });
  }

  /**
   * The New Year campaign's post due now, unless its slot has run: the
   * campaign's cron looks every five minutes. Null when none is due. A
   * failed slot is tried again 10 and 30 minutes after its time.
   */
  async publishDueNewYearPost(
    now = new Date(),
  ): Promise<InstagramPostRun | null> {
    const slot = dueNewYearSlot(now, this.newYearSchedule().times);
    if (!slot) return null;

    const key = `${NEW_YEAR_SLOT_KEY_PREFIX}:${slot.key}`;
    const recorded = await this.redisService.get<NewYearSlotRecord>(key);
    const settled = settledSlot(recorded, now);
    if (settled) {
      return {
        ...emptyRun(calendarDateInZone(now, POST_TIME_ZONE), 'week', settled),
        newYearSlot: slot.key,
        attempts: recorded?.attempts,
        retryAt: recorded?.retryAt,
        mediaId: recorded?.mediaId,
        permalink: recorded?.permalink,
        error: recorded?.error,
      };
    }

    const run = await this.publishCarousel(this.newYearPost(now, slot), {
      dryRun: false,
      now,
    });
    // The run publishing it records the slot when it is done.
    if (run.outcome === 'in-progress') return run;

    const attempts = (recorded?.attempts ?? 0) + 1;
    const next = run.outcome === 'failed' ? retryAt(slot, attempts) : null;
    const record: NewYearSlotRecord = {
      status: next ? 'retrying' : 'done',
      outcome: run.outcome,
      at: now.toISOString(),
      attempts,
      retryAt: next?.toISOString(),
      mediaId: run.mediaId,
      permalink: run.permalink,
      error: run.error,
    };
    await this.redisService.set(
      key,
      record,
      next ? SLOT_RETRYING_TTL_SECONDS : SLOT_DONE_TTL_SECONDS,
    );
    if (run.outcome === 'failed') {
      this.logger.error(
        next
          ? `Instagram New Year post for ${slot.key} is tried again at ${record.retryAt}`
          : `Instagram New Year post for ${slot.key} given up after ${attempts} tries`,
      );
    }
    return { ...run, attempts, retryAt: record.retryAt };
  }

  /**
   * A New Year campaign post now, outside its schedule (once a day), under
   * the same rules. With dryRun the slides are only stored to look at.
   */
  async publishNewYearPost({
    dryRun = false,
    now = new Date(),
  }: { dryRun?: boolean; now?: Date } = {}): Promise<InstagramPostRun> {
    return this.publishCarousel(this.newYearPost(now, null), { dryRun, now });
  }

  /** The campaign's post schedule and what a post now would show. */
  async planNewYearPost(now = new Date()): Promise<NewYearPostPlan> {
    const schedule = this.newYearSchedule();
    const campaign = newYearCampaign(now);
    const slot = dueNewYearSlot(now, schedule.times);
    const post = this.newYearPost(now, slot);
    const candidates = await this.candidates(post.window, post.reserved);
    const events = pickEvents(
      candidates,
      post.kind,
      post.maxEvents(candidates.length),
      post.spreadBy,
    );

    return {
      eve: campaign.eve,
      schedule: newYearSlots(campaign, schedule.times).map((s) => s.key),
      invalid: schedule.invalid,
      configured: {
        instagram: this.graph.isConfigured(),
        r2: this.r2Service.isConfigured(),
      },
      dueSlot: slot
        ? {
            slot: slot.key,
            record: await this.redisService.get<NewYearSlotRecord>(
              `${NEW_YEAR_SLOT_KEY_PREFIX}:${slot.key}`,
            ),
          }
        : null,
      nextSlot: nextNewYearSlot(now, schedule.times)?.key ?? null,
      available: candidates.length,
      keptForTheEve:
        candidates.length - usableEvents(candidates.length, now, campaign),
      events: events.map(plannedEvent),
      caption:
        events.length >= MIN_EVENTS_PER_POST ? post.caption(events) : null,
    };
  }

  /* A weekly post of kind: the rest of the week's events, the week's slides
   * and caption. */
  private weeklyPost(kind: PostKind, now: Date): CarouselPost {
    const window = postWindow(now);
    return {
      date: window.date,
      kind,
      name: `${kind} post for ${window.date}`,
      recordKey: `${RECORD_KEY_PREFIX}:${window.date}:${kind}`,
      runKey: `feed:${window.date}:${kind}`,
      folder: `${window.date}-${kind}`,
      window,
      reserved: newYearReservation(now, newYearSchedules()),
      look: 'standard',
      maxEvents: () => maxEventsPerPost(),
      spreadBy: eventDate,
      caption: (events) => buildCaption(kind, events, window),
      cover: (events) => ({
        type: 'cover',
        kind,
        dateRange: formatDateRange(window),
        eventCount: events.length,
        groups: groupsOf(events),
      }),
      closing: { type: 'closing' },
    };
  }

  /* A New Year campaign post: New Year's Eve's and Day's events still to
   * come, every group in turns and spread over the matinées, the night and
   * New Year's Day, in the campaign's look. A slot's post goes out once;
   * one made by hand once a day. */
  private newYearPost(now: Date, slot: StorySlot | null): CarouselPost {
    const campaign = newYearCampaign(now);
    const window = newYearPostWindow(now, campaign);
    const date = calendarDateInZone(now, POST_TIME_ZONE);
    const name = slot?.key ?? 'manual';
    const at = slot?.at ?? now;
    return {
      date,
      kind: 'week',
      newYearSlot: name,
      name: `New Year post for ${slot?.key ?? date}`,
      recordKey: `${RECORD_KEY_PREFIX}:${slot?.key ?? date}:new-year`,
      runKey: `feed:new-year:${name}`,
      folder: `new-year-${name.replace(':', '')}`,
      window,
      reserved: null,
      look: 'new-year',
      maxEvents: (available) =>
        Math.min(maxEventsPerPost(), usableEvents(available, now, campaign)),
      spreadBy: newYearPart,
      caption: (events) =>
        buildNewYearCaption(events, { campaign, window, at }),
      cover: (events) => ({
        type: 'new-year-cover',
        year: campaign.year + 1,
        newYearsDay: isNewYearsDay(window.from, campaign),
        dateRange: newYearDateRange(window, campaign),
        countdown: newYearCountdown(at, campaign),
        eventCount: events.length,
        groups: groupsOf(events),
      }),
      closing: { type: 'new-year-closing' },
    };
  }

  /* Picks a post's events, draws it and publishes it, once: its record in
   * Redis stops later runs, and its events are claimed in the history. */
  private async publishCarousel(
    post: CarouselPost,
    { dryRun, now }: { dryRun: boolean; now: Date },
  ): Promise<InstagramPostRun> {
    const run: InstagramPostRun = {
      date: post.date,
      kind: post.kind,
      ...(post.newYearSlot ? { newYearSlot: post.newYearSlot } : {}),
      dryRun,
      outcome: 'not-configured',
      events: [],
      caption: null,
      slideUrls: [],
    };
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

    const key = post.recordKey;
    if (!dryRun) {
      // The runs after the post stop here, before any work.
      const record = await this.redisService.get<PostRecord>(key);
      if (record) return recordedRun(run, record);
    }

    let picked = await this.pickWithPictures(post);
    run.events = picked.map(({ event }) => plannedEvent(event));
    if (picked.length < MIN_EVENTS_PER_POST) {
      this.logger.log(
        `Instagram ${post.name}: ${picked.length} events, too few to post`,
      );
      return { ...run, outcome: 'not-enough-events' };
    }
    let caption = post.caption(picked.map(({ event }) => event));
    run.caption = caption;
    const id = runId();

    if (dryRun) {
      await this.deleteSlides(PREVIEW_FOLDER);
      const slides = await this.storeSlides(
        `${PREVIEW_FOLDER}${post.folder}-${id}/`,
        post,
        picked,
      );
      return {
        ...run,
        outcome: 'previewed',
        slideUrls: slides.map((slide) => slide.imageUrl),
      };
    }

    const claim: PostRecord = { status: 'publishing', at: now.toISOString() };
    const claimed = await this.redisService.setIfAbsent(
      key,
      claim,
      CLAIM_TTL_SECONDS,
    );
    if (claimed === null) {
      // Without the record, a later run could post it a second time.
      return {
        ...run,
        outcome: 'failed',
        error: "Redis didn't answer, so nothing was posted",
      };
    }
    if (!claimed) {
      // Another run claimed it since the check above.
      return recordedRun(run, await this.redisService.get<PostRecord>(key));
    }

    let historyClaim: HistoryClaim | null;
    try {
      historyClaim = await this.claimEvents(
        picked.map(({ event }) => event.id),
        `${post.runKey}:${id}`,
      );
    } catch (error) {
      // Without the claim, a story could show the same events meanwhile.
      await this.redisService.del(key);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Instagram ${post.name} not posted: ${message}`);
      return { ...run, outcome: 'failed', error: message };
    }
    if (historyClaim && historyClaim.eventIds.length < picked.length) {
      // A story claimed some of them since they were picked.
      const claimedIds = new Set(historyClaim.eventIds);
      picked = picked.filter(({ event }) => claimedIds.has(event.id));
      run.events = picked.map(({ event }) => plannedEvent(event));
      if (picked.length < MIN_EVENTS_PER_POST) {
        await this.releaseEvents(historyClaim);
        await this.redisService.del(key);
        return { ...run, outcome: 'not-enough-events', caption: null };
      }
      caption = post.caption(picked.map(({ event }) => event));
      run.caption = caption;
    }

    await this.graph.renewTokenIfDue(now);
    const folder = `${SLIDES_FOLDER}${post.folder}-${id}/`;
    let result: PublishResult;
    try {
      const slides = await this.storeSlides(folder, post, picked);
      result = await this.graph.publishCarousel(slides, caption);
    } catch (error) {
      result = {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      // Instagram keeps its own copies once the containers are ready.
      await this.deleteSlides(folder);
    }
    await this.recordEvents(historyClaim, result);
    return this.record(post, run, result);
  }

  /* Claims the post's events in the history; null without the history
   * table, which the posts can do without. */
  private async claimEvents(
    eventIds: string[],
    runKey: string,
  ): Promise<HistoryClaim | null> {
    try {
      const claimed = await this.history.claim(eventIds, 'feed', runKey);
      return { runKey, eventIds: eventIds.filter((id) => claimed.has(id)) };
    } catch (error) {
      if (error instanceof PublicationHistoryMissingError) return null;
      throw error;
    }
  }

  /* Marks the post's events in the history as Instagram answered: promoted,
   * maybe promoted, or free again. */
  private async recordEvents(
    claim: HistoryClaim | null,
    result: PublishResult,
  ): Promise<void> {
    if (!claim) return;
    try {
      if (result.status === 'published') {
        await this.history.markPublished(claim.eventIds, claim.runKey, {
          mediaId: result.mediaId,
          permalink: result.permalink,
        });
      } else if (result.status === 'unknown') {
        await this.history.markUnknown(
          claim.eventIds,
          claim.runKey,
          result.error,
        );
      } else {
        await this.history.release(claim.eventIds, claim.runKey);
      }
    } catch (error) {
      // The claims stay, so the events aren't promoted again either way.
      this.logger.error(
        `Couldn't record ${claim.runKey}'s events as ${result.status} in the history: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async releaseEvents(claim: HistoryClaim): Promise<void> {
    await this.recordEvents(claim, { status: 'failed', error: 'released' });
  }

  /* Keeps what happened to the post, and returns the run. */
  private async record(
    post: CarouselPost,
    run: InstagramPostRun,
    result: PublishResult,
  ): Promise<InstagramPostRun> {
    const at = new Date().toISOString();
    const key = post.recordKey;
    const name = `Instagram ${post.name}`;

    if (result.status === 'published') {
      const record: PostRecord = {
        status: 'published',
        at,
        mediaId: result.mediaId,
        permalink: result.permalink,
      };
      await this.redisService.set(key, record, RECORD_TTL_SECONDS);
      this.logger.log(
        `${name} published: ${result.permalink ?? result.mediaId}`,
      );
      return {
        ...run,
        outcome: 'published',
        mediaId: result.mediaId,
        permalink: result.permalink,
      };
    }

    if (result.status === 'unknown') {
      // Kept, so that no run posts it twice before someone has looked.
      const record: PostRecord = { status: 'unknown', at, error: result.error };
      await this.redisService.set(key, record, RECORD_TTL_SECONDS);
      this.logger.error(
        `${name} may have gone out: ${result.error}. Check the account; deleting Redis key ${key} lets it post again.`,
      );
      return { ...run, outcome: 'unknown', error: result.error };
    }

    await this.redisService.del(key);
    this.logger.error(`${name} failed: ${result.error}`);
    return { ...run, outcome: 'failed', error: result.error };
  }

  /* The window's events with a picture stored in R2 that neither a story
   * nor an earlier post promoted, less the reserved ones. */
  private async candidates(
    window: EventWindow,
    reserved: EventWindow | null,
  ): Promise<PostEvent[]> {
    const [events, promoted] = await Promise.all([
      this.data.fetchEvents(window.from, window.until),
      this.promoted(window),
    ]);
    return withoutPromoted(
      withoutReserved(events, reserved).filter(
        (event) => this.r2Service.extractKeyFromUrl(event.pictureUrl) !== null,
      ),
      promoted,
    );
  }

  /* The window's promoted events. Until the history's migration is applied
   * there are none, and the posts go out as they did before it. */
  private async promoted(window: EventWindow): Promise<PromotedEvent[]> {
    try {
      return await this.history.promotedEvents(window.from, window.until);
    } catch (error) {
      if (!(error instanceof PublicationHistoryMissingError)) throw error;
      this.logger.warn(`Instagram posts without the history: ${error.message}`);
      return [];
    }
  }

  /* The post's events with their pictures. An event whose picture won't
   * download is swapped for the next pick. */
  private async pickWithPictures(
    post: CarouselPost,
  ): Promise<EventWithPicture[]> {
    let candidates = await this.candidates(post.window, post.reserved);
    const maxEvents = post.maxEvents(candidates.length);
    for (let round = 1; ; round++) {
      const events = pickEvents(
        candidates,
        post.kind,
        maxEvents,
        post.spreadBy,
      );
      const downloads = await Promise.all(
        events.map((event) => downloadPicture(event.pictureUrl)),
      );
      const withPictures = events.flatMap((event, i): EventWithPicture[] => {
        const download = downloads[i];
        return 'picture' in download
          ? [{ event, picture: download.picture }]
          : [];
      });
      if (withPictures.length === events.length || round === PICTURE_ROUNDS) {
        return withPictures;
      }

      const failed = new Set<string>();
      events.forEach((event, i) => {
        const download = downloads[i];
        if ('error' in download) {
          failed.add(event.id);
          this.logger.warn(
            `Instagram post: event ${event.id}'s picture didn't download (${download.error}); picking another`,
          );
        }
      });
      candidates = candidates.filter((event) => !failed.has(event.id));
    }
  }

  /* Draws the post's slides and stores them in R2 under folder. */
  private async storeSlides(
    folder: string,
    post: CarouselPost,
    picked: EventWithPicture[],
  ): Promise<CarouselSlide[]> {
    const slides: SlideToStore[] = [
      {
        slide: post.cover(picked.map(({ event }) => event)),
        venueHandle: null,
      },
      ...picked.map(
        ({ event, picture }): SlideToStore => ({
          slide: { type: 'event', event, picture },
          venueHandle: event.instagramHandle,
        }),
      ),
      { slide: post.closing, venueHandle: null },
    ];

    const stored: CarouselSlide[] = [];
    for (const [index, { slide, venueHandle }] of slides.entries()) {
      const jpeg = await renderSlide(
        slide,
        { number: index + 1, total: slides.length },
        post.look,
      );
      const imageUrl = await this.r2Service.uploadBuffer(
        `${folder}${String(index + 1).padStart(2, '0')}.jpg`,
        jpeg,
        'image/jpeg',
      );
      stored.push({
        imageUrl,
        userTags: venueHandle
          ? [{ username: venueHandle, ...VENUE_TAG_POSITION }]
          : [],
      });
    }
    return stored;
  }

  private async deleteSlides(folder: string): Promise<void> {
    try {
      await this.r2Service.deleteFolder(folder);
    } catch (error) {
      this.logger.warn(
        `Couldn't delete the Instagram slides in ${folder}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private schedule(): PostSchedule {
    const schedule = parseSchedule(process.env.INSTAGRAM_POSTS_SCHEDULE);
    if (schedule.invalid.length > 0) {
      this.logger.warn(
        `INSTAGRAM_POSTS_SCHEDULE: left out ${schedule.invalid.join(', ')}`,
      );
    }
    return schedule;
  }

  private newYearSchedule(): NewYearSchedule {
    const schedule = newYearSchedules().posts;
    if (schedule.invalid.length > 0) {
      this.logger.warn(
        `INSTAGRAM_NEW_YEAR_POSTS: left out ${schedule.invalid.join('; ')}`,
      );
    }
    return schedule;
  }
}

/* The events a post can show: its slides less the cover and closing one. */
function maxEventsPerPost(): number {
  return maxSlides(process.env.INSTAGRAM_POSTS_MAX_SLIDES) - 2;
}

/* The groups of a post's events, for its cover. */
function groupsOf(events: readonly PostEvent[]): EventGroup[] {
  return GROUP_ORDER.filter((group) =>
    events.some((event) => event.group === group),
  );
}

/* A run's own id, for its folder and its history claims. Cloudflare caches
 * a stored file for a day, so a run that tries again never gets the slides
 * an earlier run drew. */
function runId(): string {
  return Date.now().toString(36);
}

/* What a New Year slot's record says about a run now; null when it may run. */
function settledSlot(
  record: NewYearSlotRecord | null,
  now: Date,
): InstagramPostOutcome | null {
  if (!record) return null;
  if (record.status === 'done') return 'already-done';
  return record.retryAt && now.getTime() < Date.parse(record.retryAt)
    ? 'waiting'
    : null;
}

/* A run that found the post recorded: published, maybe published, or
 * being published by another run. */
function recordedRun(
  run: InstagramPostRun,
  record: PostRecord | null,
): InstagramPostRun {
  return {
    ...run,
    outcome:
      record?.status === 'publishing' ? 'in-progress' : 'already-published',
    mediaId: record?.mediaId,
    permalink: record?.permalink,
    error: record?.error,
  };
}

function plannedEvent(event: PostEvent): PlannedEvent {
  return {
    id: event.id,
    title: event.title,
    venue: event.venueName,
    group: event.group,
    startsAt: event.startsAt,
    guestCount: event.guestCount,
    instagramHandle: event.instagramHandle,
  };
}

function emptyRun(
  date: string,
  kind: PostKind | null,
  outcome: InstagramPostOutcome,
): InstagramPostRun {
  return {
    date,
    kind,
    dryRun: false,
    outcome,
    events: [],
    caption: null,
    slideUrls: [],
  };
}
