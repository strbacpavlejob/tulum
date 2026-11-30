"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  actOnSocialVideo,
  AdminOnlyError,
  getSocialVideoPlan,
  getSocialVideos,
  SocialVideosError,
  type SocialVideo,
  type SocialVideoAction,
  type SocialVideoPlan,
  type SocialVideoPlatform,
} from "@/lib/api-client";

type VideosPageState =
  | "loading"
  | "ready"
  | "adminOnly"
  | "notDeployed"
  | "error";

export type RunVideoAction = (
  video: SocialVideo,
  action: SocialVideoAction,
  options?: { platform?: SocialVideoPlatform; permalink?: string },
) => Promise<void>;

/**
 * The Videos page's data: the plan, the last month's videos, and the
 * admin's steps on them. The list can't load while the history's migration
 * isn't applied; the plan says so, and the page shows it as not set up
 * rather than as an error.
 */
export function useSocialVideos() {
  const { t } = useTranslation();
  const [state, setState] = useState<VideosPageState>("loading");
  const [plan, setPlan] = useState<SocialVideoPlan | null>(null);
  // null: the list didn't load although the history is there.
  const [videos, setVideos] = useState<SocialVideo[] | null>([]);
  // Bumped to load everything again.
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getSocialVideoPlan(), getSocialVideos()]).then(
      ([planResult, videosResult]) => {
        if (!active) return;
        setRefreshing(false);
        const errors: unknown[] = [planResult, videosResult].flatMap(
          (result) => (result.status === "rejected" ? [result.reason] : []),
        );
        if (errors.some((error) => error instanceof AdminOnlyError)) {
          setState("adminOnly");
          return;
        }
        if (planResult.status === "rejected") {
          // An API without the videos module answers 404 to all of it.
          const notFound =
            planResult.reason instanceof SocialVideosError &&
            planResult.reason.status === 404;
          if (notFound || videosResult.status === "rejected") {
            setState(notFound ? "notDeployed" : "error");
            return;
          }
        }
        const loaded =
          planResult.status === "fulfilled" ? planResult.value : null;
        setPlan(loaded);
        if (videosResult.status === "fulfilled") {
          setVideos(videosResult.value);
        } else {
          setVideos(loaded?.configured.history === false ? [] : null);
        }
        setState("ready");
      },
    );
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const reload = () => {
    setRefreshing(true);
    setReloadKey((key) => key + 1);
  };

  const run: RunVideoAction = async (video, action, options = {}) => {
    try {
      const updated = await actOnSocialVideo(video.id, action, options);
      setVideos(
        (list) =>
          list?.map((item) => (item.id === updated.id ? updated : item)) ??
          list,
      );
      toast.success(t(`dashboard.socialVideosPage.actions.done.${action}`));
    } catch (error) {
      toast.error(
        t("dashboard.socialVideosPage.actions.failed", {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  return { state, plan, videos, refreshing, reload, run };
}
