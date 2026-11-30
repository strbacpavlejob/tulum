"use client";

import { useState } from "react";
import {
  IconBrandInstagram,
  IconBrandTiktok,
  IconChevronDown,
  IconExternalLink,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type {
  SocialVideo,
  SocialVideoAction,
  SocialVideoPublication,
} from "@/lib/api-client";
import { ActionDialog, type ConfirmedAction } from "./action-dialog";
import { CaptionBox } from "./caption-box";
import { ConfirmPostDialog } from "./confirm-post-dialog";
import type { RunVideoAction } from "./use-social-videos";
import { formatVideoTime } from "./video-dates";
import { availableActions, PUBLICATION_BADGES } from "./video-statuses";

interface PublicationSectionProps {
  video: SocialVideo;
  publication: SocialVideoPublication;
  run: RunVideoAction;
}

/** Where one platform's post stands, its caption, and what an admin can do. */
export function PublicationSection({
  video,
  publication,
  run,
}: PublicationSectionProps) {
  const { t, i18n } = useTranslation();
  const [dialog, setDialog] = useState<SocialVideoAction | null>(null);
  // What the confirmation asks about; kept while it closes.
  const [asked, setAsked] = useState<ConfirmedAction>("approve");
  const [busy, setBusy] = useState(false);
  const actions = availableActions(video, publication);
  // A finished post's caption is folded away, to keep the list short.
  const finished =
    publication.status === "published" || publication.status === "abandoned";
  const PlatformIcon =
    publication.platform === "instagram" ? IconBrandInstagram : IconBrandTiktok;

  const ask = (action: ConfirmedAction) => {
    setAsked(action);
    setDialog(action);
  };

  const act = async (action: SocialVideoAction, permalink?: string) => {
    setDialog(null);
    setBusy(true);
    await run(video, action, { platform: publication.platform, permalink });
    setBusy(false);
  };

  const details = [
    t("dashboard.socialVideosPage.publication.publishTime", {
      date: formatVideoTime(publication.publishAfter, i18n.language),
    }),
    publication.attempts > 0
      ? t("dashboard.socialVideosPage.publication.attempts", {
          count: publication.attempts,
        })
      : null,
    publication.nextAttemptAt
      ? t("dashboard.socialVideosPage.publication.nextTry", {
          date: formatVideoTime(publication.nextAttemptAt, i18n.language),
        })
      : null,
  ].filter(Boolean);

  return (
    <section className="flex flex-col gap-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-medium">
          <PlatformIcon className="size-4" />
          {t(`dashboard.socialVideosPage.platforms.${publication.platform}`)}
        </h3>
        <Badge variant={PUBLICATION_BADGES[publication.status]}>
          {t(`dashboard.socialVideosPage.statuses.${publication.status}`)}
        </Badge>
      </div>

      <p className="text-muted-foreground">{details.join(" · ")}</p>
      {publication.permalink ? (
        <a
          href={publication.permalink}
          target="_blank"
          rel="noreferrer"
          className="text-primary flex w-fit items-center gap-1 font-medium hover:underline"
        >
          {t("dashboard.socialVideosPage.publication.link")}
          <IconExternalLink className="size-4" />
        </a>
      ) : null}
      {publication.error ? (
        <p className="text-destructive break-words">{publication.error}</p>
      ) : null}
      {actions.confirm ? (
        <p>{t("dashboard.socialVideosPage.publication.tiktokSteps")}</p>
      ) : null}
      {publication.caption && finished ? (
        <Collapsible>
          <CollapsibleTrigger className="text-primary flex w-fit items-center gap-1 font-medium">
            {t("dashboard.socialVideosPage.publication.showCaption")}
            <IconChevronDown className="size-4" />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2">
            <CaptionBox
              label={t("dashboard.socialVideosPage.publication.caption")}
              caption={publication.caption}
            />
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      {publication.caption && !finished ? (
        <CaptionBox
          label={t("dashboard.socialVideosPage.publication.caption")}
          caption={publication.caption}
        />
      ) : null}

      {actions.approve ||
      actions.confirm ||
      actions.retry ||
      actions.abandon ? (
        <div className="flex flex-wrap gap-2">
          {actions.approve ? (
            <Button disabled={busy} onClick={() => ask("approve")}>
              {t("dashboard.socialVideosPage.actions.approve")}
            </Button>
          ) : null}
          {actions.confirm ? (
            <Button disabled={busy} onClick={() => setDialog("confirm")}>
              {t("dashboard.socialVideosPage.actions.confirm")}
            </Button>
          ) : null}
          {actions.retry ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => ask("retry")}
            >
              {t("dashboard.socialVideosPage.actions.retry")}
            </Button>
          ) : null}
          {actions.abandon ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => ask("abandon")}
            >
              {t("dashboard.socialVideosPage.actions.abandon")}
            </Button>
          ) : null}
        </div>
      ) : null}

      <ActionDialog
        open={dialog !== null && dialog !== "confirm"}
        action={asked}
        publication={publication}
        onClose={() => setDialog(null)}
        onConfirm={() => void act(asked)}
      />
      <ConfirmPostDialog
        open={dialog === "confirm"}
        onClose={() => setDialog(null)}
        onConfirm={(permalink) => void act("confirm", permalink)}
      />
    </section>
  );
}
