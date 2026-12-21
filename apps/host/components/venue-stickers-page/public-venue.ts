import { cache } from "react";
import { TULUM_API_URL } from "@/lib/nestjs-client";
import type { VenueType } from "@/lib/types/database";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What anyone may see of a venue (the API's GET /venues/:id/public). */
interface PublicVenue {
  id: string;
  name: string;
  venue_type: VenueType | null;
}

/**
 * A venue's name and type for its public sticker page; null when no venue
 * has the id. Kept for an hour, so a renamed venue shows within one.
 * Cached per request, as the page and its metadata both ask.
 */
export const getPublicVenue = cache(
  async (venueId: string): Promise<PublicVenue | null> => {
    if (!UUID.test(venueId)) return null;
    const response = await fetch(
      new URL(`/venues/${venueId}/public`, TULUM_API_URL),
      { next: { revalidate: 3600 } },
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(
        `GET /venues/${venueId}/public answered ${response.status}`,
      );
    }
    return (await response.json()) as PublicVenue;
  },
);
