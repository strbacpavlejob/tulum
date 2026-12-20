"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  saveVenueCapacityFilter,
  VENUE_CAPACITY_ORDER,
  type CapacityVisibility,
  type VenueCapacityCategory,
  type VenueCapacitySummary,
} from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface CapacityFilterPanelProps {
  summary: VenueCapacitySummary;
  /** After a save, so the page reloads what guests now see. */
  onSaved: () => void;
}

/**
 * The venue capacity filter: whether discovery shows only venues of a size
 * and up, with what each minimum would leave guests to discover. The API
 * applies it; nothing here filters events.
 */
export function CapacityFilterPanel({
  summary,
  onSaved,
}: CapacityFilterPanelProps) {
  const { t } = useTranslation();
  const saved = summary.filter;
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const changed =
    draft.enabled !== saved.enabled ||
    draft.minimumCapacity !== saved.minimumCapacity ||
    draft.includeUnknownCapacity !== saved.includeUnknownCapacity;

  const everything: CapacityVisibility = {
    venues: summary.totals.venuesWithUpcomingEvents,
    events: summary.totals.upcomingEvents,
  };
  const at = (minimum: VenueCapacityCategory, withUnknown: boolean) => {
    const row = summary.thresholds.find((r) => r.minimumCapacity === minimum);
    if (!row) return everything;
    return withUnknown ? row.withUnknown : row.withoutUnknown;
  };
  const shown = draft.enabled
    ? at(draft.minimumCapacity, draft.includeUnknownCapacity)
    : everything;
  const hiddenUnknown = summary.categoriesWithUpcomingEvents.UNKNOWN;

  async function save() {
    setSaving(true);
    try {
      await saveVenueCapacityFilter(draft);
      toast.success(t("dashboard.capacityPage.filter.saved"));
      onSaved();
    } catch {
      toast.error(t("dashboard.capacityPage.filter.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  const cell = ({ events, venues }: CapacityVisibility) =>
    t("dashboard.capacityPage.filter.preview.cell", { events, venues });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.capacityPage.filter.title")}</CardTitle>
        <CardDescription>
          {t("dashboard.capacityPage.filter.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="capacity-filter-enabled">
            {t("dashboard.capacityPage.filter.enabled")}
          </Label>
          <Switch
            id="capacity-filter-enabled"
            checked={draft.enabled}
            onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
          />
        </div>

        <div className="grid gap-2 sm:max-w-sm">
          <Label htmlFor="capacity-filter-minimum">
            {t("dashboard.capacityPage.filter.minimum")}
          </Label>
          <Select
            value={draft.minimumCapacity}
            onValueChange={(value) =>
              setDraft({
                ...draft,
                minimumCapacity: value as VenueCapacityCategory,
              })
            }
            disabled={!draft.enabled}
          >
            <SelectTrigger id="capacity-filter-minimum">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VENUE_CAPACITY_ORDER.map((category) => (
                <SelectItem key={category} value={category}>
                  {category} ·{" "}
                  {t(`dashboard.capacityPage.categories.${category}`)} (
                  {t(`dashboard.capacityPage.people.${category}`)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="grid gap-1">
            <Label htmlFor="capacity-filter-unknown">
              {t("dashboard.capacityPage.filter.includeUnknown")}
            </Label>
            <p className="text-muted-foreground text-sm">
              {t("dashboard.capacityPage.filter.includeUnknownHint")}
            </p>
          </div>
          <Switch
            id="capacity-filter-unknown"
            checked={draft.includeUnknownCapacity}
            disabled={!draft.enabled}
            onCheckedChange={(includeUnknownCapacity) =>
              setDraft({ ...draft, includeUnknownCapacity })
            }
          />
        </div>

        {draft.enabled && !draft.includeUnknownCapacity && hiddenUnknown > 0 ? (
          <Alert variant="destructive">
            <AlertDescription>
              {t("dashboard.capacityPage.filter.unknownWarning", {
                count: hiddenUnknown,
              })}
            </AlertDescription>
          </Alert>
        ) : null}

        <p className="font-medium">
          {t("dashboard.capacityPage.filter.result", {
            events: shown.events,
            venues: shown.venues,
          })}
        </p>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t("dashboard.capacityPage.filter.preview.minimum")}
                </TableHead>
                <TableHead>
                  {t("dashboard.capacityPage.filter.preview.withoutUnknown")}
                </TableHead>
                <TableHead>
                  {t("dashboard.capacityPage.filter.preview.withUnknown")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow
                className={cn(!draft.enabled && "bg-muted font-medium")}
              >
                <TableCell>
                  {t("dashboard.capacityPage.filter.preview.off")}
                </TableCell>
                <TableCell colSpan={2}>{cell(everything)}</TableCell>
              </TableRow>
              {VENUE_CAPACITY_ORDER.map((category) => {
                const selected =
                  draft.enabled && draft.minimumCapacity === category;
                return (
                  <TableRow
                    key={category}
                    className={cn(selected && "bg-muted font-medium")}
                  >
                    <TableCell>
                      {category} ·{" "}
                      {t(`dashboard.capacityPage.people.${category}`)}
                    </TableCell>
                    <TableCell>{cell(at(category, false))}</TableCell>
                    <TableCell>{cell(at(category, true))}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={!changed || saving}>
            {saving
              ? t("dashboard.capacityPage.filter.saving")
              : t("dashboard.capacityPage.filter.save")}
          </Button>
          <Button
            variant="outline"
            onClick={() => setDraft(saved)}
            disabled={!changed || saving}
          >
            {t("dashboard.capacityPage.filter.reset")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
