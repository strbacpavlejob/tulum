import { webStorage } from "@/lib/web-storage";

/**
 * A QR code that opened the web app: a sticker's mobile.tulum-app.com/?src=s-etf
 * or a poster's /e/<id>?src=p07. Read from the address while the app loads,
 * before a redirect drops it, and sent once Clerk knows whether the guest is
 * signed in (useStickerScanReport). Unlike the signup source, every scan
 * counts, signed in or not; a reload of the same tab doesn't count again.
 */
export interface StickerScan {
  src: string;
  path: string;
}

/** The tags the API keeps, e.g. p07 or s-etf. */
const SOURCE_TAG = /^[A-Za-z0-9_-]{1,32}$/;
const VISITOR_KEY = "tulum.visitorId";
/** Per tab: the tags this tab has already sent. */
const SENT_KEY = "tulum.sentScans";

let pending: StickerScan | null = null;

/** Keeps ?src= from the address the web app opened with, to send later. */
export function captureStickerScan() {
  if (!webStorage()) return;
  try {
    const src = new URLSearchParams(window.location.search).get("src");
    if (!src || !SOURCE_TAG.test(src)) return;
    const sent = window.sessionStorage.getItem(SENT_KEY)?.split(",") ?? [];
    if (sent.includes(src)) return;
    pending = { src, path: window.location.pathname.slice(0, 200) };
  } catch {
    // Storage refused: the scan is simply not counted.
  }
}

/** The scan still to send, once; null when there is none. */
export function takeStickerScan(): StickerScan | null {
  const scan = pending;
  pending = null;
  if (!scan) return null;
  try {
    const sent = window.sessionStorage.getItem(SENT_KEY);
    window.sessionStorage.setItem(
      SENT_KEY,
      sent ? `${sent},${scan.src}` : scan.src,
    );
  } catch {
    // A reload may count it again.
  }
  return scan;
}

/**
 * A random id this browser keeps, so one phone scanning twice can be told
 * from two phones. It is tied to nothing else.
 */
export function visitorId(): string | undefined {
  const storage = webStorage();
  if (!storage) return undefined;
  try {
    let id = storage.getItem(VISITOR_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = crypto.randomUUID().replace(/-/g, "");
      storage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}
