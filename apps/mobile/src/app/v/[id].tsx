import LoadingIndicator from "@/components/loading-indicator";
import { fetchVenueEvents } from "@/lib/api";
import { savePendingVenue } from "@/lib/pending-venue";
import { EventSummary } from "@/types/event";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

// The page a venue sticker's QR code opens: /v/{venueId}?src=s-v-ben-akiba
// (the dashboard's Stickers page). When one of the venue's events is on,
// from 5 minutes before its start as Matches opens, it goes on to that
// event's page to join it (app/e/[id]): at once when signed in, after sign-in
// otherwise. When none is on, the map shows only the venue's events, after
// sign-in if need be (lib/pending-venue). The sticker's tag was kept as the
// app loaded (lib/signup-source), and goes with the join.

/** Matches opens this long before the start, as on the event page. */
const OPEN_BEFORE_START_MS = 5 * 60 * 1000;
/**
 * Today and tomorrow, the map's usual range: the event that is on is in it,
 * also one starting just after midnight. The map loads the venue's month
 * itself (hooks/use-venue-focus); asking for the city's month here kept the
 * guest waiting on the loading logo.
 */
const ON_NOW_DAYS = 1;

/** The venue's event that is on now, the one that started last; the feed
 * has only events that haven't ended. */
function eventOnNow(events: EventSummary[], now: number) {
  const started = events.filter(
    (event) => Date.parse(event.date) - OPEN_BEFORE_START_MS <= now,
  );
  return started[started.length - 1] ?? null;
}

export default function VenueStickerScreen() {
  const { id, src } = useLocalSearchParams<{ id: string; src?: string }>();
  const router = useRouter();

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const go = (events: EventSummary[]) => {
      if (cancelled) return;
      const onNow = eventOnNow(events, Date.now());
      if (onNow) {
        router.replace({
          pathname: "/e/[id]",
          params: { id: onNow.id, join: "1", ...(src ? { src } : {}) },
        });
        return;
      }
      savePendingVenue(id, events[0]?.venueName ?? null);
      router.replace("/");
    };
    // Without them the map still gets the venue, and loads its events.
    fetchVenueEvents(id, ON_NOW_DAYS).then(go, () => go([]));
    return () => {
      cancelled = true;
    };
  }, [id, src, router]);

  return (
    <View className="flex-1 items-center justify-center bg-light-background dark:bg-dark-background">
      <LoadingIndicator />
    </View>
  );
}
