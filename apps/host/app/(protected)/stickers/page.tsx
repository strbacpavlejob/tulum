"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../../i18n";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { StickerGenerator } from "@/components/stickers-page/sticker-generator";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { getGuestReportsSummary, getVenues } from "@/lib/api-client";
import type { Venue } from "@/lib/types/database";

/**
 * QR stickers for Tulum admins (docs/business-logic.md): one per venue, with
 * "tulum × <venue>", or per spot such as a faculty or a stop. Every venue
 * on Tulum is listed, so only admins get the page; as in the sidebar, the
 * reports summary answering says the user is one.
 */
export default function StickersPage() {
  const { t } = useTranslation();
  const [venues, setVenues] = useState<Venue[]>([]);
  const [state, setState] = useState<
    "loading" | "ready" | "adminOnly" | "error"
  >("loading");

  useEffect(() => {
    let active = true;
    Promise.all([getGuestReportsSummary(), getVenues()]).then(
      ([summary, rows]) => {
        if (!active) return;
        if (!summary) {
          setState("adminOnly");
          return;
        }
        setVenues(rows);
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
                {t("dashboard.navigation.stickers")}
              </h1>
              <p className="text-muted-foreground max-w-2xl">
                {t("dashboard.stickersPage.description")}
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
                    {t(`dashboard.stickersPage.${state}Title`)}
                  </EmptyTitle>
                  <EmptyDescription>
                    {t(`dashboard.stickersPage.${state}Description`)}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            {state === "ready" ? <StickerGenerator venues={venues} /> : null}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
