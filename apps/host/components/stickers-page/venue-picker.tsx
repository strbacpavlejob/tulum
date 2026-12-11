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
  /** Null: no venue, a sticker for a spot such as a faculty or a stop. */
  onSelect: (venue: Venue | null) => void;
}

/** Every venue on Tulum, searchable by name or address. */
export function VenuePicker({
  venues,
  selectedId,
  onSelect,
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
          placeholder={t("dashboard.stickersPage.venue.search")}
          aria-label={t("dashboard.stickersPage.venue.search")}
          className="pl-8"
        />
      </div>
      <div className="max-h-80 overflow-y-auto rounded-md border">
        <VenueOption
          selected={selectedId === null}
          onClick={() => onSelect(null)}
          name={t("dashboard.stickersPage.venue.none")}
          detail={t("dashboard.stickersPage.venue.noneDetail")}
        />
        {matches.slice(0, SHOWN).map((venue) => (
          <VenueOption
            key={venue.id}
            selected={venue.id === selectedId}
            onClick={() => onSelect(venue)}
            name={venue.name}
            detail={[t(`venueDialog.types.${venue.venue_type}`), venue.address]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
        {matches.length === 0 ? (
          <p className="text-muted-foreground px-3 py-2 text-sm">
            {t("dashboard.stickersPage.venue.empty")}
          </p>
        ) : null}
        {matches.length > SHOWN ? (
          <p className="text-muted-foreground px-3 py-2 text-xs">
            {t("dashboard.stickersPage.venue.more", {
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
}: {
  selected: boolean;
  onClick: () => void;
  name: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "hover:bg-muted flex w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left text-sm",
        // The selected style of the sidebar and the venue cards.
        selected && "bg-primary/10 text-primary hover:bg-primary/15",
      )}
    >
      <span className="font-medium">{name}</span>
      {detail ? (
        <span className="text-muted-foreground text-xs">{detail}</span>
      ) : null}
    </button>
  );
}
