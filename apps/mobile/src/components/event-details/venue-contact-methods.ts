import {
  MessageCircle,
  Phone,
  Send,
  type LucideIcon,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
// React Native's Linking, as for the app's other outside links: on the web
// it opens a new tab, so Tulum is still there when the guest comes back
// (expo-linking's replaced the app in its own tab).
import { Linking } from "react-native";
import { useAppTheme } from "@/hooks/use-app-theme";
import type { VenueContact } from "@/types/event";

function normalizePhone(raw: string): string {
  return raw.replace(/[^+0-9]/g, "");
}

function openPhone(phone: string) {
  Linking.openURL(`tel:${normalizePhone(phone)}`);
}

function openSms(phone: string) {
  Linking.openURL(`sms:${normalizePhone(phone)}`);
}

function openViber(phone: string) {
  Linking.openURL(`viber://chat?number=${normalizePhone(phone)}`).catch(() =>
    Linking.openURL(`tel:${normalizePhone(phone)}`),
  );
}

function openWhatsapp(phone: string) {
  const number = normalizePhone(phone).replace(/^\+/, "");
  Linking.openURL(`https://wa.me/${number}`).catch(() =>
    Linking.openURL(`tel:${normalizePhone(phone)}`),
  );
}

/**
 * Opens a chat with the venue: ig.me/m/<handle> is Instagram's link to a DM
 * thread, in the app or in Instagram's web inbox. instagram://user opened the
 * venue's profile instead, and on the web went nowhere without the Instagram
 * app: the web's openURL never fails, so its instagram.com fallback never ran.
 */
function openInstagramDm(handle: string) {
  const username = handle.trim().replace(/^@/, "");
  Linking.openURL(`https://ig.me/m/${encodeURIComponent(username)}`);
}

export interface ContactMethod {
  key: string;
  /** For the sheet's buttons, e.g. "Instagram DM". */
  label: string;
  /** For the small buttons on event details. */
  shortLabel: string;
  Icon: LucideIcon;
  color: string;
  open: () => void;
}

/**
 * The ways to reach a venue for a reservation, Instagram first: every venue
 * with contacts has it. None without a contact.
 */
export function useVenueContactMethods(
  contact: VenueContact | null,
): ContactMethod[] {
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (!contact) return [];

  const methods: ContactMethod[] = [];
  const handle = contact.instagramHandle;
  if (contact.isInstagram && handle) {
    methods.push({
      key: "instagram",
      label: t("instagramDm"),
      shortLabel: "Instagram",
      Icon: Send,
      color: "#e1306c",
      open: () => openInstagramDm(handle),
    });
  }
  if (contact.isPhone) {
    methods.push({
      key: "phone",
      label: t("call"),
      shortLabel: t("call"),
      Icon: Phone,
      color: theme.color,
      open: () => openPhone(contact.phoneNumber),
    });
  }
  if (contact.isWhatsapp) {
    methods.push({
      key: "whatsapp",
      label: t("whatsapp"),
      shortLabel: t("whatsapp"),
      Icon: MessageCircle,
      color: "#25d366",
      open: () => openWhatsapp(contact.phoneNumber),
    });
  }
  if (contact.isViber) {
    methods.push({
      key: "viber",
      label: t("viber"),
      shortLabel: t("viber"),
      Icon: Send,
      color: "#7360f2",
      open: () => openViber(contact.phoneNumber),
    });
  }
  if (contact.isSms) {
    methods.push({
      key: "sms",
      label: t("sms"),
      shortLabel: t("sms"),
      Icon: MessageCircle,
      color: theme.color,
      open: () => openSms(contact.phoneNumber),
    });
  }
  return methods;
}
