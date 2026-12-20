import type { CapacityStatus } from "@/lib/api-client";

/** How each status looks: the venues that need an admin stand out. */
export const STATUS_BADGE: Record<
  CapacityStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  unresearched: "outline",
  estimated: "secondary",
  needs_review: "destructive",
  manual: "default",
};

/** "300-450", "450", "300+" or "" for an estimated range. */
export function peopleRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return "";
  if (min !== null && max !== null) {
    return min === max ? `${min}` : `${min}–${max}`;
  }
  return min !== null ? `${min}+` : `≤${max}`;
}
