import { Injectable, Logger } from '@nestjs/common';
import { toUtcIsoString } from '../common/db-timestamp';
import { isMissingTableOrColumn } from '../common/missing-schema';
import { countTicketsByEvent } from '../common/ticket-counts';
import { SupabaseService } from '../supabase/supabase.service';
import { normalizeInstagramHandle } from '../venue-pictures/venue-picture-rules';
import {
  groupOfVenueType,
  isVenueType,
  PostEvent,
} from './instagram-post-rules';
import { FeatureVenue } from './instagram-venue-feature-rules';

const EVENTS_TABLE = 'events';

const EVENT_COLUMNS =
  'id, title, tags, picture_url, start_date_time, venues!inner(id, name, venue_type, picture_url, venue_contacts!venues_contact_id_fkey(instagram_handle, instagram_followers))';

/* Until migrations/20261202201116_venue_contacts_instagram_followers.sql
 * is applied, every venue ranks alike. */
const EVENT_COLUMNS_WITHOUT_FOLLOWERS = EVENT_COLUMNS.replace(
  ', instagram_followers',
  '',
);

const VENUES_TABLE = 'venues';

const VENUE_COLUMNS =
  'id, name, address, venue_type, picture_url, venue_contacts!venues_contact_id_fkey(instagram_handle, instagram_followers)';

const VENUE_COLUMNS_WITHOUT_FOLLOWERS = VENUE_COLUMNS.replace(
  ', instagram_followers',
  '',
);

interface FeatureVenueRow {
  id: string;
  name: string | null;
  address: string | null;
  venue_type: string | null;
  picture_url: string | null;
  venue_contacts: VenueContactRow | VenueContactRow[] | null;
}

interface EventRow {
  id: string;
  title: string;
  tags: string[] | null;
  picture_url: string | null;
  start_date_time: string;
  venues: VenueRow | VenueRow[] | null;
}

interface VenueRow {
  id: string;
  name: string;
  venue_type: string | null;
  picture_url: string | null;
  venue_contacts: VenueContactRow | VenueContactRow[] | null;
}

interface VenueContactRow {
  instagram_handle: string | null;
  instagram_followers?: number | null;
}

/** The weekly Instagram posts' database reads. */
@Injectable()
export class InstagramPostsDataService {
  private readonly logger = new Logger(InstagramPostsDataService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  private get db() {
    return this.supabaseService.getClient();
  }

  /**
   * Active events at imported venues that start from `from` until `until`,
   * with a picture, the number of guests going and the venue's Instagram
   * followers. Venues made in the dashboard are left out: every one so far
   * is a test venue, and development and production share the database.
   */
  async fetchEvents(from: Date, until: Date): Promise<PostEvent[]> {
    let { data, error } = await this.queryEvents(from, until, EVENT_COLUMNS);
    if (isMissingTableOrColumn(error)) {
      this.logger.warn(
        'venue_contacts.instagram_followers is missing: apply migrations/20261202201116_venue_contacts_instagram_followers.sql; until then every venue ranks alike',
      );
      ({ data, error } = await this.queryEvents(
        from,
        until,
        EVENT_COLUMNS_WITHOUT_FOLLOWERS,
      ));
    }
    if (error) {
      throw new Error(`Failed to fetch the week's events: ${error.message}`);
    }

    const rows = (data ?? []) as unknown as EventRow[];
    const guests = await countTicketsByEvent(
      this.db,
      rows.map((row) => row.id),
    );

    return rows.flatMap((row): PostEvent[] => {
      const venue = first(row.venues);
      const venueType = venue?.venue_type;
      const pictureUrl = row.picture_url || venue?.picture_url;
      // start_date_time holds UTC without an offset, which JavaScript would
      // read as the server's local time (common/db-timestamp.ts).
      const startsAt = toUtcIsoString(row.start_date_time);
      if (!venue || !isVenueType(venueType) || !pictureUrl || !startsAt) {
        return [];
      }

      const contact = first(venue.venue_contacts);
      return [
        {
          id: row.id,
          title: row.title,
          startsAt,
          pictureUrl,
          venueId: venue.id,
          venueName: venue.name,
          venueType,
          group: groupOfVenueType(venueType),
          instagramHandle: normalizeInstagramHandle(contact?.instagram_handle),
          venueFollowers: contact?.instagram_followers ?? 0,
          guestCount: guests.get(row.id) ?? 0,
          tags: row.tags ?? [],
          ownPicture: Boolean(row.picture_url),
        },
      ];
    });
  }

  /**
   * Imported venues a feature can show: with a name, an address, a type a
   * post shows and a picture. Whether the picture downloads is the
   * feature's to check.
   */
  async fetchFeatureVenues(): Promise<FeatureVenue[]> {
    let { data, error } = await this.queryVenues(VENUE_COLUMNS);
    if (isMissingTableOrColumn(error)) {
      ({ data, error } = await this.queryVenues(
        VENUE_COLUMNS_WITHOUT_FOLLOWERS,
      ));
    }
    if (error) {
      throw new Error(`Failed to fetch the venues: ${error.message}`);
    }
    return ((data ?? []) as unknown as FeatureVenueRow[]).flatMap(
      (row): FeatureVenue[] => {
        const name = row.name?.trim();
        const address = row.address?.trim();
        if (
          !name ||
          !address ||
          !row.picture_url ||
          !isVenueType(row.venue_type)
        ) {
          return [];
        }
        const contact = first(row.venue_contacts);
        return [
          {
            id: row.id,
            name,
            address,
            venueType: row.venue_type,
            group: groupOfVenueType(row.venue_type),
            pictureUrl: row.picture_url,
            instagramHandle: normalizeInstagramHandle(
              contact?.instagram_handle,
            ),
            followers: contact?.instagram_followers ?? 0,
          },
        ];
      },
    );
  }

  private queryVenues(columns: string) {
    return this.db
      .from(VENUES_TABLE)
      .select(columns)
      .not('scraper', 'is', null)
      .not('picture_url', 'is', null)
      .not('address', 'is', null);
  }

  private queryEvents(from: Date, until: Date, columns: string) {
    return this.db
      .from(EVENTS_TABLE)
      .select(columns)
      .eq('status', 'active')
      .gte('start_date_time', from.toISOString())
      .lt('start_date_time', until.toISOString())
      .not('venues.scraper', 'is', null)
      .order('start_date_time', { ascending: true });
  }
}

function first<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : (value ?? undefined);
}
