import { webStorage } from "@/lib/web-storage";

/**
 * The event a signed-out guest tapped on the map before they chose to sign
 * in from the sign-in prompt (components/sign-in-prompt). Like a pending
 * join (lib/pending-join), it is kept through sign-in and onboarding, and
 * the app opens the event's details once they are in; event details drops
 * it. On the web the sign-in redirects leave the page, so it is kept in
 * local storage.
 */
interface PendingEvent {
  eventId: string;
  savedAt: number;
}

const STORAGE_KEY = "tulum.pendingEvent";
/**
 * Shorter than a join's: someone who signs in much later came back for
 * something else.
 */
const PENDING_EVENT_MAX_AGE_MS = 60 * 60 * 1000;

// Native keeps it while the app runs: its sign-in doesn't leave the app.
let memoryEvent: PendingEvent | null = null;

export function savePendingEvent(eventId: string) {
  memoryEvent = { eventId, savedAt: Date.now() };
  try {
    webStorage()?.setItem(STORAGE_KEY, JSON.stringify(memoryEvent));
  } catch {
    // Kept in memory only.
  }
}

function readStoredEvent(): PendingEvent | null {
  try {
    const stored = webStorage()?.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as PendingEvent) : null;
  } catch {
    return null;
  }
}

/** The saved event's id, while it is fresh. Reading it keeps it. */
export function getPendingEventId(): string | null {
  // Storage first: it outlives the page, and memory is only its copy.
  const pending = readStoredEvent() ?? memoryEvent;
  if (!pending || typeof pending.eventId !== "string") return null;
  if (!(Date.now() - pending.savedAt < PENDING_EVENT_MAX_AGE_MS)) {
    clearPendingEvent();
    return null;
  }
  return pending.eventId;
}

/** Drops the saved event; with an event id, only when it is that event. */
export function clearPendingEvent(eventId?: string) {
  if (eventId !== undefined) {
    const pending = memoryEvent ?? readStoredEvent();
    if (pending && pending.eventId !== eventId) return;
  }
  memoryEvent = null;
  try {
    webStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
