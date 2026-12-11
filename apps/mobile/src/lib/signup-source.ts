import { webStorage } from "@/lib/web-storage";

/**
 * The sticker or link that brought a guest to the web app before they signed
 * up: a sticker's QR code opens mobile.tulum-app.com/?src=s-etf. It is
 * read from the address while the app loads, before a redirect drops it, kept
 * in local storage through sign-in, and sent with onboarding, where the API
 * keeps it as the guest's first source. The first one kept wins, as on the
 * API. Native apps don't keep one: their links don't come from stickers yet.
 */
interface SignupSource {
  src: string;
  savedAt: number;
}

const STORAGE_KEY = "tulum.signupSource";
/** A source kept this long no longer counts: the guest came back another way. */
const SIGNUP_SOURCE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** The tags the API keeps, e.g. p07, short or s-etf. */
const SOURCE_TAG = /^[A-Za-z0-9_-]{1,32}$/;

/** Keeps ?src= from the address the web app opened with, unless one is kept. */
export function captureSignupSource() {
  const storage = webStorage();
  if (!storage || getSignupSource()) return;
  try {
    const src = new URLSearchParams(window.location.search).get("src");
    if (!src || !SOURCE_TAG.test(src)) return;
    const kept: SignupSource = { src, savedAt: Date.now() };
    storage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Storage refused: the guest is simply not counted.
  }
}

export function getSignupSource(): string | null {
  let stored: string | null | undefined;
  try {
    stored = webStorage()?.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!stored) return null;
  try {
    const { src, savedAt } = JSON.parse(stored) as SignupSource;
    if (
      typeof src === "string" &&
      SOURCE_TAG.test(src) &&
      Date.now() - savedAt < SIGNUP_SOURCE_MAX_AGE_MS
    ) {
      return src;
    }
  } catch {
    // Unreadable: dropped below.
  }
  clearSignupSource();
  return null;
}

/** Drops the kept source once onboarding has sent it. */
export function clearSignupSource() {
  try {
    webStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
