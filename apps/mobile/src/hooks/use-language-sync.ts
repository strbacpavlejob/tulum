import i18n from "@/lib/i18n";
import useStore from "@/store/use-store";
import type { Settings } from "@/types/settings";
import { useEffect } from "react";
import { Platform } from "react-native";

// The web page's lang attribute, for browsers and screen readers.
const HTML_LANG: Record<Settings["language"], string> = {
  EN: "en",
  RS: "sr-Latn",
  RU: "ru",
};

/**
 * Watches settings.language in the Zustand store and keeps i18next, and on
 * the web the page's lang attribute, in sync.
 * Call this once at the root layout.
 */
export function useLanguageSync() {
  const language: Settings["language"] = useStore((s) => s.settings.language);

  useEffect(() => {
    if (i18n.language !== language) {
      i18n.changeLanguage(language);
    }
    if (Platform.OS === "web") {
      document.documentElement.lang = HTML_LANG[language];
    }
  }, [language]);
}
