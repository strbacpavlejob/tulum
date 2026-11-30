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
import {
  renderSocialVideoPreview,
  type SocialVideoPreview,
  type SocialVideoTheme,
} from "@/lib/api-client";
import { CaptionBox } from "./caption-box";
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
 * published). It takes minutes, and a preview of the same day and theme
 * replaces the last one's file, hence the cache-busting query.
 */
export function PreviewPanel({ todayTheme, canRender }: PreviewPanelProps) {
  const { t } = useTranslation();
  const [theme, setTheme] = useState<SocialVideoTheme>(todayTheme ?? "week");
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<SocialVideoPreview | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const render = async () => {
    setRendering(true);
    setResult(null);
    setFailure(null);
    try {
      const preview = await renderSocialVideoPreview(theme);
      if (preview.outcome === "rendered") {
        const version = `?v=${Date.now()}`;
        preview.video.videoUrl += version;
        preview.video.coverUrl += version;
      }
      setResult(preview);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setRendering(false);
    }
  };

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
            disabled={rendering}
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
            disabled={rendering || !canRender}
            onClick={() => void render()}
          >
            {rendering ? <Spinner /> : <IconPlayerPlay />}
            {t("dashboard.socialVideosPage.preview.render")}
          </Button>
        </div>

        {canRender ? null : (
          <p className="text-muted-foreground">
            {t("dashboard.socialVideosPage.preview.needsR2")}
          </p>
        )}
        {rendering ? (
          <p className="text-muted-foreground">
            {t("dashboard.socialVideosPage.preview.rendering")}
          </p>
        ) : null}
        {failure ? (
          <p className="text-destructive">
            {t("dashboard.socialVideosPage.preview.noAnswer", {
              error: failure,
            })}
          </p>
        ) : null}
        {result?.outcome === "in-progress" ? (
          <p>{t("dashboard.socialVideosPage.preview.inProgress")}</p>
        ) : null}
        {result?.outcome === "failed" ? (
          <p className="text-destructive">
            {t("dashboard.socialVideosPage.preview.failed", {
              error: result.error ?? "",
            })}
          </p>
        ) : null}
        {result?.outcome === "too-few-events" ? (
          <p>
            {t("dashboard.socialVideosPage.preview.tooFewEvents", {
              picked: result.picked,
              eligible: result.eligible,
            })}
          </p>
        ) : null}
        {result?.outcome === "rendered" ? (
          <div className="flex flex-col gap-4 sm:flex-row">
            <VideoPlayer
              videoUrl={result.video.videoUrl}
              coverUrl={result.video.coverUrl}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="font-medium">
                {result.video.script.title}
                <span className="text-muted-foreground font-normal">
                  {" · "}
                  {t("dashboard.socialVideosPage.video.duration", {
                    seconds: Math.round(result.video.durationSeconds),
                  })}
                </span>
              </p>
              <VideoDetails
                events={result.video.events}
                music={result.video.music}
              />
              <CaptionBox
                label={t("dashboard.socialVideosPage.platforms.instagram")}
                caption={result.video.captions.instagram}
              />
              <CaptionBox
                label={t("dashboard.socialVideosPage.platforms.tiktok")}
                caption={result.video.captions.tiktok}
              />
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
