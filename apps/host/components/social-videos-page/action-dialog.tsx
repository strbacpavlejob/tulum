"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useTranslation } from "react-i18next";
import type { SocialVideoPublication } from "@/lib/api-client";
import { formatVideoTime } from "./video-dates";

export type ConfirmedAction = "approve" | "abandon" | "retry";

interface ActionDialogProps {
  open: boolean;
  action: ConfirmedAction;
  publication: SocialVideoPublication;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Asks before a step that publishes a post or gives one up: approving a
 * reel, giving a platform up, or trying one again (an Instagram retry goes
 * out without another approval).
 */
export function ActionDialog({
  open,
  action,
  publication,
  onClose,
  onConfirm,
}: ActionDialogProps) {
  const { t, i18n } = useTranslation();
  const platform = t(
    `dashboard.socialVideosPage.platforms.${publication.platform}`,
  );
  const description =
    action === "approve"
      ? t("dashboard.socialVideosPage.actions.approveDescription", {
          date: formatVideoTime(publication.publishAfter, i18n.language),
        })
      : action === "retry"
        ? t(
            `dashboard.socialVideosPage.actions.retryDescription.${publication.mode}`,
          )
        : t("dashboard.socialVideosPage.actions.abandonDescription");
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(`dashboard.socialVideosPage.actions.${action}Title`, {
              platform,
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            {t("dashboard.socialVideosPage.actions.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={action === "abandon" ? "destructive" : "default"}
            onClick={onConfirm}
          >
            {t(`dashboard.socialVideosPage.actions.${action}`)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
