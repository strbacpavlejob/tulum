"use client";

import { useState } from "react";
import { IconBrandTiktok, IconPlayerPlay } from "@tabler/icons-react";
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
import type { SocialVideoRenderKind, SocialVideoTheme } from "@/lib/api-client";
import { CaptionBox } from "./caption-box";
import { useVideoRender } from "./use-video-render";
import { formatVideoTime } from "./video-dates";
import { VideoDetails } from "./video-details";
import { VideoPlayer } from "./video-player";
import { THEMES } from "./video-statuses";

interface RenderPanelProps {
  /** tiktok: a TikTok video to post by hand, listed with the videos once
   * done; preview: a look at the reel, nothing recorded or published. */
  kind: SocialVideoRenderKind;
  todayTheme: SocialVideoTheme | null;
  /** False without R2, where a render can only fail. */
  canRender: boolean;
  /** When a render the page watched ends. */
  onFinished?: () => void;
}

/**
 * Renders a video now, from any theme. The API renders it in the
 * background and keeps the latest of each kind, so it shows here whenever
 * the page is opened. A preview of the same day and theme replaces the
 * last one's file, hence the version query.
 */
export function RenderPanel({
  kind,
  todayTheme,
  canRender,
  onFinished,
}: RenderPanelProps) {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<SocialVideoTheme>(todayTheme ?? "week");
  const { render, rendering, starting, notice, start } = useVideoRender(
    kind,
    onFinished,
  );
  const busy = starting || rendering;
  const version = render?.finishedAt
    ? `?v=${Date.parse(render.finishedAt)}`
    : "";
  const percent = Math.round((render?.progress ?? 0) * 100);
  const platform = kind === "tiktok" ? "tiktok" : "instagram";
  const copy = (key: string) => `dashboard.socialVideosPage.${kind}.${key}`;
  const shared = (key: string) => `dashboard.socialVideosPage.render.${key}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(copy("title"))}</CardTitle>
        <CardDescription>{t(copy("description"))}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={theme}
            onValueChange={(value) => setTheme(value as SocialVideoTheme)}
            disabled={busy}
          >
            <SelectTrigger className="w-60" aria-label={t(shared("theme"))}>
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
            variant={kind === "tiktok" ? "default" : "outline"}
            disabled={busy || !canRender}
            onClick={() => void start(theme)}
          >
            {busy ? (
              <Spinner />
            ) : kind === "tiktok" ? (
              <IconBrandTiktok />
            ) : (
              <IconPlayerPlay />
            )}
            {t(copy("render"))}
          </Button>
        </div>

        {canRender ? null : (
          <p className="text-muted-foreground">{t(shared("needsR2"))}</p>
        )}
        {notice?.kind === "inProgress" ? (
          <p>{t(shared("inProgress"))}</p>
        ) : null}
        {notice && notice.kind !== "inProgress" ? (
          <p className="text-destructive">
            {t(shared(notice.kind), { error: notice.error })}
          </p>
        ) : null}

        {render ? (
          <p className="text-muted-foreground">
            {t(copy("latest"), {
              theme: t(`dashboard.socialVideosPage.themes.${render.theme}`),
              date: formatVideoTime(
                render.finishedAt ?? render.startedAt,
                i18n.language,
              ),
            })}
          </p>
        ) : null}
        {render?.status === "rendering" ? (
          <div className="flex flex-col gap-1">
            <p className="flex items-center gap-2 font-medium">
              <Spinner />
              {t(shared(`stages.${render.stage ?? "starting"}`), { percent })}
            </p>
            <p className="text-muted-foreground">{t(shared("leave"))}</p>
          </div>
        ) : null}
        {render?.status === "failed" ? (
          <p className="text-destructive">
            {t(shared("failed"), { error: render.error ?? "" })}
          </p>
        ) : null}
        {render?.status === "too-few-events" ? (
          <p>
            {t(shared("tooFewEvents"), {
              picked: render.picked,
              eligible: render.eligible,
            })}
          </p>
        ) : null}
        {render?.status === "rendered" && render.video ? (
          <div className="flex flex-col gap-4 sm:flex-row">
            <VideoPlayer
              videoUrl={render.video.videoUrl + version}
              coverUrl={render.video.coverUrl + version}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="font-medium">
                {render.video.title}
                <span className="text-muted-foreground font-normal">
                  {" · "}
                  {t("dashboard.socialVideosPage.video.duration", {
                    seconds: Math.round(render.video.durationSeconds),
                  })}
                </span>
              </p>
              <VideoDetails
                events={render.video.events}
                music={render.video.music}
              />
              <CaptionBox
                label={t(`dashboard.socialVideosPage.platforms.${platform}`)}
                caption={render.video.captions[platform]}
              />
              {kind === "tiktok" ? (
                <p className="text-muted-foreground">{t(copy("inList"))}</p>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
