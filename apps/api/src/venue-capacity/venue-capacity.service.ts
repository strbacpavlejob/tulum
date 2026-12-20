import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PostgrestError } from '@supabase/supabase-js';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { SupabaseService } from '../supabase/supabase.service';
import { UpdateVenueCapacityDto } from './dto/update-venue-capacity.dto';
import {
  CAPACITY_CLASSIFICATION_COLUMNS,
  CAPACITY_CONFIDENCES,
  CAPACITY_STATUSES,
  isCapacityVisible,
  UNKNOWN_CAPACITY,
  VENUE_CAPACITIES,
  VENUE_CAPACITY_ORDER,
  VenueCapacityFilter,
} from './venue-capacity';
import { VenueCapacityFilterService } from './venue-capacity-filter.service';

/** Rows asked for a page. Supabase's PostgREST returns at most 1,000. */
const PAGE_ROWS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface VenueRow {
  id: string;
  name: string;
  venue_type: string;
  address: string;
  scraper: string | null;
  capacity_category: string | null;
  capacity_estimate_min: number | null;
  capacity_estimate_max: number | null;
  capacity_verified: number | null;
  capacity_confidence: string | null;
  capacity_status: string | null;
  capacity_evidence: unknown;
  capacity_sources: string[] | null;
  capacity_notes: string | null;
  capacity_analyzed_at: string | null;
  venue_contacts: { instagram_handle: string | null } | null;
}

/** How much of discovery a filter leaves: venues with events, and events. */
export interface Visibility {
  venues: number;
  events: number;
}

function migrationMissing(): ServiceUnavailableException {
  return new ServiceUnavailableException(
    'The venue capacity migration is not applied yet',
  );
}

