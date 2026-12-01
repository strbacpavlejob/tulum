"use client";

import { IconRefresh } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import "../../../i18n";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { RenderPanel } from "@/components/social-videos-page/render-panel";
import { SetupPanel } from "@/components/social-videos-page/setup-panel";
import { useSocialVideos } from "@/components/social-videos-page/use-social-videos";
import { VideoCard } from "@/components/social-videos-page/video-card";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";

/**
 * The short videos, for Tulum admins (docs/social-videos.md): the daily
 * reels the API publishes by itself, TikTok videos made here whenever an
 * admin likes (download, post in the TikTok app, confirm), and previews of
 * the reel. The API answers 403 to anyone who isn't an admin.
 */
export default function SocialVideosPage() {
  const { t } = useTranslation();
  const { state, plan, videos, refreshing, reload, run } = useSocialVideos();
  // Why there are no videos to show: the list failed, the history's
  // migration isn't applied, or nothing was made in the last month.
  const emptyCopy =
    videos === null
      ? "listError"
      : plan?.configured.history === false
        ? "notRecorded"
        : "empty";

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" />
      <SidebarInset>
        <SiteHeader />
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold tracking-tight">
                  {t("dashboard.navigation.videos")}
                </h1>
                <p className="text-muted-foreground max-w-2xl">
                  {t("dashboard.socialVideosPage.description")}
                </p>
              </div>
              {state === "ready" ? (
                <Button
                  variant="outline"
                  disabled={refreshing}
                  onClick={reload}
                >
                  {refreshing ? <Spinner /> : <IconRefresh />}
                  {t("dashboard.socialVideosPage.refresh")}
                </Button>
              ) : null}
            </div>

            {state === "loading" ? (
              <div className="flex justify-center py-16">
                <Spinner className="size-6" />
              </div>
            ) : null}

            {state === "adminOnly" ||
            state === "notDeployed" ||
            state === "error" ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {t(`dashboard.socialVideosPage.${state}Title`)}
                  </EmptyTitle>
                  <EmptyDescription>
                    {t(`dashboard.socialVideosPage.${state}Description`)}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            {state === "ready" ? (
              <>
                <SetupPanel plan={plan} />
                <RenderPanel
                  kind="tiktok"
                  todayTheme={plan?.today.theme ?? null}
                  canRender={plan?.configured.r2 !== false}
                  onFinished={reload}
                />
                <RenderPanel
                  kind="preview"
                  todayTheme={plan?.today.theme ?? null}
                  canRender={plan?.configured.r2 !== false}
                />
                {videos === null || videos.length === 0 ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>
                        {t(`dashboard.socialVideosPage.${emptyCopy}Title`)}
                      </EmptyTitle>
                      <EmptyDescription>
                        {t(
                          `dashboard.socialVideosPage.${emptyCopy}Description`,
                        )}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  videos.map((video) => (
                    <VideoCard key={video.id} video={video} run={run} />
                  ))
                )}
              </>
            ) : null}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
