export type VenueType =
  | "bar"
  | "club"
  | "restaurant"
  | "tavern"
  | "cafe"
  | "event_venue";

export interface Filter {
  title: string;
  tags: string[];
  venueType: VenueType[];
  dateRange: {
    start: Date | null;
    end: Date | null;
  };
  guestsLimit: number | null;
  isOnlyFavorite: boolean;
  /**
   * Only this venue's events: the venue a sticker's QR code opened
   * (app/v/[id]). The map shows its name on a chip, "This venue" while
   * it's unknown.
   */
  venue: { id: string; name: string | null } | null;
  priceRange: {
    min: number | null;
    max: number | null;
  };
  capacityRange: {
    min: number | null;
    max: number | null;
  };
  // location: {
  //   latitude: number | null;
  //   longitude: number | null;
  //   radius: number | null; // in kilometers
  // };
}
