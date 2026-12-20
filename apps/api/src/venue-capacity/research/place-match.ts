/*
 * Which Google Maps place is the venue. The rules of the venue pictures
 * job (venue-picture-rules.ts: the venue's name within 300 m), with two
 * additions for research, whose lookups search for one venue each: names
 * in Cyrillic are compared in Latin letters, and the venue's own search
 * result counts at its position whatever Google calls it ("Tram Pub" for
 * Tramvaj Pub, "Sava Congress Center" for Sava Centar).
 */
import { calculateDistanceMeters } from '../../duplicate-checker/venue-similarity';
import {
  placesMatchingVenue,
  VenueLocation,
} from '../../venue-pictures/venue-picture-rules';
import { PlaceRecord, toLatin } from './research-sources';

/** A venue's own search result this close is the venue. */
export const SEARCH_RESULT_MAX_METERS = 60;

export interface PlaceMatch {
  place: PlaceRecord | null;
  distanceMeters: number | null;
  /** Why a person should look: the result for its name is far away. */
  reviewReason: string | null;
}

export function matchPlace(
  venue: VenueLocation,
  places: PlaceRecord[],
): PlaceMatch {
  const latin = places.map((place) => ({
    ...place,
    title: toLatin(place.title),
  }));
  const [byName] = placesMatchingVenue(venue, latin);
  if (byName) {
    return {
      place: places[latin.indexOf(byName.place)],
      distanceMeters: byName.distance,
      reviewReason: null,
    };
  }

  // The venue's own search result, nearest first.
  const own = places
    .filter((place) => place.searchString === venue.name)
    .map((place) => ({
      place,
      distance: calculateDistanceMeters(
        venue.latitude,
        venue.longitude,
        place.latitude,
        place.longitude,
      ),
    }))
    .filter(
      (candidate): candidate is { place: PlaceRecord; distance: number } =>
        candidate.distance !== null,
    )
    .sort((a, b) => a.distance - b.distance);
  const [nearest] = own;
  if (!nearest)
    return { place: null, distanceMeters: null, reviewReason: null };
  if (nearest.distance <= SEARCH_RESULT_MAX_METERS) {
    return {
      place: nearest.place,
      distanceMeters: nearest.distance,
      reviewReason: null,
    };
  }
  // Too far to be sure it's the venue: report it, use nothing from it.
  return {
    place: null,
    distanceMeters: null,
    reviewReason: `Google Maps' result for "${venue.name}" (${nearest.place.title}) is ${(nearest.distance / 1000).toFixed(1)} km from the stored position: check the position${nearest.place.url ? ` (${nearest.place.url})` : ''}`,
  };
}
