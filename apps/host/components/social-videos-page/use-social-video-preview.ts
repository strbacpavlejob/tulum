"use client";

import { useEffect, useState } from "react";
import {
  getSocialVideoPreview,
  renderSocialVideoPreview,
  type SocialVideoPreview,
  type SocialVideoTheme,
} from "@/lib/api-client";

/** How often a preview that is rendering is read again. */
const POLL_MS = 5_000;

export type PreviewNotice =
  | { kind: "inProgress" }
  | { kind: "failed" | "noAnswer"; error: string };

/**
 * The latest preview, which the API renders in the background (a render
 * takes minutes, longer than a request may last), and starting a new one.
 * While one renders it is read again every few seconds, so the page can be
 * left and opened again meanwhile.
 */
export function useSocialVideoPreview() {
  const [preview, setPreview] = useState<SocialVideoPreview | null>(null);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<PreviewNotice | null>(null);
  const rendering = preview?.status === "rendering";

  useEffect(() => {
    let active = true;
    const load = () =>
      getSocialVideoPreview().then(
        (latest) => {
          if (active) setPreview(latest);
        },
        () => {},
      );
    void load();
    const timer = rendering ? setInterval(() => void load(), POLL_MS) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [rendering]);

  const start = async (theme: SocialVideoTheme) => {
    setStarting(true);
    setNotice(null);
    try {
      const answer = await renderSocialVideoPreview(theme);
      if (answer.outcome === "started") {
        setPreview(answer.preview);
      } else if (answer.outcome === "in-progress") {
        setNotice({ kind: "inProgress" });
      } else {
        setNotice({ kind: "failed", error: answer.error });
      }
    } catch (error) {
      setNotice({
        kind: "noAnswer",
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setStarting(false);
    }
  };

  return { preview, rendering, starting, notice, start };
}
