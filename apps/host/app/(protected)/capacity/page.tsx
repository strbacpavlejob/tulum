"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../../i18n";
import { AppSidebar } from "@/components/app-sidebar";
import { CapacityFilterPanel } from "@/components/capacity-page/capacity-filter-panel";
import { VenueCapacityTable } from "@/components/capacity-page/venue-capacity-table";
import { SiteHeader } from "@/components/site-header";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import {
  getVenueCapacities,
  getVenueCapacitySummary,
  VenueCapacityError,
  type VenueCapacityRow,
  type VenueCapacitySummary,
} from "@/lib/api-client";

type PageState = "loading" | "ready" | "adminOnly" | "notMigrated" | "error";

/**
 * Venue capacity, for Tulum admins (docs/business-logic.md): the filter
 * that decides which venues' events guests discover, and every venue's
 * classification with its evidence, to correct by hand. The API answers
 * 403 to everyone else and 503 until the migration is applied.
 */
export default function CapacityPage() {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<VenueCapacitySummary | null>(null);
  const [venues, setVenues] = useState<VenueCapacityRow[]>([]);
  const [state, setState] = useState<PageState>("loading");

  // Bumped after a save, to read what guests now see.
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((current) => current + 1);

  useEffect(() => {
    let active = true;
    Promise.all([getVenueCapacitySummary(), getVenueCapacities()]).then(
      ([nextSummary, rows]) => {
        if (!active) return;
        setSummary(nextSummary);
        setVenues(rows);
        setState("ready");
      },
      (error: unknown) => {
        if (!active) return;
        const status = error instanceof VenueCapacityError ? error.status : 0;
        setState(
          status === 403
            ? "adminOnly"
            : status === 503
              ? "notMigrated"
              : "error",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [version]);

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
            <div>
              <h1 className="text-3xl font-bold tracking-tight">
                {t("dashboard.navigation.capacity")}
              </h1>
              <p className="text-muted-foreground max-w-2xl">
                {t("dashboard.capacityPage.description")}
              </p>
            </div>

            {state === "loading" ? (
              <div className="flex justify-center py-16">
                <Spinner className="size-6" />
              </div>
            ) : null}

            {state === "adminOnly" ||
            state === "notMigrated" ||
            state === "error" ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {t(`dashboard.capacityPage.${state}Title`)}
                  </EmptyTitle>
                  <EmptyDescription>
                    {t(`dashboard.capacityPage.${state}Description`)}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            {state === "ready" && summary ? (
              <>
                <CapacityFilterPanel
                  key={JSON.stringify(summary.filter)}
                  summary={summary}
                  onSaved={reload}
                />
                <VenueCapacityTable venues={venues} onChanged={reload} />
              </>
            ) : null}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
