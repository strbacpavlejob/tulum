"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CAPACITY_CONFIDENCES,
  overrideVenueCapacity,
  VENUE_CAPACITY_ORDER,
  type CapacityConfidence,
  type VenueCapacity,
  type VenueCapacityRow,
  type VenueCapacityUpdate,
} from "@/lib/api-client";
import { peopleRange } from "./capacity-labels";

interface CapacityOverrideDialogProps {
  venue: VenueCapacityRow;
  onClose: () => void;
  onSaved: () => void;
}

const asText = (value: number | null) => (value === null ? "" : String(value));

/** A whole number of people above 0, null for an empty field, or NaN. */
function people(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) && Number(trimmed) > 0 ? Number(trimmed) : NaN;
}

/**
 * An admin's classification of one venue. Saved as set by an admin, so
 * research leaves it alone; "hand back" lets research change it again.
 */
export function CapacityOverrideDialog({
  venue,
  onClose,
  onSaved,
}: CapacityOverrideDialogProps) {
  const { t } = useTranslation();
  const [category, setCategory] = useState<VenueCapacity>(
    venue.capacity_category,
  );
  const [confidence, setConfidence] = useState<CapacityConfidence>(
    venue.capacity_confidence,
  );
  const [min, setMin] = useState(asText(venue.capacity_estimate_min));
  const [max, setMax] = useState(asText(venue.capacity_estimate_max));
  const [verified, setVerified] = useState(asText(venue.capacity_verified));
  const [notes, setNotes] = useState(venue.capacity_notes ?? "");
  const [sources, setSources] = useState(venue.capacity_sources.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(status: VenueCapacityUpdate["capacity_status"]) {
    const numbers = [people(min), people(max), people(verified)];
    const links = sources
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (numbers.some((value) => Number.isNaN(value))) {
      setError(t("dashboard.capacityPage.dialog.invalidNumber"));
      return;
    }
    const [estimateMin, estimateMax, verifiedPeople] = numbers;
    if (
      estimateMin !== null &&
      estimateMax !== null &&
      estimateMax < estimateMin
    ) {
      setError(t("dashboard.capacityPage.dialog.invalidRange"));
      return;
    }
    if (links.some((link) => !/^https?:\/\/\S+$/.test(link))) {
      setError(t("dashboard.capacityPage.dialog.invalidSource"));
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await overrideVenueCapacity(venue.id, {
        capacity_category: category,
        capacity_confidence: confidence,
        capacity_estimate_min: estimateMin,
        capacity_estimate_max: estimateMax,
        capacity_verified: verifiedPeople,
        capacity_notes: notes.trim() || null,
        capacity_sources: links,
        capacity_status: status,
      });
      onSaved();
    } catch {
      toast.error(t("dashboard.capacityPage.dialog.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t("dashboard.capacityPage.dialog.title", { name: venue.name })}
          </DialogTitle>
          <DialogDescription>
            {t("dashboard.capacityPage.dialog.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>{t("dashboard.capacityPage.dialog.category")}</Label>
              <Select
                value={category}
                onValueChange={(value) => setCategory(value as VenueCapacity)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...VENUE_CAPACITY_ORDER, "UNKNOWN" as const].map(
                    (value) => (
                      <SelectItem key={value} value={value}>
                        {value} ·{" "}
                        {t(`dashboard.capacityPage.categories.${value}`)} (
                        {t(`dashboard.capacityPage.people.${value}`)})
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>{t("dashboard.capacityPage.dialog.confidence")}</Label>
              <Select
                value={confidence}
                onValueChange={(value) =>
                  setConfidence(value as CapacityConfidence)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CAPACITY_CONFIDENCES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`dashboard.capacityPage.confidences.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ["min", min, setMin],
                ["max", max, setMax],
                ["verified", verified, setVerified],
              ] as const
            ).map(([field, value, setValue]) => (
              <div key={field} className="grid gap-2">
                <Label htmlFor={`capacity-${field}`}>
                  {t(`dashboard.capacityPage.dialog.${field}`)}
                </Label>
                <Input
                  id={`capacity-${field}`}
                  inputMode="numeric"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </div>
            ))}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="capacity-notes">
              {t("dashboard.capacityPage.dialog.notes")}
            </Label>
            <Textarea
              id="capacity-notes"
              rows={3}
              maxLength={2000}
              placeholder={t("dashboard.capacityPage.dialog.notesPlaceholder")}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="capacity-sources">
              {t("dashboard.capacityPage.dialog.sources")}
            </Label>
            <Textarea
              id="capacity-sources"
              rows={3}
              value={sources}
              onChange={(event) => setSources(event.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              {t("dashboard.capacityPage.dialog.sourcesHint")}
            </p>
          </div>

          <div className="grid gap-2">
            <Label>{t("dashboard.capacityPage.dialog.evidence")}</Label>
            {venue.capacity_evidence.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("dashboard.capacityPage.dialog.noEvidence")}
              </p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {venue.capacity_evidence.map((item, index) => (
                  <li key={index} className="rounded-md border p-2">
                    <div className="text-muted-foreground text-xs">
                      {[
                        item.source ?? item.type,
                        item.kind,
                        peopleRange(item.min ?? null, item.max ?? null),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    <div className="break-words">{item.summary}</div>
                    {item.url ? (
                      <a
                        className="text-primary break-all text-xs underline"
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item.url}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error ? <p className="text-destructive text-sm">{error}</p> : null}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => save("needs_review")}
            disabled={saving}
          >
            {t("dashboard.capacityPage.dialog.release")}
          </Button>
          <Button onClick={() => save("manual")} disabled={saving}>
            {t("dashboard.capacityPage.dialog.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
