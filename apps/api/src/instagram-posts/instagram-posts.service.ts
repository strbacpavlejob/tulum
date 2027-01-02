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
  InstagramLanguage,
  instagramLanguage,
  newYearCopy,
} from './instagram-copy';
import {
  buildNewYearCaption,
  DEFAULT_POST_EVENTS,
  dueNewYearSlot,
  hasNewYearPostOn,
  isNewYearsDay,
  NewYearCampaign,
  newYearCampaign,
  newYearCooldowns,
  newYearCountdown,
  newYearDateRange,
  NewYearPromotion,
  newYearPostWindow,
  newYearReservation,
  NewYearSchedule,
  newYearSchedules,
  NewYearSlot,
  newYearSlots,
  NewYearTheme,
  newYearTiers,
  nextNewYearSlots,
  pickNewYearPost,
  themeOrder,
  withoutReserved,
} from './instagram-new-year-rules';
import { InstagramNewYearService } from './instagram-new-year.service';
import {
  InstagramContentLedgerService,
  ledgerEvent,
} from './instagram-content-ledger.service';
import {
  ContentSpec,
  newYearContent,
  weeklyPostContent,
} from './instagram-content-lifecycle';
import {
  buildCaption,
  EventGroup,
  EventWindow,
  formatDateRange,
  formatTime,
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
  venueTagsEnabled,
  withoutPromoted,
} from './instagram-post-rules';
import { InstagramPostsDataService } from './instagram-posts-data.service';
import { publishDelay } from './instagram-publish-delay';
import { dailyLimit, publishingAllowance } from './instagram-publishing-budget';
import { withPublishingLock } from './instagram-publishing-lock';
import {
  CoverSlide,
  coverHeading,
  MAX_RECAP_EVENTS,
  renderSlide,
  slideAltText,
  Slide,
  SlideLook,
  VENUE_TAG_POSITION,
} from './instagram-slides';
import { retryAt } from './instagram-story-rules';
import {
  OverviewPlan,
  planOverview,
  weeklyOverviewEnabled,
} from './instagram-overview-rules';
import {
  belowVenueLimit,
  postChannel,
  promotedIn,
  venuePromotionCounts,
  venueWeeklyLimit,
  WeekPromotion,
} from './instagram-promotion-rules';
import {
  ClaimChannel,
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
  /** The New Year campaign posts a carousel today: the weekly post steps aside. */
  | 'campaign-day'
  /** INSTAGRAM_ACCESS_TOKEN or R2 isn't set up. */
  | 'not-configured'
  /** The account reached Instagram's publishing limit for 24 hours. */
  | 'over-budget'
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
  /** A New Year post's theme, when its events all fit one. */
  theme?: NewYearTheme | null;
  /** A New Year post's events that had been shown before. */
  repeats?: number;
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
  /** Monday's overview: its list slides and venues, and the week's other events. */
  overview?: { slides: number; venues: number; more: number };
  /** Today's post of this kind, when one went out or is going out. */
  record: PostRecord | null;
}

