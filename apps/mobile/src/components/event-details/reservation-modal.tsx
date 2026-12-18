import type { ContactMethod } from "@/components/event-details/venue-contact-methods";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useTranslation } from "react-i18next";
import React from "react";
import { Check } from "lucide-react-native";
import { Modal, Pressable, TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ui/text";

export interface ReservationModalProps {
  visible: boolean;
  venueName: string;
  methods: ContactMethod[];
  onClose: () => void;
}

/**
 * Shown once you attend an event at a venue that takes reservations. You're
 * already going, so leaving for Instagram or a call can't lose that; the
 * contacts are for guests without a reservation, and Done closes it.
 */
export function ReservationModal({
  visible,
  venueName,
  methods,
  onClose,
}: ReservationModalProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: theme.gray5 + "99",
          justifyContent: "flex-end",
        }}
        onPress={onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{
            backgroundColor: theme.backgroundStrong,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 24,
            gap: 16,
          }}
        >
          <View style={{ alignItems: "center", gap: 8 }}>
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 24,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.color025,
              }}
            >
              <Check size={26} color={theme.color} />
            </View>
            <Text
              style={{
                fontSize: 18,
                fontWeight: "700",
                color: theme.colorStrong,
                textAlign: "center",
              }}
            >
              {t("reservationGoingTitle")}
            </Text>
            <Text
              style={{
                fontSize: 14,
                color: theme.gray6,
                textAlign: "center",
                lineHeight: 20,
              }}
            >
              {t("reservationGoingDescription", { venue: venueName })}
            </Text>
          </View>

          {/* Contact method buttons: each opens the venue and closes this */}
          <View style={{ gap: 10 }}>
            {methods.map((m) => (
              <TouchableOpacity
                key={m.key}
                onPress={() => {
                  m.open();
                  onClose();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 14,
                  borderRadius: 12,
                  backgroundColor: theme.background,
                  borderWidth: 1,
                  borderColor: theme.gray3,
                }}
              >
                <m.Icon size={20} color={m.color} />
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: "600",
                    color: theme.colorStrong,
                  }}
                >
                  {m.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            onPress={onClose}
            style={{
              padding: 16,
              borderRadius: 50,
              alignItems: "center",
              backgroundColor: theme.color,
              marginTop: 4,
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#fff" }}>
              {t("done")}
            </Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
