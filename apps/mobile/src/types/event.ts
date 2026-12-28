export interface VenueContact {
  id: string;
  phoneNumber: string;
  isViber: boolean;
  isPhone: boolean;
  isSms: boolean;
  isWhatsapp: boolean;
  isInstagram: boolean;
  instagramHandle: string | null;
}

export interface EventGuests {
  name: string;
  age: number | null;
  uri: string | null;
  gender: "male" | "female" | "other" | null;
}

export interface EventLocation {
  latitude: number;
  longitude: number;
  address?: string;
}

/** Lightweight event data used in lists, maps, and cards */
export interface EventSummary {
  id: string;
  venueId?: string;
  image: string;
  title: string;
  venueName: string;
  address: string;
  isFavorite: boolean;
  date: string;
  guestCount: number;
  tags: string[];
  location: EventLocation;
}

export interface EventPin {
  id: string;
  venueId: string;
  image: string;
  title: string;
  venueName: string;
  address: string;
  location: EventLocation;
  instances: number;
}

/** Full event details fetched from the detail endpoint */
export interface Event extends EventSummary {
  /** When it ends; absent from APIs from before the QR event page. */
  endDate?: string | null;
  venue_picture: string | null;
  description: string;
  isSeen: boolean;
  isAttending: boolean;
  price: number;
  venueContact: VenueContact | null;
  requiresReservation: boolean;
}

/** A venue with an event on now (GET /events/on-now), for the arrival check. */
export interface VenueOnNow {
  id: string;
  name: string;
  picture: string | null;
  latitude: number;
  longitude: number;
  event: {
    id: string;
    title: string;
    picture: string | null;
    start: string;
    end: string | null;
  };
}
