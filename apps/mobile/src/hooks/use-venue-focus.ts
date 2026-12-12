import { takePendingVenue, VENUE_FOCUS_DAYS } from "@/lib/pending-venue";
import useStore from "@/store/use-store";
import { useAuth } from "@clerk/expo";
import { addDays } from "date-fns";
import { useEffect } from "react";

/**
 * Shows only a venue's events on the map, for the next month, when a venue
 * sticker's QR code asked for it (app/v/[id]) because none of them was on.
 * The map's venue chip clears it.
 */
export function useVenueFocus() {
  const { getToken } = useAuth();

  useEffect(() => {
    const venue = takePendingVenue();
    if (!venue) return;
    const { filter, setFilter, applyEventsFilter, refreshEvents } =
      useStore.getState();
    const today = new Date();
    setFilter({
      ...filter,
      title: "",
      tags: [],
      venue,
      dateRange: { start: today, end: addDays(today, VENUE_FOCUS_DAYS) },
    });
    applyEventsFilter();
    // The list holds the coming week or so; this brings the venue's month.
    getToken()
      .then((token) => refreshEvents(token ?? undefined))
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
