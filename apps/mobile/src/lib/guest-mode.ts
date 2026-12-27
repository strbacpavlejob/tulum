import { webStorage } from "@/lib/web-storage";

/**
 * Whether a signed-out guest chose "Try Tulum without an account" on the
 * welcome screen. They then look around the app as it is when signed in:
 * the map, its search and filters, and every tab in the tab bar; anything
 * that needs an account asks them to sign in instead
 * (components/sign-in-prompt). On the web the choice is kept in local
 * storage, so a reload stays on the map. Signing in drops it
 * (hooks/use-store-setup), so signing out later opens the welcome screen.
 */
const STORAGE_KEY = "tulum.guestMode";

// Native keeps it while the app runs, as with a pending join.
let memoryGuestMode = false;

export function readGuestMode(): boolean {
  try {
    const stored = webStorage()?.getItem(STORAGE_KEY);
    if (stored != null) return stored === "1";
  } catch {
    // Memory's copy.
  }
  return memoryGuestMode;
}

export function saveGuestMode(on: boolean) {
  memoryGuestMode = on;
  try {
    if (on) webStorage()?.setItem(STORAGE_KEY, "1");
    else webStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Kept in memory only.
  }
}
