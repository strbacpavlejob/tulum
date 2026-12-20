import { useAppTheme } from "@/hooks/use-app-theme";
import { createDefaultDateRange } from "@/lib/date-range";
import useStore from "@/store/use-store";
import { EventSummary } from "@/types/event";
import { Filter } from "@/types/filter";
import { useAuth } from "@clerk/expo";
import { MapPin, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, Text } from "react-native";

/**
 * The venue a sticker's QR code put on the map (app/v/[id]), as a chip
 * before the tags. Tapping it shows every event again, for the usual week.
 */
export function VenueFocusChip() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const { filter, events } = useStore();
  const venue: Filter["venue"] = filter.venue;
  if (!venue) return null;

  const name =
    venue.name ??
    events?.find((event: EventSummary) => event.venueId === venue.id)
      ?.venueName ??
    t("venueFocusThisVenue");
  const clear = () => {
    const { filter, setFilter, applyEventsFilter, refreshEvents } =
      useStore.getState();
    setFilter({ ...filter, venue: null, dateRange: createDefaultDateRange() });
    applyEventsFilter();
    // The list holds only the venue's events (the API sends a venue's
    // events whatever the capacity filter); this brings the city's back.
    getToken()
      .then((token) => refreshEvents(token ?? undefined))
      .catch(() => {});
  };

  return (
    <Pressable
      onPress={clear}
      accessibilityRole="button"
      accessibilityLabel={t("venueFocusClear")}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 99,
        borderWidth: 1,
        borderColor: theme.color,
        backgroundColor: theme.color,
      }}
    >
      <MapPin size={12} color={theme.background} />
      <Text
        numberOfLines={1}
        style={{ fontSize: 12, fontWeight: "600", color: theme.background }}
      >
        {name}
      </Text>
      <X size={12} color={theme.background} />
    </Pressable>
  );
}
