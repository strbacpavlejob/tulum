"use client";

import { IconAlertTriangle, IconChevronDown } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { SocialVideoPlan } from "@/lib/api-client";
import { EventList } from "./event-list";

/**
 * GET /social-videos/plan at a glance: which settings are on, today's
 * video, and what isn't set up yet (the migration, R2, Instagram, music).
 */
export function SetupPanel({ plan }: { plan: SocialVideoPlan | null }) {
  const { t } = useTranslation();
  if (!plan) {
    return (
      <Alert>
        <IconAlertTriangle />
        <AlertTitle className="line-clamp-none">
          {t("dashboard.socialVideosPage.setup.planErrorTitle")}
        </AlertTitle>
        <AlertDescription>
          {t("dashboard.socialVideosPage.setup.planErrorDescription")}
        </AlertDescription>
      </Alert>
    );
  }

  const { settings, configured, assets, today } = plan;
  const library = assets && typeof assets === "object" ? assets : null;
  const missing = [
    configured.history ? null : t("dashboard.socialVideosPage.setup.history"),
    configured.r2 ? null : t("dashboard.socialVideosPage.setup.r2"),
    configured.instagram
      ? null
      : t("dashboard.socialVideosPage.setup.instagram"),
    typeof assets === "string"
      ? t("dashboard.socialVideosPage.setup.assetsUnreadable")
      : null,
    library && library.tracks.length === 0
      ? t("dashboard.socialVideosPage.setup.noTracks")
      : null,
    library && library.invalid.length > 0
      ? t("dashboard.socialVideosPage.setup.invalidTracks", {
          items: library.invalid.join("; "),
        })
      : null,
    library && library.mascots.length === 0
      ? t("dashboard.socialVideosPage.setup.noMascots")
      : null,
  ].filter((item): item is string => Boolean(item));
  const flags = [
    ["enabled", settings.enabled],
    ["dryRun", settings.dryRun],
    ["instagram", settings.instagram],
    ["tiktok", settings.tiktok !== false],
    ["approval", settings.requireApproval],
  ] as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.socialVideosPage.setup.title")}</CardTitle>
        <CardDescription>
          {today.theme
            ? t("dashboard.socialVideosPage.setup.today", {
                theme: t(`dashboard.socialVideosPage.themes.${today.theme}`),
                generateAt: settings.generateAt,
                publishAt: settings.publishAt,
              })
            : t("dashboard.socialVideosPage.setup.noVideoToday")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap gap-2">
          {flags.map(([key, on]) => (
            <Badge key={key} variant={on ? "secondary" : "outline"}>
              {t(`dashboard.socialVideosPage.setup.flags.${key}`)}:{" "}
              {t(`dashboard.socialVideosPage.setup.${on ? "on" : "off"}`)}
            </Badge>
          ))}
        </div>

        {today.theme ? (
          <Collapsible>
            <CollapsibleTrigger
              className="text-primary flex items-center gap-1 font-medium disabled:text-muted-foreground"
              disabled={plan.eligibleEvents.length === 0}
            >
              {t("dashboard.socialVideosPage.setup.eligibleEvents", {
                count: plan.eligibleEvents.length,
              })}
              {plan.eligibleEvents.length > 0 ? (
                <IconChevronDown className="size-4" />
              ) : null}
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-2">
              <EventList events={plan.eligibleEvents} />
            </CollapsibleContent>
          </Collapsible>
        ) : null}

        {missing.length > 0 ? (
          <Alert>
            <IconAlertTriangle />
            <AlertTitle className="line-clamp-none">
              {t("dashboard.socialVideosPage.setup.notSetUp")}
            </AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {plan.warnings.length > 0 ? (
          <Alert variant="destructive">
            <IconAlertTriangle />
            <AlertTitle className="line-clamp-none">
              {t("dashboard.socialVideosPage.setup.warnings")}
            </AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {plan.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
