"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  getSocialVideoRender,
  startSocialVideoRender,
  type SocialVideoRender,
  type SocialVideoRenderKind,
  type SocialVideoTheme,
} from "@/lib/api-client";

/** How often a render that is going on is read again. */
const POLL_MS = 5_000;

export type RenderNotice =
  | { kind: "inProgress" }
  | { kind: "failed" | "noAnswer"; error: string };

/**
 * The latest preview or TikTok video, which the API renders in the
 * background (a render takes minutes, longer than a request may last), and
 * starting a new one. While one renders it is read again every few
 * seconds, so the page can be left and opened again meanwhile. onFinished
 * runs when a render the page watched ends, e.g. to list a new TikTok video.
 */
export function useVideoRender(
  kind: SocialVideoRenderKind,
  onFinished?: () => void,
) {
  const [render, setRender] = useState<SocialVideoRender | null>(null);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<RenderNotice | null>(null);
  const rendering = render?.status === "rendering";
  const wasRendering = useRef(false);
  const finished = useEffectEvent(() => onFinished?.());

  useEffect(() => {
    let active = true;
    const load = () =>
      getSocialVideoRender(kind).then(
        (latest) => {
          if (active) setRender(latest);
        },
        () => {},
      );
    void load();
    const timer = rendering ? setInterval(() => void load(), POLL_MS) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [kind, rendering]);

  useEffect(() => {
    if (wasRendering.current && !rendering) finished();
    wasRendering.current = rendering;
  }, [rendering]);

  const start = async (theme: SocialVideoTheme) => {
    setStarting(true);
    setNotice(null);
    try {
      const answer = await startSocialVideoRender(kind, theme);
      if (answer.outcome === "started") {
        setRender(answer.render);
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

  return { render, rendering, starting, notice, start };
}
