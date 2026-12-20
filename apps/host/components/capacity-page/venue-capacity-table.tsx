"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  VENUE_CAPACITY_ORDER,
  type CapacityStatus,
  type VenueCapacityRow,
} from "@/lib/api-client";
import { CapacityOverrideDialog } from "./capacity-override-dialog";
import { peopleRange, STATUS_BADGE } from "./capacity-labels";

const STATUSES: CapacityStatus[] = [
  "needs_review",
  "unresearched",
  "estimated",
  "manual",
];
const ALL = "all";

interface VenueCapacityTableProps {
  venues: VenueCapacityRow[];
  /** After an override, so the page reloads the list and the counts. */
  onChanged: () => void;
}

/**
 * Every venue's capacity classification, those with the most upcoming
 * events first, with what it rests on; an admin corrects one here.
 */
export function VenueCapacityTable({
  venues,
  onChanged,
}: VenueCapacityTableProps) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>(ALL);
  const [category, setCategory] = useState<string>(ALL);
  const [editing, setEditing] = useState<VenueCapacityRow | null>(null);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return venues.filter(
      (venue) =>
        (status === ALL || venue.capacity_status === status) &&
        (category === ALL || venue.capacity_category === category) &&
        (!query || venue.name.toLowerCase().includes(query)),
    );
  }, [venues, search, status, category]);

  const date = (value: string | null) =>
    value
      ? new Date(value).toLocaleDateString(i18n.language)
      : t("dashboard.capacityPage.table.never");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.capacityPage.table.title")}</CardTitle>
        <CardDescription>
          {t("dashboard.capacityPage.table.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <Input
            className="sm:max-w-xs"
            placeholder={t("dashboard.capacityPage.table.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>
                {t("dashboard.capacityPage.table.allStatuses")}
              </SelectItem>
              {STATUSES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`dashboard.capacityPage.statuses.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-full sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>
                {t("dashboard.capacityPage.table.allCategories")}
              </SelectItem>
              {[...VENUE_CAPACITY_ORDER, "UNKNOWN" as const].map((value) => (
                <SelectItem key={value} value={value}>
                  {value} · {t(`dashboard.capacityPage.categories.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <p className="text-muted-foreground text-sm">
          {t("dashboard.capacityPage.table.showing", {
            shown: shown.length,
            total: venues.length,
          })}
        </p>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("dashboard.capacityPage.table.venue")}</TableHead>
                <TableHead>{t("dashboard.capacityPage.table.size")}</TableHead>
                <TableHead>
                  {t("dashboard.capacityPage.table.estimate")}
                </TableHead>
                <TableHead>
                  {t("dashboard.capacityPage.table.confidence")}
                </TableHead>
                <TableHead>
                  {t("dashboard.capacityPage.table.status")}
                </TableHead>
                <TableHead>
                  {t("dashboard.capacityPage.table.researched")}
                </TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((venue) => (
                <TableRow key={venue.id}>
                  <TableCell className="max-w-64">
                    <div className="truncate font-medium">{venue.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {t(`venueDialog.types.${venue.venue_type}`, {
                        defaultValue: venue.venue_type,
                      })}{" "}
                      ·{" "}
                      {t("dashboard.capacityPage.table.events", {
                        count: venue.upcoming_events,
                      })}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{venue.capacity_category}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {peopleRange(
                      venue.capacity_estimate_min,
                      venue.capacity_estimate_max,
                    )}
                    {venue.capacity_verified !== null ? (
                      <div className="text-muted-foreground text-xs">
                        {t("dashboard.capacityPage.table.verified", {
                          count: venue.capacity_verified,
                        })}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {t(
                      `dashboard.capacityPage.confidences.${venue.capacity_confidence}`,
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE[venue.capacity_status]}>
                      {t(
                        `dashboard.capacityPage.statuses.${venue.capacity_status}`,
                      )}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {date(venue.capacity_analyzed_at)}
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(venue)}
                    >
                      {t("dashboard.capacityPage.table.edit")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {shown.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground">
                    {t("dashboard.capacityPage.table.empty")}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      {editing ? (
        <CapacityOverrideDialog
          key={editing.id}
          venue={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      ) : null}
    </Card>
  );
}
