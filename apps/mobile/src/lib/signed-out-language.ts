import { webStorage } from "@/lib/web-storage";
import type { Settings } from "@/types/settings";

/**
 * The language a signed-out guest picked with the language flag
 * (components/language-selector). On the web it is kept in local storage,
 * so a reload keeps it: while looking around without an account
 * (lib/guest-mode), and on the way back from Google's sign-in to
 * onboarding, which saves it. A signed-in guest's language comes from their
 * settings, so signing in drops it (hooks/use-store-setup).
 */
const STORAGE_KEY = "tulum.language";
const LANGUAGES: readonly string[] = ["EN", "RS", "RU"];

export function readSignedOutLanguage(): Settings["language"] | null {
  try {
    const stored = webStorage()?.getItem(STORAGE_KEY);
    return stored && LANGUAGES.includes(stored)
      ? (stored as Settings["language"])
      : null;
  } catch {
    return null;
  }
}

export function saveSignedOutLanguage(language: Settings["language"]) {
  try {
    webStorage()?.setItem(STORAGE_KEY, language);
  } catch {
    // Not kept: a reload starts in Serbian again.
  }
}

export function clearSignedOutLanguage() {
  try {
    webStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
