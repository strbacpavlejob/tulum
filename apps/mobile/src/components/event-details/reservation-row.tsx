import type { ContactMethod } from "@/components/event-details/venue-contact-methods";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useTranslation } from "react-i18next";
import { TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ui/text";

/**
 * The venue's contacts above Cancel attendance, while you're going to an
 * event at a venue that takes reservations: the sheet shown when you
 * attended closes for good, and a reservation can come later.
 */
export function ReservationRow({ methods }: { methods: ContactMethod[] }) {
  const theme = useAppTheme();
  const { t } = useTranslation();

  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
      }}
    >
      <Text style={{ fontSize: 13, color: theme.gray6, marginRight: 4 }}>
        {t("reservationRowLabel")}
      </Text>
      {methods.map((m) => (
        <TouchableOpacity
          key={m.key}
          onPress={m.open}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 32,
            paddingHorizontal: 12,
            borderRadius: 999,
            backgroundColor: theme.backgroundStrong,
            borderWidth: 1,
            borderColor: theme.gray3,
          }}
        >
          <m.Icon size={16} color={m.color} />
          <Text
            style={{
              fontSize: 13,
              fontWeight: "600",
              color: theme.colorStrong,
            }}
          >
            {m.shortLabel}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
