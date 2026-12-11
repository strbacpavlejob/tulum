"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../../i18n";
import { AppSidebar } from "@/components/app-sidebar";
import {
  eventsPerVenue,
  OUTREACH_DAYS,
  type VenueEvents,
} from "@/components/outreach-page/outreach-copy";
import { OutreachGenerator } from "@/components/outreach-page/outreach-generator";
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
  getGuestReportsSummary,
  getUpcomingEvents,
  getVenues,
} from "@/lib/api-client";
import type { Venue } from "@/lib/types/database";

/**
 * Messages for reaching venues, for Tulum admins (docs/business-logic.md):
 * an Instagram DM, a follow-up and an email that say what Tulum is, filled
 * in with the venue's name and its next events. Every venue on Tulum is
 * listed, so only admins get the page; as in the sidebar, the reports
 * summary answering says the user is one.
 */
export default function OutreachPage() {
  const { t } = useTranslation();
  const [venues, setVenues] = useState<Venue[]>([]);
  const [venueEvents, setVenueEvents] = useState<Map<string, VenueEvents>>(
    new Map(),
  );
  const [state, setState] = useState<
    "loading" | "ready" | "adminOnly" | "error"
  >("loading");

  useEffect(() => {
    let active = true;
    Promise.all([
      getGuestReportsSummary(),
      getVenues(),
      // Without the events the messages still work, just without them.
      getUpcomingEvents(OUTREACH_DAYS).catch(() => []),
    ]).then(
      ([summary, rows, events]) => {
        if (!active) return;
        if (!summary) {
          setState("adminOnly");
          return;
        }
        setVenues(rows);
        setVenueEvents(eventsPerVenue(events, Date.now()));
        setState("ready");
      },
      () => {
        if (active) setState("error");
      },
    );
    return () => {
      active = false;
    };
  }, []);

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
                {t("dashboard.navigation.outreach")}
              </h1>
              <p className="text-muted-foreground max-w-2xl">
                {t("dashboard.outreachPage.description")}
              </p>
            </div>

            {state === "loading" ? (
              <div className="flex justify-center py-16">
                <Spinner className="size-6" />
              </div>
            ) : null}

            {state === "adminOnly" || state === "error" ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {t(`dashboard.outreachPage.${state}Title`)}
                  </EmptyTitle>
                  <EmptyDescription>
                    {t(`dashboard.outreachPage.${state}Description`)}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            {state === "ready" ? (
              <OutreachGenerator venues={venues} venueEvents={venueEvents} />
            ) : null}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
