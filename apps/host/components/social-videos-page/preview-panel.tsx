"use client";

import { useState } from "react";
import { IconPlayerPlay } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type { SocialVideoTheme } from "@/lib/api-client";
import { CaptionBox } from "./caption-box";
import { useSocialVideoPreview } from "./use-social-video-preview";
import { formatVideoTime } from "./video-dates";
import { VideoDetails } from "./video-details";
import { VideoPlayer } from "./video-player";
import { THEMES } from "./video-statuses";

interface PreviewPanelProps {
  todayTheme: SocialVideoTheme | null;
  /** False without R2, where a render can only fail. */
  canRender: boolean;
}

/**
 * Renders a video now to look at (a dry run: nothing is recorded or
 * published). The API renders it in the background and keeps the latest
 * preview, so it shows here whenever the page is opened. A preview of the
 * same day and theme replaces the last one's file, hence the version query.
 */
export function PreviewPanel({ todayTheme, canRender }: PreviewPanelProps) {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<SocialVideoTheme>(todayTheme ?? "week");
  const { preview, rendering, starting, notice, start } =
    useSocialVideoPreview();
  const busy = starting || rendering;
  const version = preview?.finishedAt
    ? `?v=${Date.parse(preview.finishedAt)}`
    : "";
  const percent = Math.round((preview?.progress ?? 0) * 100);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.socialVideosPage.preview.title")}</CardTitle>
        <CardDescription>
          {t("dashboard.socialVideosPage.preview.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={theme}
            onValueChange={(value) => setTheme(value as SocialVideoTheme)}
            disabled={busy}
          >
            <SelectTrigger
              className="w-60"
              aria-label={t("dashboard.socialVideosPage.preview.theme")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {THEMES.map((item) => (
                <SelectItem key={item} value={item}>
                  {t(`dashboard.socialVideosPage.themes.${item}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            disabled={busy || !canRender}
            onClick={() => void start(theme)}
          >
            {busy ? <Spinner /> : <IconPlayerPlay />}
            {t("dashboard.socialVideosPage.preview.render")}
          </Button>
        </div>

        {canRender ? null : (
          <p className="text-muted-foreground">
            {t("dashboard.socialVideosPage.preview.needsR2")}
          </p>
        )}
        {notice?.kind === "inProgress" ? (
          <p>{t("dashboard.socialVideosPage.preview.inProgress")}</p>
        ) : null}
        {notice && notice.kind !== "inProgress" ? (
          <p className="text-destructive">
            {t(`dashboard.socialVideosPage.preview.${notice.kind}`, {
              error: notice.error,
            })}
          </p>
        ) : null}

        {preview ? (
          <p className="text-muted-foreground">
            {t("dashboard.socialVideosPage.preview.latest", {
              theme: t(`dashboard.socialVideosPage.themes.${preview.theme}`),
              date: formatVideoTime(
                preview.finishedAt ?? preview.startedAt,
                i18n.language,
              ),
            })}
          </p>
        ) : null}
        {preview?.status === "rendering" ? (
          <div className="flex flex-col gap-1">
            <p className="flex items-center gap-2 font-medium">
              <Spinner />
              {t(
                `dashboard.socialVideosPage.preview.stages.${preview.stage ?? "starting"}`,
                { percent },
              )}
            </p>
            <p className="text-muted-foreground">
              {t("dashboard.socialVideosPage.preview.leave")}
            </p>
          </div>
        ) : null}
        {preview?.status === "failed" ? (
          <p className="text-destructive">
            {t("dashboard.socialVideosPage.preview.failed", {
              error: preview.error ?? "",
            })}
          </p>
        ) : null}
        {preview?.status === "too-few-events" ? (
          <p>
            {t("dashboard.socialVideosPage.preview.tooFewEvents", {
              picked: preview.picked,
              eligible: preview.eligible,
            })}
          </p>
        ) : null}
        {preview?.status === "rendered" && preview.video ? (
          <div className="flex flex-col gap-4 sm:flex-row">
            <VideoPlayer
              videoUrl={preview.video.videoUrl + version}
              coverUrl={preview.video.coverUrl + version}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="font-medium">
                {preview.video.title}
                <span className="text-muted-foreground font-normal">
                  {" · "}
                  {t("dashboard.socialVideosPage.video.duration", {
                    seconds: Math.round(preview.video.durationSeconds),
                  })}
                </span>
              </p>
              <VideoDetails
                events={preview.video.events}
                music={preview.video.music}
              />
              <CaptionBox
                label={t("dashboard.socialVideosPage.platforms.instagram")}
                caption={preview.video.captions.instagram}
              />
              <CaptionBox
                label={t("dashboard.socialVideosPage.platforms.tiktok")}
                caption={preview.video.captions.tiktok}
              />
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
