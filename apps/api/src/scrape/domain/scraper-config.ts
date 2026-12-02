import { EventStatusEnum } from './scraper-event.interfaces';
import { VenueTypeEnum } from './scraper-venue.interfaces';

export enum ScraperSource {
  GOOUT = 'goout',
  GUEST_LIST = 'guest_list',
  INSTAGRAM = 'instagram',
  EVENTZEKA = 'eventzeka',
}

/*
 * Whether a scraper saves the picture its source links. A saved picture is
 * stored in R2 right after the scrape, and the row then points there
 * (ExternalPicturesService); no picture stays a link to the source.
 */
export enum ImageStoragePolicy {
  KEEP_EMPTY = 'keep_empty',
  STORE_IN_R2 = 'store_in_r2',
}

export interface VenueTypeMapping {
  /**
   * Raw venue type returned by the scraper.
   * Example: "Nightclub"
   */
  queryValue: string | number;

  /**
   * Internal venue type.
   */
  venueType: VenueTypeEnum;
}

export interface ScraperConfig {
  id: number;
  baseUrl: string;
  source: ScraperSource;

  tokenFetchDelay?: number; // Delay in milliseconds between token fetches

  events: {
    imagePolicy: ImageStoragePolicy;
    defaultStatus: EventStatusEnum;
    checkDuplicates?: boolean;
    fetchDelay?: number; // Delay in milliseconds between fetches to avoid rate limiting
    defaultDurationHour: number;
    daysAhead?: number; // How many days to list, starting today
    includeTypes?: string[]; // Raw event types to keep; all of them when unset
    //updateExistingVenues?: boolean;
  };
  venues: {
    defaultHostId?: string;
    defaultCapacity: number;
    imagePolicy: ImageStoragePolicy;
    hasAgeRestriction?: boolean;
    defaultAgeRestriction?: {
      male: number;
      female: number;
    };
    checkDuplicates?: boolean;
    scrapeContacts?: boolean;
    listAll?: boolean; // Import every venue the source lists, not only those hosting kept events
    venueTypeMapping: VenueTypeMapping[];
    fetchDelay?: number; // Delay in milliseconds between fetches to avoid rate limiting
    //updateExistingVenues?: boolean;
  };
}

export const SCRAPER_CONFIGS: Record<ScraperSource, ScraperConfig> = {
  [ScraperSource.GOOUT]: {
    id: 1,
    baseUrl: 'https://appserver.goout.rs/api/v1',
    source: ScraperSource.GOOUT,
    tokenFetchDelay: 20_000,

    events: {
      defaultDurationHour: 4,
      imagePolicy: ImageStoragePolicy.STORE_IN_R2,
      defaultStatus: EventStatusEnum.ACTIVE,
      fetchDelay: 10_000,
    },

    venues: {
      imagePolicy: ImageStoragePolicy.STORE_IN_R2,
      venueTypeMapping: [
        {
          queryValue: 7058,
          venueType: VenueTypeEnum.RESTAURANT,
        },
        {
          queryValue: 7059,
          venueType: VenueTypeEnum.BAR,
        },
        {
          queryValue: 7060,
          venueType: VenueTypeEnum.CLUB,
        },
        {
          queryValue: 7061,
          venueType: VenueTypeEnum.CLUB,
        },
        {
          queryValue: 7062,
          venueType: VenueTypeEnum.TAVERN,
        },
      ],
      defaultAgeRestriction: {
        male: 18,
        female: 18,
      },
      defaultCapacity: 100,
    },
  },

  [ScraperSource.GUEST_LIST]: {
    id: 2,
    baseUrl: 'https://guestlist-serbia.com/',
    source: ScraperSource.GUEST_LIST,

    events: {
      imagePolicy: ImageStoragePolicy.KEEP_EMPTY,
      defaultStatus: EventStatusEnum.ACTIVE,
      defaultDurationHour: 4,
      checkDuplicates: true,
      fetchDelay: 2_000,
    },

    venues: {
      defaultCapacity: 100,
      imagePolicy: ImageStoragePolicy.KEEP_EMPTY,
      hasAgeRestriction: true,
      defaultAgeRestriction: {
        male: 18,
        female: 18,
      },
      checkDuplicates: true,
      scrapeContacts: false,
      fetchDelay: 2_000,
      venueTypeMapping: [
        {
          queryValue: 'Nightclub',
          venueType: VenueTypeEnum.CLUB,
        },
        {
          queryValue: 'Tavern',
          venueType: VenueTypeEnum.TAVERN,
        },
        {
          queryValue: 'Restaurant',
          venueType: VenueTypeEnum.RESTAURANT,
        },
      ],
    },
  },

  [ScraperSource.INSTAGRAM]: {
    id: 3,
    baseUrl: 'https://apify.com/apify/instagram-scraper',
    source: ScraperSource.INSTAGRAM,

    events: {
      defaultDurationHour: 4,
      imagePolicy: ImageStoragePolicy.STORE_IN_R2,
      defaultStatus: EventStatusEnum.ACTIVE,
    },
    venues: {
      defaultCapacity: 100,
      imagePolicy: ImageStoragePolicy.STORE_IN_R2,
      venueTypeMapping: [
        { queryValue: 'Nightclub', venueType: VenueTypeEnum.CLUB },
      ],
      defaultAgeRestriction: {
        male: 18,
        female: 18,
      },
    },
  },

  [ScraperSource.EVENTZEKA]: {
    id: 4,
    baseUrl: 'https://eventzeka.com',
    source: ScraperSource.EVENTZEKA,

    events: {
      defaultDurationHour: 4,
      imagePolicy: ImageStoragePolicy.STORE_IN_R2,
      defaultStatus: EventStatusEnum.ACTIVE,
      checkDuplicates: true,
      fetchDelay: 1_000,
      // About three months, so every day the site lists is read: on 2
      // December 2026 its events reached 12 February, 72 days ahead.
      daysAhead: 92,
      includeTypes: ['nightlife', 'live music'],
    },

    venues: {
      defaultCapacity: 100,
      imagePolicy: ImageStoragePolicy.KEEP_EMPTY,
      defaultAgeRestriction: {
        male: 18,
        female: 18,
      },
      checkDuplicates: true,
      listAll: true,
      // The venue's category, or the event's when the venue's is the generic
      // "venue".
      venueTypeMapping: [
        { queryValue: 'club', venueType: VenueTypeEnum.CLUB },
        { queryValue: 'bar', venueType: VenueTypeEnum.BAR },
        { queryValue: 'restaurant/cafe', venueType: VenueTypeEnum.RESTAURANT },
        { queryValue: 'culture', venueType: VenueTypeEnum.EVENT_VENUE },
        { queryValue: 'live', venueType: VenueTypeEnum.EVENT_VENUE },
        { queryValue: 'venue', venueType: VenueTypeEnum.EVENT_VENUE },
      ],
    },
  },
};
