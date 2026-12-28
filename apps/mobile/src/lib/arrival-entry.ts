import { getPendingEventId } from "@/lib/pending-event";
import { getPendingJoin } from "@/lib/pending-join";
import { hasPendingVenue } from "@/lib/pending-venue";
import { webStorage } from "@/lib/web-storage";

/**
 * Whether the web app opened on its plain address, mobile.tulum-app.com/,
 * where the arrival check (components/arrival) asks a guest at an event
 * whether they are there. Read while the app loads, before a redirect
 * changes the address. A link to an event or a venue, a QR code (?src=) and
 * the way back from sign-in open elsewhere or carry their own plan, and
 * they go first: the check doesn't run for them.
 */
let openedOnHome = false;
// Once per page load: later visits to "/" (after sign-in, "See what's on")
// go straight on.
let checked = false;

/** "Continue without location", or a refused browser prompt. */
const DECLINED_KEY = "tulum.arrivalDeclinedAt";
/** How long a refusal keeps the check from asking for the location. */
const ASK_AGAIN_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function captureArrivalEntry() {
  if (!webStorage()) return;
  try {
    const { pathname, search } = window.location;
    openedOnHome =
      (pathname === "/" || pathname === "") &&
      !new URLSearchParams(search).has("src");
  } catch {
    openedOnHome = false;
  }
}

/** Whether the arrival check should run now, on "/". */
export function arrivalCheckWanted(): boolean {
  if (!openedOnHome || checked) return false;
  // A join, an event or a venue saved from a link is on its way.
  return !getPendingJoin() && !getPendingEventId() && !hasPendingVenue();
}

export function markArrivalChecked() {
  checked = true;
}

export function rememberLocationDeclined() {
  try {
    webStorage()?.setItem(DECLINED_KEY, String(Date.now()));
  } catch {
    // Not kept: the next page load may ask again.
  }
}

/** Whether the guest turned the location down lately. */
export function locationDeclinedLately(now: number): boolean {
  try {
    const declinedAt = Number(webStorage()?.getItem(DECLINED_KEY));
    return declinedAt > 0 && now - declinedAt < ASK_AGAIN_AFTER_MS;
  } catch {
    return false;
  }
}
