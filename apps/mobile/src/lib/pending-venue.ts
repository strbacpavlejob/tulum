import { webStorage } from "@/lib/web-storage";

/**
 * The venue whose events a guest's sticker scan asked the map to show
 * (app/v/[id]), when none of them was on. Like a pending join
 * (lib/pending-join), it is kept through sign-in and onboarding; on the web
 * the sign-in redirects leave the page, so it is kept in local storage. The
 * home map takes it once.
 */
interface PendingVenue {
  id: string;
  /** From the venue's events; null when none is listed. */
  name: string | null;
  savedAt: number;
}

const STORAGE_KEY = "tulum.pendingVenue";
/** A venue left this long is dropped: the guest went another way. */
const PENDING_VENUE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
/** How far ahead the map shows the venue's events. */
export const VENUE_FOCUS_DAYS = 30;

// Native keeps it while the app runs: its links don't leave the app.
let memoryVenue: PendingVenue | null = null;

export function savePendingVenue(id: string, name: string | null) {
  memoryVenue = { id, name, savedAt: Date.now() };
  try {
    webStorage()?.setItem(STORAGE_KEY, JSON.stringify(memoryVenue));
  } catch {
    // Kept in memory only.
  }
}

/** Whether a venue is waiting for the map, without taking it. */
export function hasPendingVenue(): boolean {
  try {
    const stored = webStorage()?.getItem(STORAGE_KEY);
    const venue = stored ? (JSON.parse(stored) as PendingVenue) : memoryVenue;
    return Boolean(
      venue && Date.now() - venue.savedAt < PENDING_VENUE_MAX_AGE_MS,
    );
  } catch {
    return memoryVenue !== null;
  }
}

/** The saved venue, once: reading it drops it. */
export function takePendingVenue(): { id: string; name: string | null } | null {
  let venue = memoryVenue;
  memoryVenue = null;
  try {
    const stored = webStorage()?.getItem(STORAGE_KEY);
    if (stored) venue = JSON.parse(stored) as PendingVenue;
    webStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Unreadable: memory's copy, if any.
  }
  if (
    !venue ||
    typeof venue.id !== "string" ||
    !(Date.now() - venue.savedAt < PENDING_VENUE_MAX_AGE_MS)
  ) {
    return null;
  }
  return {
    id: venue.id,
    name: typeof venue.name === "string" ? venue.name : null,
  };
}
