"use client";

import { useTranslation } from "react-i18next";
import type { SocialVideoEvent } from "@/lib/api-client";
import { formatVideoTime } from "./video-dates";

/** Events as a video shows them: title, venue and start. */
export function EventList({ events }: { events: SocialVideoEvent[] }) {
  const { i18n } = useTranslation();
  return (
    <ul className="flex flex-col gap-1">
      {events.map((event) => (
        <li key={event.id}>
          <span className="font-medium">{event.title}</span>
          <span className="text-muted-foreground">
            {" · "}
            {event.venue} · {formatVideoTime(event.startsAt, i18n.language)}
          </span>
        </li>
      ))}
    </ul>
  );
}
