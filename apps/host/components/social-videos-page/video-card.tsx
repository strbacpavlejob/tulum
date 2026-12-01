"use client";

import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SocialVideo } from "@/lib/api-client";
import { PublicationSection } from "./publication-section";
import type { RunVideoAction } from "./use-social-videos";
import { formatVideoDay } from "./video-dates";
import { VideoDetails } from "./video-details";
import { VideoPlayer } from "./video-player";
import { RENDER_BADGES } from "./video-statuses";

interface VideoCardProps {
  video: SocialVideo;
  run: RunVideoAction;
}

/**
 * A day's reel or a TikTok video made here: how its render went, what it
 * shows and plays, and where it went.
 */
export function VideoCard({ video, run }: VideoCardProps) {
  const { t, i18n } = useTranslation();
  const summary = [
    video.title,
    video.durationSeconds
      ? t("dashboard.socialVideosPage.video.duration", {
          seconds: Math.round(video.durationSeconds),
        })
      : null,
    video.attempts > 1
      ? t("dashboard.socialVideosPage.video.attempts", {
          count: video.attempts,
        })
      : null,
  ].filter(Boolean);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={video.kind === "tiktok" ? "default" : "secondary"}>
            {t(`dashboard.socialVideosPage.kinds.${video.kind}`)}
          </Badge>
          <Badge variant="outline">
            {t(`dashboard.socialVideosPage.themes.${video.theme}`)}
          </Badge>
          <Badge variant={RENDER_BADGES[video.renderStatus]}>
            {t(
              `dashboard.socialVideosPage.renderStatuses.${video.renderStatus}`,
            )}
          </Badge>
        </div>
        <CardTitle>{formatVideoDay(video.date, i18n.language)}</CardTitle>
        {summary.length > 0 ? (
          <CardDescription>{summary.join(" · ")}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {video.renderError ? (
          <p className="text-destructive break-words">{video.renderError}</p>
        ) : null}
        {video.videoUrl || video.events.length > 0 || video.music ? (
          <div className="flex flex-col gap-4 sm:flex-row">
            {video.videoUrl ? (
              <VideoPlayer
                videoUrl={video.videoUrl}
                coverUrl={video.coverUrl}
              />
            ) : null}
            <VideoDetails events={video.events} music={video.music} />
          </div>
        ) : null}
        {!video.videoUrl && video.cleanupStatus === "cleaned_up" ? (
          <p className="text-muted-foreground">
            {t("dashboard.socialVideosPage.video.filesDeleted")}
          </p>
        ) : null}
        {video.publications.map((publication) => (
          <PublicationSection
            key={publication.id}
            video={video}
            publication={publication}
            run={run}
          />
        ))}
      </CardContent>
    </Card>
  );
}
