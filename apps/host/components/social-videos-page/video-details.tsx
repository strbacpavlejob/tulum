"use client";

import { useTranslation } from "react-i18next";
import type { SocialVideoEvent, SocialVideoMusic } from "@/lib/api-client";
import { EventList } from "./event-list";
import { InstagramTrack } from "./instagram-track";

interface VideoDetailsProps {
  events: SocialVideoEvent[];
  music: SocialVideoMusic | null;
}

/** What a video shows and plays: its events, its track or why it is silent. */
export function VideoDetails({ events, music }: VideoDetailsProps) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
      {events.length > 0 ? (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs font-medium">
            {t("dashboard.socialVideosPage.video.events")}
          </span>
          <EventList events={events} />
        </div>
      ) : null}
      {music ? (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs font-medium">
            {t("dashboard.socialVideosPage.video.music")}
          </span>
          {music.source === "none" ? (
            <p>
              {t("dashboard.socialVideosPage.video.silent", {
                reason: music.reason,
              })}
            </p>
          ) : music.source === "instagram" && music.instagram ? (
            <InstagramTrack
              title={music.title}
              artist={music.artist}
              track={music.instagram}
            />
          ) : (
            <p>
              {music.title} — {music.artist}
              <span className="text-muted-foreground">
                {" "}
                ({music.license}
                {music.source === "default"
                  ? `, ${t("dashboard.socialVideosPage.video.defaultTrack")}`
                  : ""}
                )
              </span>
            </p>
          )}
          {music.tiktokHint ? (
            <p className="text-muted-foreground text-xs">
              {t("dashboard.socialVideosPage.video.tiktokSound", {
                hint: music.tiktokHint,
              })}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
