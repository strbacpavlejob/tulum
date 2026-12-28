import { isAtVenue, PROXIMITY_RADIUS_M } from "@/components/matches/matches-model";
import { isOnAt } from "@/components/nearby-event/nearby-event-model";
import { haversineMeters } from "@/lib/geo";
import type { VenueOnNow } from "@/types/event";

/** The attribution tag of joins from the arrival check (src=arrival). */
export const ARRIVAL_SOURCE = "arrival";

/** How long the check waits for the venues on now before going on. */
export const ON_NOW_TIMEOUT_MS = 5000;

/** How long the browser may look for a position once it is allowed. */
export const POSITION_TIMEOUT_MS = 8000;

/**
 * How long the check waits for a position before going on: a little over
 * the browser's own timeout, for in-app browsers that never answer.
 */
export const POSITION_GIVE_UP_MS = POSITION_TIMEOUT_MS + 2000;

/** A position this recent is good enough to tell the venue. */
export const POSITION_MAX_AGE_MS = 60 * 1000;

/**
 * A refusal of the prompt the check opens by itself that comes back this
 * fast was the browser's, not the guest's: it shows its prompt only after a
 * tap. The check then waits for "Enable location".
 */
export const SILENT_REFUSAL_MS = 500;

/** A venue the guest's position is at, with how far it is. */
export interface VenueHere extends VenueOnNow {
  distanceM: number;
}

/**
 * The venues whose event is on at `now`: from 5 minutes before its start,
 * when Matches opens, to its end. The API listed them a little earlier.
 */
export function venuesOnAt(venues: VenueOnNow[], now: number): VenueOnNow[] {
  return venues.filter((venue) =>
    isOnAt(venue.event.start, venue.event.end, now),
  );
}

/**
 * The venues the position is at, nearest first: within the API's check-in
 * radius once the position's accuracy is allowed for, as the check-in
 * itself counts it (POST /events/sessions).
 */
export function venuesHere(
  venues: VenueOnNow[],
  position: { latitude: number; longitude: number; accuracy: number | null },
  radiusM: number | null,
): VenueHere[] {
  const radius = radiusM ?? PROXIMITY_RADIUS_M;
  return venues
    .map((venue) => ({
      ...venue,
      distanceM: haversineMeters(
        position.latitude,
        position.longitude,
        venue.latitude,
        venue.longitude,
      ),
    }))
    .filter((venue) => isAtVenue(venue.distanceM, position.accuracy, radius))
    .sort((a, b) => a.distanceM - b.distanceM);
}
