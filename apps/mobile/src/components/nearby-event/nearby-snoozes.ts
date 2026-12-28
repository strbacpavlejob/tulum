import { webStorage } from "@/lib/web-storage";
import { NEARBY_PROMPT_SNOOZE_MS } from "./nearby-event-model";

// "Not now" keeps a prompt away for NEARBY_PROMPT_SNOOZE_MS: the event's id
// for an offer to join, ASK_KEY for the offer to look. The feed's prompt and
// the arrival check (components/arrival) share them, so an event the guest
// said they aren't at is offered by neither.
const SNOOZE_STORAGE_KEY = "tulum.nearbyPromptSnoozed";
export const ASK_KEY = "ask";
// Native keeps the snoozes while the app runs.
let memorySnoozes: Record<string, number> = {};

function readSnoozes(): Record<string, number> {
  try {
    const stored = webStorage()?.getItem(SNOOZE_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, number>)
      : memorySnoozes;
  } catch {
    return memorySnoozes;
  }
}

export function isSnoozed(key: string, now: number): boolean {
  const until = readSnoozes()[key];
  return typeof until === "number" && now < until;
}

export function snooze(...keys: string[]) {
  const now = Date.now();
  // Snoozes that have run out are dropped as a new one is saved.
  const snoozes = Object.fromEntries(
    Object.entries(readSnoozes()).filter(([, until]) => until > now),
  );
  for (const key of keys) snoozes[key] = now + NEARBY_PROMPT_SNOOZE_MS;
  memorySnoozes = snoozes;
  try {
    webStorage()?.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(snoozes));
  } catch {
    // Kept in memory only.
  }
}
