import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { RedisService } from '../redis/redis.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  DEFAULT_VENUE_CAPACITY_FILTER,
  parseVenueCapacityFilter,
  VenueCapacity,
  VenueCapacityFilter,
  visibleCapacities,
} from './venue-capacity';

/** The feature_flags row that holds the filter. */
export const VENUE_CAPACITY_FILTER_FLAG = 'venue_capacity_filter';

const CACHE_KEY = 'feature-flags:venue_capacity_filter:v1';
/**
 * How long API instances keep the filter, in seconds. Saving it clears
 * the cache, so a change shows on the next request; the time only bounds a
 * change made in the database by hand.
 */
const CACHE_SECONDS = 30;

/**
 * The venue capacity filter, a feature flag in the feature_flags table:
 * whether discovery leaves out the events of venues below a capacity
 * category. Admins change it on the dashboard, without a new app build.
 */
@Injectable()
export class VenueCapacityFilterService {
  private readonly logger = new Logger(VenueCapacityFilterService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly redis: RedisService,
  ) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  /** The filter as saved; off while there is none. */
  async getFilter(): Promise<VenueCapacityFilter> {
    return this.redis.remember(CACHE_KEY, CACHE_SECONDS, () =>
      this.readFilter(),
    );
  }

  /**
   * The categories whose venues' events discovery shows now, or null when
   * it shows every venue's (the filter is off).
   */
  async visibleCapacities(): Promise<VenueCapacity[] | null> {
    return visibleCapacities(await this.getFilter());
  }

  /** Saves the filter; every API instance uses it from the next request. */
  async setFilter(
    filter: VenueCapacityFilter,
    userId: string,
  ): Promise<VenueCapacityFilter> {
    const saved: VenueCapacityFilter = {
      enabled: filter.enabled,
      minimumCapacity: filter.minimumCapacity,
      includeUnknownCapacity: filter.includeUnknownCapacity,
    };
    const { error } = await this.db.from('feature_flags').upsert(
      {
        key: VENUE_CAPACITY_FILTER_FLAG,
        value: saved,
        updated_at: new Date().toISOString(),
        updated_by: userId,
      },
      { onConflict: 'key' },
    );
    if (error) {
      if (isMissingTableOrColumn(error)) {
        throw new ServiceUnavailableException(
          'The venue capacity migration is not applied yet',
        );
      }
      throw error;
    }
    await this.redis.del(CACHE_KEY);
    return saved;
  }

  private async readFilter(): Promise<VenueCapacityFilter> {
    const { data, error } = await this.db
      .from('feature_flags')
      .select('value')
      .eq('key', VENUE_CAPACITY_FILTER_FLAG)
      .maybeSingle<{ value: unknown }>();
    if (error) {
      // Before the migration there is no table, and discovery stays as it
      // was.
      if (isMissingTableOrColumn(error)) return DEFAULT_VENUE_CAPACITY_FILTER;
      throw error;
    }
    if (!data) return DEFAULT_VENUE_CAPACITY_FILTER;

    const filter = parseVenueCapacityFilter(data.value);
    if (!filter) {
      // Saved by hand with a mistake: showing every event is what the app
      // did before the filter, and hiding them all would empty it.
      this.logger.warn(
        `feature_flags.${VENUE_CAPACITY_FILTER_FLAG} is not a valid filter, so the filter is off`,
      );
      return DEFAULT_VENUE_CAPACITY_FILTER;
    }
    return filter;
  }
}
