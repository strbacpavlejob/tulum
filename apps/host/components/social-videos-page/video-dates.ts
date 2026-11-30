import { format, parseISO } from "date-fns";
import { getDateLocale } from "@/lib/locale";

/** A video's day (YYYY-MM-DD), e.g. "Monday, December 1st, 2026". */
export function formatVideoDay(date: string, language: string): string {
  return format(parseISO(date), "PPPP", { locale: getDateLocale(language) });
}

/** A moment in the viewer's time zone, e.g. "Tue 2 Dec, 20:00". */
export function formatVideoTime(value: string, language: string): string {
  return format(parseISO(value), "EEE d MMM, HH:mm", {
    locale: getDateLocale(language),
  });
}
