"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import type { SocialVideoInstagramTrack } from "@/lib/api-client";

/* Instagram's preview of a track stops working after about a day and a half. */
const PREVIEW_LIFETIME_MS = 30 * 60 * 60 * 1000;

interface InstagramTrackProps {
  title: string | undefined;
  artist: string | undefined;
  track: SocialVideoInstagramTrack;
}

/**
 * A reel's track from Instagram's music library. Instagram adds it when it
 * publishes the reel, so the video file itself is silent; its preview can
 * be played here for a day.
 */
export function InstagramTrack({ title, artist, track }: InstagramTrackProps) {
  const { t } = useTranslation();
  const [now] = useState(() => Date.now());
  const previewable =
    track.previewUrl !== null &&
    now - Date.parse(track.pickedAt) < PREVIEW_LIFETIME_MS;
  const copy = (key: string) =>
    `dashboard.socialVideosPage.instagramMusic.${key}`;

  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-2">
        <span>
          {title}
          {artist ? ` — ${artist}` : ""}
        </span>
        <Badge variant="secondary">
          {track.trending
            ? t(copy("trending"))
            : t(copy("found"), { query: track.query })}
        </Badge>
      </p>
      <p className="text-muted-foreground text-xs">{t(copy("added"))}</p>
      {previewable && track.previewUrl ? (
        <audio
          controls
          preload="none"
          src={track.previewUrl}
          aria-label={t(copy("listen"))}
          className="h-8 w-full max-w-xs"
        />
      ) : null}
      {track.dropped ? (
        <p className="text-destructive text-xs break-words">
          {t(copy("dropped"), { error: track.dropped })}
        </p>
      ) : null}
      {track.publishedAudio === "MUSIC" ? (
        <p className="text-muted-foreground text-xs">{t(copy("playing"))}</p>
      ) : track.publishedAudio ? (
        <p className="text-destructive text-xs">
          {t(copy("notPlaying"), { type: track.publishedAudio })}
        </p>
      ) : null}
    </div>
  );
}