export interface NewYearPostPlan {
  configured: { instagram: boolean; r2: boolean };
  /** The slot running now, if one is, and its record. */
  dueSlot: { slot: string; record: NewYearSlotRecord | null } | null;
  nextSlot: string | null;
  /** Events a carousel now could show… */
  candidates: number;
  /** …of which never shown… */
  unshown: number;
  /** …and those left out: shown today, or too recently in a carousel. */
  held: { shownToday: number; coolingDown: number };
  /** What a carousel now would show. */
  theme: NewYearTheme | null;
  events: PlannedEvent[];
  repeats: number;
  caption: string | null;
  error?: string;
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

/* A post's events, and what the campaign's picks say about them. */
interface PostSelection {
  events: PostEvent[];
  theme: NewYearTheme | null;
  /** Events shown before (the campaign's). */
  repeats: number;
  /** Events left out: shown today, or too recently (the campaign's). */
  held: { shownToday: number; coolingDown: number };
  unshown: number;
  /** Monday's overview: its venues on their slides, and the week's other events. */
  overview?: OverviewPlan;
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
  /** Where its events count as promoted (instagram-promotion-rules.ts). */
  channel: ClaimChannel;
  /** Whether it leaves out venues at their weekly limit: the groups' posts. */
  venueLimit: boolean;
  /**
   * Monday's overview: its events are listed by venue on text slides, so
   * they need no picture (instagram-overview-rules.ts).
   */
  overview?: true;
  folder: string;
  /** What it is in the ledger: its lifecycle and expiry. */
  content: ContentSpec;
  window: EventWindow;
  /** Events it leaves out: the New Year campaign's, for the weekly posts. */
  reserved: EventWindow | null;
  look: SlideLook;
  /** The language of its slides and caption: INSTAGRAM_LANGUAGE's. */
  language: InstagramLanguage;
  /** The fewest events it goes out with. */
  minEvents: number;
  /** Picks its events from the candidates. */
  pick: (candidates: readonly PostEvent[]) => PostSelection;
  caption: (selection: PostSelection) => string;
  cover: (selection: PostSelection) => CoverSlide;
  closing: Slide;
  /**
   * A New Year campaign's post. The campaign shows events again, so events
   * the history has stay candidates, its claims only record first
   * showings, and its own record keeps every showing.
   */
  newYear?: { campaign: NewYearCampaign };
}

const RECORD_KEY_PREFIX = 'instagram-posts:published';

const NEW_YEAR_SLOT_KEY_PREFIX = 'instagram-posts:new-year-slot';

/* A campaign carousel goes out with this few events, rather than none,
 * when no more can be shown. */
const NEW_YEAR_MIN_POST_EVENTS = 2;

/* A post with this many events or more has the list slide before its
 * closing one: the summary the skills say people save and screenshot. */
const MIN_RECAP_EVENTS = 3;

/* An overview event's picture: its slides show none. */
const NO_PICTURE = Buffer.alloc(0);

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
 * many runs try. A weekly post shows an event once: it leaves out the
 * events the Stories or an earlier post showed, through the history they
 * share. The campaign shows events again after a cooldown, and the weekly
 * posts leave New Year's Eve and Day to it.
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
    private readonly newYear: InstagramNewYearService,
    private readonly ledger: InstagramContentLedgerService,
  ) {}

  /**
   * Today's scheduled post, unless it went out already: the cron's run. On
   * a day the New Year campaign posts a carousel it steps aside, so that
   * the feed gets one post a day.
   */
  async publishScheduledPost(now = new Date()): Promise<InstagramPostRun> {
    const window = postWindow(now);
    const kind = this.schedule().byWeekday.get(window.weekday) ?? null;
    if (!kind) return emptyRun(window.date, null, 'nothing-scheduled');
    if (hasNewYearPostOn(window.date, now, this.newYearSchedule().times)) {
      this.logger.log(
        `Instagram ${kind} post for ${window.date} steps aside: the New Year campaign posts a carousel today`,
      );
      return emptyRun(window.date, kind, 'campaign-day');
    }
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
    const selection = post ? post.pick(await this.candidates(post, now)) : null;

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
      events: selection?.events.map(plannedEvent) ?? [],
      caption:
        post && selection && selection.events.length >= post.minEvents
          ? post.caption(selection)
          : null,
      ...(selection?.overview
        ? {
            overview: {
              slides: selection.overview.slides.length,
              venues: selection.overview.slides.flat().length,
              more: selection.overview.more,
            },
          }
        : {}),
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
   * slot that failed, or found the account at its publishing limit, is tried
   * again 10 and 30 minutes after its time.
   */
  async publishDueNewYearPost(
    now = new Date(),
  ): Promise<InstagramPostRun | null> {
    const schedule = this.newYearSchedule();
    const slot = dueNewYearSlot(now, schedule.times, publishDelay('new-year'));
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

    const run = await this.publishNewYear(now, slot, schedule);
    // The run publishing it records the slot when it is done.
    if (run.outcome === 'in-progress') return run;

    const attempts = (recorded?.attempts ?? 0) + 1;
    const retryable = run.outcome === 'failed' || run.outcome === 'over-budget';
    const next = retryable ? retryAt(slot, attempts) : null;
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
    if (retryable || run.outcome === 'not-enough-events') {
      this.newYear.log(retryable ? 'warn' : 'log', 'slot-skipped', {
        format: 'post',
        slot: slot.key,
        reason: run.outcome,
        attempts,
        retryAt: record.retryAt,
        error: run.error,
      });
    }
    return { ...run, attempts, retryAt: record.retryAt };
  }

  /**
   * A New Year campaign post now, outside its schedule (once a day), under
   * the same rules. With dryRun the slides are only stored to look at: no
   * history is written and no slot used.
   */
  async publishNewYearPost({
    dryRun = false,
    now = new Date(),
  }: { dryRun?: boolean; now?: Date } = {}): Promise<InstagramPostRun> {
    const schedule = this.newYearSchedule();
    if (!dryRun) return this.publishNewYear(now, null, schedule);
    const campaign = newYearCampaign(now);
    const promotions = await this.newYear.promotions(campaign);
    return this.publishCarousel(
      this.newYearPost(now, null, promotions, schedule),
      { dryRun: true, now },
    );
  }

  /** What a campaign carousel now would show, and why. Changes nothing. */
  async planNewYearPost(now = new Date()): Promise<NewYearPostPlan> {
    const schedule = this.newYearSchedule();
    const delay = publishDelay('new-year');
    const slot = dueNewYearSlot(now, schedule.times, delay);
    const next = nextNewYearSlots(now, schedule.times, 1, delay)[0] ?? null;
    const plan: NewYearPostPlan = {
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
      nextSlot: next?.key ?? null,
      candidates: 0,
      unshown: 0,
      held: { shownToday: 0, coolingDown: 0 },
      theme: null,
      events: [],
      repeats: 0,
      caption: null,
    };

    try {
      const promotions = await this.newYear.promotions(newYearCampaign(now));
      const post = this.newYearPost(now, slot ?? next, promotions, schedule);
      const candidates = await this.candidates(post, now);
      const selection = post.pick(candidates);
      return {
        ...plan,
        candidates: candidates.length,
        unshown: selection.unshown,
        held: selection.held,
        theme: selection.theme,
        events: selection.events.map(plannedEvent),
        repeats: selection.repeats,
        caption:
          selection.events.length >= post.minEvents
            ? post.caption(selection)
            : null,
      };
    } catch (error) {
      return { ...plan, error: message(error) };
    }
  }

  /* A weekly post of kind: the rest of the week's events, the week's slides
   * and caption. */
  private weeklyPost(kind: PostKind, now: Date): CarouselPost {
    if (
      kind === 'week' &&
      weeklyOverviewEnabled(process.env.INSTAGRAM_WEEKLY_OVERVIEW)
    ) {
      return this.overviewPost(now);
    }
    return this.weeklyPostOf(kind, now);
  }

  /* A weekly post of kind with an event a slide: the groups' posts, and
   * Monday's while the overview is off. */
  private weeklyPostOf(kind: PostKind, now: Date): CarouselPost {
    const window = postWindow(now);
    const language = instagramLanguage();
    return {
      date: window.date,
      kind,
      name: `${kind} post for ${window.date}`,
      recordKey: `${RECORD_KEY_PREFIX}:${window.date}:${kind}`,
      runKey: `feed:${window.date}:${kind}`,
      channel: postChannel(kind),
      // Monday's overview shows the whole week and doesn't count.
      venueLimit: postChannel(kind) === 'feed',
      folder: `${window.date}-${kind}`,
      content: weeklyPostContent(kind, window.date),
      window,
      reserved: newYearReservation(now, newYearSchedules()),
      look: 'standard',
      language,
      minEvents: MIN_EVENTS_PER_POST,
      pick: (candidates) => ({
        events: pickEvents(candidates, kind, maxEventsPerPost()),
        theme: null,
        repeats: 0,
        held: { shownToday: 0, coolingDown: 0 },
        unshown: candidates.length,
      }),
      caption: ({ events }) => buildCaption(kind, events, window, language),
      cover: ({ events }) => ({
        type: 'cover',
        kind,
        dateRange: formatDateRange(window, language),
        eventCount: events.length,
        groups: groupsOf(events),
      }),
      closing: { type: 'closing' },
    };
  }

  /* Monday's overview: the rest of the week's events by venue, the
   * most-followed first, on list slides; a closing slide counts the events
   * they had no room for. The cover and the closing slide take two of
   * INSTAGRAM_POSTS_MAX_SLIDES. Its events need no picture. */
  private overviewPost(now: Date): CarouselPost {
    const post = this.weeklyPostOf('week', now);
    const listSlides = maxSlides(process.env.INSTAGRAM_POSTS_MAX_SLIDES) - 2;
    return {
      ...post,
      overview: true,
      pick: (candidates) => {
        const overview = planOverview(candidates, listSlides);
        return {
          events: overview.shown,
          theme: null,
          repeats: 0,
          held: { shownToday: 0, coolingDown: 0 },
          unshown: candidates.length,
          overview,
        };
      },
      // The first line counts the whole week too.
      caption: ({ events, overview }) =>
        buildCaption(
          'week',
          events,
          postWindow(now),
          post.language,
          events.length + (overview?.more ?? 0),
        ),
      cover: ({ events, overview }) => ({
        ...post.cover({
          events,
          theme: null,
          repeats: 0,
          held: { shownToday: 0, coolingDown: 0 },
          unshown: 0,
        }),
        // The whole week's events, the ones the app lists too.
        eventCount: events.length + (overview?.more ?? 0),
      }),
    };
  }

  /* A New Year campaign post: up to the slot's events of New Year's Eve and
   * Day still to come, never-shown ones first, in the campaign's look. A
   * slot's post goes out once; one made by hand once a day. */
  private newYearPost(
    now: Date,
    slot: NewYearSlot | null,
    promotions: NewYearPromotion[],
    schedule: NewYearSchedule,
  ): CarouselPost {
    const campaign = newYearCampaign(now);
    const window = newYearPostWindow(now, campaign);
    const cooldowns = newYearCooldowns();
    const language = instagramLanguage();
    const date = calendarDateInZone(now, POST_TIME_ZONE);
    const name = slot?.key ?? 'manual';
    const at = slot?.at ?? now;
    const count = Math.min(
      slot?.events ?? DEFAULT_POST_EVENTS,
      maxEventsPerPost(),
    );
    const nthToday = slot
      ? newYearSlots(campaign, schedule.times).filter(
          (other) => other.date === slot.date && other.time < slot.time,
        ).length
      : 0;
    const themes = themeOrder(
      slot ?? { date, time: formatTime(now.toISOString()) },
      nthToday,
      campaign,
    );

    return {
      date,
      kind: 'week',
      newYearSlot: name,
      name: `New Year post for ${slot?.key ?? date}`,
      recordKey: `${RECORD_KEY_PREFIX}:${slot?.key ?? date}:new-year`,
      runKey: `feed:new-year:${name}`,
      // The campaign keeps its own rules (instagram-new-year-rules.ts).
      channel: 'feed',
      venueLimit: false,
      folder: `new-year-${name.replace(':', '')}`,
      content: newYearContent('carousel', campaign, date),
      window,
      reserved: null,
      look: 'new-year',
      language,
      minEvents: NEW_YEAR_MIN_POST_EVENTS,
      pick: (candidates) => {
        const tiers = newYearTiers(
          candidates,
          promotions,
          'feed',
          now,
          campaign,
          cooldowns,
        );
        const picked = pickNewYearPost(tiers, count, themes);
        const unshown = new Set(tiers.unshown.map((event) => event.id));
        return {
          ...picked,
          repeats: picked.events.filter((event) => !unshown.has(event.id))
            .length,
          held: {
            shownToday: tiers.shownToday.length,
            coolingDown: tiers.coolingDown.length,
          },
          unshown: unshown.size,
        };
      },
      caption: ({ events, theme }) =>
        buildNewYearCaption(events, { campaign, window, at, theme, language }),
      cover: ({ events, theme }) => ({
        type: 'new-year-cover',
        occasion: campaign.occasion,
        year: campaign.year + 1,
        newYearsDay: isNewYearsDay(window.from, campaign),
        theme: theme
          ? newYearCopy(language, campaign.occasion).themes[theme]
          : null,
        dateRange: newYearDateRange(window, campaign, language),
        countdown: newYearCountdown(at, campaign, language),
        eventCount: events.length,
        groups: groupsOf(events),
      }),
      closing: { type: 'new-year-closing' },
      newYear: { campaign },
    };
  }

  /* A campaign post run, holding the lock the campaign's stories hold too,
   * so that the two read and add to its history one after another. */
  private async publishNewYear(
    now: Date,
    slot: NewYearSlot | null,
    schedule: NewYearSchedule,
  ): Promise<InstagramPostRun> {
    const date = calendarDateInZone(now, POST_TIME_ZONE);
    const run = (outcome: InstagramPostOutcome, error?: string) => ({
      ...emptyRun(date, 'week', outcome),
      newYearSlot: slot?.key ?? 'manual',
      error,
    });
    const result = await withPublishingLock(
      this.redisService,
      `new-year-post:${slot?.key ?? 'manual'}`,
      now,
      async () => {
        let promotions: NewYearPromotion[];
        try {
          promotions = await this.newYear.promotions(newYearCampaign(now));
        } catch (error) {
          return run('failed', message(error));
        }
        return this.publishCarousel(
          this.newYearPost(now, slot, promotions, schedule),
          { dryRun: false, now },
        );
      },
    );
    if (result === 'busy') return run('in-progress');
    if (result === 'unavailable') {
      return run('failed', "Redis didn't answer, so nothing was posted");
    }
    return result;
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

      const quota = await this.graph.publishingQuota();
      const limit = dailyLimit(process.env.INSTAGRAM_DAILY_LIMIT);
      if (publishingAllowance(quota, 'feed', 1, limit) === 0) {
        const error = `the account published ${quota?.used} posts in 24 hours, and Tulum's limit is ${Math.min(limit, quota?.total ?? limit)}`;
        if (post.newYear) {
          this.newYear.log('warn', 'publishing-limit', {
            format: 'post',
            slot: post.newYearSlot,
            ...quota,
          });
        } else {
          this.logger.warn(`Instagram ${post.name} waits: ${error}`);
        }
        return { ...run, outcome: 'over-budget', error };
      }
    }

    let { picked, selection } = await this.pickWithPictures(post, now);
    run.events = picked.map(({ event }) => plannedEvent(event));
    if (post.newYear) {
      Object.assign(run, {
        theme: selection.theme,
        repeats: selection.repeats,
      });
      const { shownToday, coolingDown } = selection.held;
      if (shownToday + coolingDown > 0) {
        this.newYear.log('log', 'cooldown', {
          format: 'post',
          slot: post.newYearSlot,
          shownToday,
          coolingDown,
        });
      }
    }
    if (picked.length < post.minEvents) {
      if (post.newYear) {
        this.newYear.log('log', 'not-enough-events', {
          format: 'post',
          slot: post.newYearSlot,
          available: picked.length,
          needed: post.minEvents,
        });
      } else {
        this.logger.log(
          `Instagram ${post.name}: ${picked.length} events, too few to post`,
        );
      }
      return { ...run, outcome: 'not-enough-events' };
    }
    let caption = post.caption(selection);
    run.caption = caption;
    const id = runId();

    if (dryRun) {
      await this.deleteSlides(PREVIEW_FOLDER);
      const slides = await this.storeSlides(
        `${PREVIEW_FOLDER}${post.folder}-${id}/`,
        post,
        slidesOf(post, picked, selection),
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

    const runKey = `${post.runKey}:${id}`;
    let historyClaim: HistoryClaim | null;
    try {
      historyClaim = await this.claimEvents(
        picked.map(({ event }) => event.id),
        post.channel,
        runKey,
        now,
      );
    } catch (error) {
      // Without the claim, a story could show the same events meanwhile.
      await this.redisService.del(key);
      this.logger.error(`Instagram ${post.name} not posted: ${message(error)}`);
      return { ...run, outcome: 'failed', error: message(error) };
    }
    // The campaign shows events again: its claims only record first
    // showings, and its runs hold the lock against each other.
    // Only Monday's run, under its record in Redis, claims in the overview's
    // channel, so it gets all its events.
    if (
      historyClaim &&
      !post.newYear &&
      !post.overview &&
      historyClaim.eventIds.length < picked.length
    ) {
      // A story claimed some of them since they were picked.
      const claimedIds = new Set(historyClaim.eventIds);
      picked = picked.filter(({ event }) => claimedIds.has(event.id));
      selection = {
        ...selection,
        events: picked.map(({ event }) => event),
      };
      run.events = picked.map(({ event }) => plannedEvent(event));
      if (picked.length < post.minEvents) {
        await this.releaseEvents(historyClaim);
        await this.redisService.del(key);
        return { ...run, outcome: 'not-enough-events', caption: null };
      }
      caption = post.caption(selection);
      run.caption = caption;
    }

    const slides = slidesOf(post, picked, selection);
    // The ledger has the post before it goes out; without the ledger, it
    // goes out unrecorded, as before.
    const entry = await this.ledger.begin({
      content: post.content,
      runKey,
      caption,
      events: picked.map(({ event }) => ledgerEvent(event)),
      itemCount: slides.length,
      startedAt: now,
    });
    await this.graph.renewTokenIfDue(now);
    const folder = `${SLIDES_FOLDER}${post.folder}-${id}/`;
    let result: PublishResult;
    try {
      const stored = await this.storeSlides(folder, post, slides);
      result = await this.graph.publishCarousel(stored, caption);
    } catch (error) {
      result = { status: 'failed', error: message(error) };
    } finally {
      // Instagram keeps its own copies once the containers are ready.
      await this.deleteSlides(folder);
    }
    await this.recordEvents(historyClaim, result);
    await this.ledger.settle(entry, result);
    if (post.newYear && result.status !== 'failed') {
      await this.newYear.record(
        post.newYear.campaign,
        picked.map(({ event }) => ({
          eventId: event.id,
          title: event.title,
          format: 'feed',
          at: now.toISOString(),
          runKey,
          status: result.status === 'published' ? 'published' : 'unknown',
          ...(result.status === 'published'
            ? { mediaId: result.mediaId, permalink: result.permalink }
            : {}),
        })),
      );
      this.newYear.log(
        result.status === 'published' ? 'log' : 'error',
        'published',
        {
          format: 'post',
          slot: post.newYearSlot,
          status: result.status,
          events: picked.length,
          repeats: selection.repeats,
          theme: selection.theme,
          ...(result.status === 'published'
            ? { mediaId: result.mediaId, permalink: result.permalink }
            : { error: result.error }),
        },
      );
    }
    return this.record(post, run, result);
  }

  /* Claims the post's events in the history; null without the history
   * table, which the posts can do without. */
  private async claimEvents(
    eventIds: string[],
    channel: ClaimChannel,
    runKey: string,
    now: Date,
  ): Promise<HistoryClaim | null> {
    try {
      const claimed = await this.history.claim(eventIds, channel, runKey, now);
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
        `Couldn't record ${claim.runKey}'s events as ${result.status} in the history: ${message(error)}`,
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

  /* The post's window's events with a picture stored in R2, less the
   * reserved ones and, unless the post may show events again (the
   * campaign's), those its channel promoted and those at venues at their
   * weekly limit. */
  private async candidates(
    post: CarouselPost,
    now: Date,
  ): Promise<PostEvent[]> {
    const { window, reserved } = post;
    const keepPromoted = Boolean(post.newYear);
    const [events, promoted, week] = await Promise.all([
      this.data.fetchEvents(window.from, window.until),
      keepPromoted ? Promise.resolve([]) : this.promoted(window),
      post.venueLimit ? this.weekPromotions(now) : Promise.resolve([]),
    ]);
    const eligible = withoutPromoted(
      withoutReserved(events, reserved).filter(
        (event) =>
          post.overview ||
          this.r2Service.extractKeyFromUrl(event.pictureUrl) !== null,
      ),
      promotedIn(promoted, post.channel),
    );
    return post.venueLimit
      ? belowVenueLimit(
          eligible,
          venuePromotionCounts(week),
          venueWeeklyLimit(process.env.INSTAGRAM_VENUE_WEEKLY_LIMIT),
        )
      : eligible;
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

  /* The week's promotions, for the venue limit; none without the history. */
  private async weekPromotions(now: Date): Promise<WeekPromotion[]> {
    try {
      return await this.history.weekPromotions(now);
    } catch (error) {
      if (!(error instanceof PublicationHistoryMissingError)) throw error;
      return [];
    }
  }

  /* The post's events with their pictures. An event whose picture won't
   * download is swapped for the next pick. */
  private async pickWithPictures(
    post: CarouselPost,
    now: Date,
  ): Promise<{ picked: EventWithPicture[]; selection: PostSelection }> {
    let candidates = await this.candidates(post, now);
    if (post.overview) {
      // Its list slides show no pictures.
      const selection = post.pick(candidates);
      return {
        picked: selection.events.map((event) => ({
          event,
          picture: NO_PICTURE,
        })),
        selection,
      };
    }
    for (let round = 1; ; round++) {
      const selection = post.pick(candidates);
      const downloads = await Promise.all(
        selection.events.map((event) => downloadPicture(event.pictureUrl)),
      );
      const picked = selection.events.flatMap(
        (event, i): EventWithPicture[] => {
          const download = downloads[i];
          return 'picture' in download
            ? [{ event, picture: download.picture }]
            : [];
        },
      );
      if (
        picked.length === selection.events.length ||
        round === PICTURE_ROUNDS
      ) {
        return {
          picked,
          selection: { ...selection, events: picked.map(({ event }) => event) },
        };
      }

      const failed = new Set<string>();
      selection.events.forEach((event, i) => {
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
    slides: SlideToStore[],
  ): Promise<CarouselSlide[]> {
    const stored: CarouselSlide[] = [];
    for (const [index, { slide, venueHandle }] of slides.entries()) {
      const jpeg = await renderSlide(
        slide,
        { number: index + 1, total: slides.length },
        post.look,
        post.language,
      );
      const imageUrl = await this.r2Service.uploadBuffer(
        `${folder}${String(index + 1).padStart(2, '0')}.jpg`,
        jpeg,
        'image/jpeg',
      );
      stored.push({
        imageUrl,
        userTags:
          venueHandle && venueTagsEnabled(process.env.INSTAGRAM_VENUE_TAGS)
            ? [{ username: venueHandle, ...VENUE_TAG_POSITION }]
            : [],
        altText: slideAltText(slide, post.language),
      });
    }
    return stored;
  }

  private async deleteSlides(folder: string): Promise<void> {
    try {
      await this.r2Service.deleteFolder(folder);
    } catch (error) {
      this.logger.warn(
        `Couldn't delete the Instagram slides in ${folder}: ${message(error)}`,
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

/* A post's slides, in order: the cover, one per event, the list when it
 * has enough events, and the closing one. */
function slidesOf(
  post: CarouselPost,
  picked: EventWithPicture[],
  selection: PostSelection,
): SlideToStore[] {
  const cover = post.cover(selection);
  const events = picked.map(({ event }) => event);
  if (selection.overview) {
    const { slides, more } = selection.overview;
    const heading = coverHeading(cover, post.language);
    return [
      { slide: cover, venueHandle: null },
      ...slides.map(
        (venues): SlideToStore => ({
          slide: { type: 'venue-list', heading, venues },
          venueHandle: null,
        }),
      ),
      {
        slide: more > 0 ? { type: 'overview-closing', more } : post.closing,
        venueHandle: null,
      },
    ];
  }
  return [
    { slide: cover, venueHandle: null },
    ...picked.map(
      ({ event, picture }): SlideToStore => ({
        slide: { type: 'event', event, picture },
        venueHandle: event.instagramHandle,
      }),
    ),
    ...(events.length >= MIN_RECAP_EVENTS && events.length <= MAX_RECAP_EVENTS
      ? [
          {
            slide: {
              type: 'recap',
              heading: coverHeading(cover, post.language),
              events,
            },
            venueHandle: null,
          } satisfies SlideToStore,
        ]
      : []),
    { slide: post.closing, venueHandle: null },
  ];
}

/* The events a post can show: its slides less the cover, the list and the
 * closing one. */
function maxEventsPerPost(): number {
  return maxSlides(process.env.INSTAGRAM_POSTS_MAX_SLIDES) - 3;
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

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
