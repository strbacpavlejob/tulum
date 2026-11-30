"use client";

import { IconDownload } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

interface VideoPlayerProps {
  videoUrl: string;
  coverUrl: string | null;
}

/**
 * A vertical video behind its cover; nothing downloads until it plays. The
 * link opens the file, to save it on the phone for the TikTok post.
 */
export function VideoPlayer({ videoUrl, coverUrl }: VideoPlayerProps) {
  const { t } = useTranslation();
  return (
    <div className="flex w-full max-w-60 shrink-0 flex-col gap-2 self-center sm:self-start">
      <video
        controls
        playsInline
        preload="none"
        poster={coverUrl ?? undefined}
        src={videoUrl}
        className="aspect-9/16 w-full rounded-lg bg-black object-contain"
      />
      <Button variant="outline" size="sm" asChild>
        <a href={videoUrl} target="_blank" rel="noreferrer" download>
          <IconDownload />
          {t("dashboard.socialVideosPage.video.download")}
        </a>
      </Button>
    </div>
  );
}