function countBy<T>(items: T[], key: (item: T) => string, keys: string[]) {
  const counts: Record<string, number> = Object.fromEntries(
    keys.map((k) => [k, 0]),
  );
  for (const item of items) {
    const k = key(item);
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

/**
 * Venue capacity classifications for Tulum admins: the list with each
 * venue's upcoming events, manual overrides, and how much of discovery each
 * threshold would leave. The filter itself is VenueCapacityFilterService's.
 */
@Injectable()
export class VenueCapacityService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly filterService: VenueCapacityFilterService,
  ) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  /** Every venue's classification, those with the most events first. */
  async listVenues() {
    const [venues, upcoming] = await Promise.all([
      this.readVenues(),
      this.upcomingEventsByVenue(),
    ]);
    return venues
      .map(({ venue_contacts, ...venue }) => ({
        ...venue,
        instagram_handle: venue_contacts?.instagram_handle ?? null,
        upcoming_events: upcoming.get(venue.id) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.upcoming_events - a.upcoming_events || a.name.localeCompare(b.name),
      );
  }

  /**
   * An admin's classification of a venue. It is marked manual, so research
   * never changes it, unless the admin hands it back (needs_review). The
   * research evidence stays, with a note of the override.
   */
  async overrideVenue(
    venueId: string,
    update: UpdateVenueCapacityDto,
    userId: string,
  ) {
    const min = update.capacity_estimate_min;
    const max = update.capacity_estimate_max;
    if (typeof min === 'number' && typeof max === 'number' && max < min) {
      throw new BadRequestException(
        'capacity_estimate_max must not be below capacity_estimate_min',
      );
    }

    const { data: venue, error: readError } = await this.db
      .from('venues')
      .select('id, capacity_evidence')
      .eq('id', venueId)
      .maybeSingle<{ id: string; capacity_evidence: unknown }>();
    if (readError) {
      if (isMissingTableOrColumn(readError)) throw migrationMissing();
      throw readError;
    }
    if (!venue) throw new NotFoundException('Venue not found');

    const now = new Date().toISOString();
    const status = update.capacity_status ?? 'manual';
    const evidence: unknown[] = Array.isArray(venue.capacity_evidence)
      ? (venue.capacity_evidence as unknown[])
      : [];
    const changes: Record<string, unknown> = {
      capacity_category: update.capacity_category,
      capacity_confidence: update.capacity_confidence,
      capacity_status: status,
      capacity_analyzed_at: now,
      capacity_evidence: [
        ...evidence,
        {
          type: status === 'manual' ? 'manual_override' : 'released',
          category: update.capacity_category,
          user_id: userId,
          at: now,
          ...(update.capacity_notes ? { summary: update.capacity_notes } : {}),
        },
      ],
    };
    // Left out, a field keeps its value; null clears it.
    for (const column of [
      'capacity_estimate_min',
      'capacity_estimate_max',
      'capacity_verified',
      'capacity_notes',
      'capacity_sources',
    ] as const) {
      if (update[column] !== undefined) changes[column] = update[column];
    }

    const { data, error } = await this.db
      .from('venues')
      .update(changes)
      .eq('id', venueId)
      .select(`id, name, ${CAPACITY_CLASSIFICATION_COLUMNS.join(', ')}`)
      .single();
    if (error) {
      if (isMissingTableOrColumn(error)) throw migrationMissing();
      throw error;
    }
    return data;
  }

  /**
   * The classifications counted, and what discovery would show at every
   * minimum: the venues with upcoming events and their events, leaving
   * venues of unknown capacity out and letting them in. Upcoming means
   * active and not over, as the feed counts them.
   */
  async summary() {
    const [venues, upcoming, filter] = await Promise.all([
      this.readVenues(),
      this.upcomingEventsByVenue(),
      this.filterService.getFilter(),
    ]);
    const withEvents = venues.filter((venue) => upcoming.has(venue.id));

    const visibility = (current: VenueCapacityFilter): Visibility => {
      const shown = withEvents.filter((venue) =>
        isCapacityVisible(venue.capacity_category, current),
      );
      return {
        venues: shown.length,
        events: shown.reduce(
          (sum, venue) => sum + (upcoming.get(venue.id) ?? 0),
          0,
        ),
      };
    };
    const category = (venue: VenueRow) =>
      venue.capacity_category ?? UNKNOWN_CAPACITY;

    return {
      filter,
      shownNow: visibility(filter),
      totals: {
        venues: venues.length,
        venuesWithUpcomingEvents: withEvents.length,
        upcomingEvents: [...upcoming.values()].reduce((a, b) => a + b, 0),
      },
      categories: countBy(venues, category, [...VENUE_CAPACITIES]),
      categoriesWithUpcomingEvents: countBy(withEvents, category, [
        ...VENUE_CAPACITIES,
      ]),
      statuses: countBy(
        venues,
        (venue) => venue.capacity_status ?? 'unresearched',
        [...CAPACITY_STATUSES],
      ),
      confidences: countBy(
        venues,
        (venue) => venue.capacity_confidence ?? 'UNKNOWN',
        [...CAPACITY_CONFIDENCES],
      ),
      thresholds: VENUE_CAPACITY_ORDER.map((minimumCapacity) => ({
        minimumCapacity,
        withoutUnknown: visibility({
          enabled: true,
          minimumCapacity,
          includeUnknownCapacity: false,
        }),
        withUnknown: visibility({
          enabled: true,
          minimumCapacity,
          includeUnknownCapacity: true,
        }),
      })),
    };
  }

  /**
   * Every venue's active events from now until `days` ahead, the filter
   * aside, in start order: admin tools such as Outreach see the venues
   * discovery hides too. An event that is on counts, as in the feed.
   */
  upcomingEvents(days: number) {
    const now = Date.now();
    return this.readAll<{
      id: string;
      title: string;
      venue_id: string;
      start_date_time: string;
    }>((from, to) =>
      this.db
        .from('events')
        .select('id, title, venue_id, start_date_time')
        .eq('status', 'active')
        .gte('end_date_time', new Date(now).toISOString())
        .lte('start_date_time', new Date(now + days * DAY_MS).toISOString())
        .order('start_date_time')
        .order('id')
        .range(from, to),
    );
  }

  private readVenues(): Promise<VenueRow[]> {
    return this.readAll<VenueRow>((from, to) =>
      this.db
        .from('venues')
        .select(
          `id, name, venue_type, address, scraper, ${CAPACITY_CLASSIFICATION_COLUMNS.join(', ')}, venue_contacts(instagram_handle)`,
        )
        .order('id')
        .range(from, to),
    );
  }

  /** How many active events that aren't over each venue has. */
  private async upcomingEventsByVenue(): Promise<Map<string, number>> {
    // Stored as UTC without an offset, as the feed compares them.
    const now = new Date().toISOString();
    const rows = await this.readAll<{ venue_id: string }>((from, to) =>
      this.db
        .from('events')
        .select('venue_id')
        .eq('status', 'active')
        .gte('end_date_time', now)
        .order('id')
        .range(from, to),
    );
    const counts = new Map<string, number>();
    for (const { venue_id } of rows) {
      counts.set(venue_id, (counts.get(venue_id) ?? 0) + 1);
    }
    return counts;
  }

  /** Every row of a query, a page at a time. */
  private async readAll<T>(
    page: (
      from: number,
      to: number,
    ) => PromiseLike<{ data: unknown; error: PostgrestError | null }>,
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE_ROWS) {
      const { data, error } = await page(from, from + PAGE_ROWS - 1);
      if (error) {
        if (isMissingTableOrColumn(error)) throw migrationMissing();
        throw error;
      }
      const batch = (data ?? []) as T[];
      rows.push(...batch);
      if (batch.length < PAGE_ROWS) return rows;
    }
  }
}
