"use client";

import { useMemo, useState } from "react";
import { IconSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import type { Venue } from "@/lib/types/database";
import { cn } from "@/lib/utils";

/** How many matches the list shows; a search narrows the rest. */
const SHOWN = 100;

interface VenuePickerProps {
  venues: Venue[];
  selectedId: string | null;
  /** Null: the "none" option. */
  onSelect: (venue: Venue | null) => void;
  /** A first option for no venue, e.g. a sticker for a spot. */
  none?: { name: string; detail: string };
  /** A short note beside a venue's name, e.g. how many events it has. */
  note?: (venue: Venue) => string | null;
}

/** Venues, searchable by name or address (the Stickers and Outreach pages). */
export function VenuePicker({
  venues,
  selectedId,
  onSelect,
  none,
  note,
}: VenuePickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const words = query.trim().toLowerCase();
    return venues
      .filter(
        (venue) =>
          !words ||
          venue.name.toLowerCase().includes(words) ||
          (venue.address ?? "").toLowerCase().includes(words),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "sr"));
  }, [venues, query]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <IconSearch className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("dashboard.venuePicker.search")}
          aria-label={t("dashboard.venuePicker.search")}
          className="pl-8"
        />
      </div>
      <div className="max-h-80 overflow-y-auto rounded-md border">
        {none ? (
          <VenueOption
            selected={selectedId === null}
            onClick={() => onSelect(null)}
            name={none.name}
            detail={none.detail}
            note={null}
          />
        ) : null}
        {matches.slice(0, SHOWN).map((venue) => (
          <VenueOption
            key={venue.id}
            selected={venue.id === selectedId}
            onClick={() => onSelect(venue)}
            name={venue.name}
            detail={[t(`venueDialog.types.${venue.venue_type}`), venue.address]
              .filter(Boolean)
              .join(" · ")}
            note={note?.(venue) ?? null}
          />
        ))}
        {matches.length === 0 ? (
          <p className="text-muted-foreground px-3 py-2 text-sm">
            {t("dashboard.venuePicker.empty")}
          </p>
        ) : null}
        {matches.length > SHOWN ? (
          <p className="text-muted-foreground px-3 py-2 text-xs">
            {t("dashboard.venuePicker.more", {
              count: matches.length - SHOWN,
            })}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function VenueOption({
  selected,
  onClick,
  name,
  detail,
  note,
}: {
  selected: boolean;
  onClick: () => void;
  name: string;
  detail: string;
  note: string | null;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "hover:bg-muted flex w-full items-start justify-between gap-3 border-b px-3 py-2 text-left text-sm",
        // The selected style of the sidebar and the venue cards.
        selected && "bg-primary/10 text-primary hover:bg-primary/15",
      )}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{name}</span>
        {detail ? (
          <span className="text-muted-foreground text-xs">{detail}</span>
        ) : null}
      </span>
      {note ? (
        <span className="text-muted-foreground shrink-0 pt-0.5 text-xs">
          {note}
        </span>
      ) : null}
    </button>
  );
}
