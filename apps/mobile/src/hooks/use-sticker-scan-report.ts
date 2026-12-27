import { sendStickerScan } from "@/lib/api";
import { appPlatform } from "@/lib/app-platform";
import { takeStickerScan, visitorId } from "@/lib/sticker-scan";
import { useAuth } from "@clerk/expo";
import { useEffect } from "react";

/**
 * Sends the QR code the web app opened with, if any, once Clerk has loaded,
 * with the guest's token when they are signed in. Best effort: a failure
 * only loses the count.
 */
export function useStickerScanReport() {
  const { isLoaded, getToken } = useAuth();

  useEffect(() => {
    if (!isLoaded) return;
    const scan = takeStickerScan();
    if (!scan) return;
    void (async () => {
      const token = await getToken().catch(() => null);
      await sendStickerScan(
        {
          src: scan.src,
          path: scan.path,
          visitor_id: visitorId(),
          platform: appPlatform(),
        },
        token,
      ).catch(() => {});
    })();
  }, [isLoaded, getToken]);
}
