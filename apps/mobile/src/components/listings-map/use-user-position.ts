import { haversineMeters } from "@/lib/geo";
import { getCurrentPosition } from "@/lib/current-position";
import type { EventSummary } from "@/types/event";
import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

export type UserPosition = { lat: number; lng: number };

// The guest's dot on the web map; the native map page (leaflet-page-script)
// draws the same one.
export const USER_DOT_SIZE = 28;
export const USER_DOT_HTML =
  '<div style="width:28px;height:28px;border-radius:50%;background:rgba(59,130,246,0.25);display:flex;align-items:center;justify-content:center">' +
  '<div style="width:14px;height:14px;box-sizing:border-box;border-radius:50%;background:#3b82f6;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.3)"></div>' +
  "</div>";

/** The index of the listed event closest to the position, or null. */
export function nearestEventIndex(
  events: EventSummary[],
  position: UserPosition,
): number | null {
  let best: number | null = null;
  let bestMeters = Infinity;
  events.forEach((event, index) => {
    const lat = event.location?.latitude;
    const lng = event.location?.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const meters = haversineMeters(position.lat, position.lng, lat, lng);
    if (meters < bestMeters) {
      bestMeters = meters;
      best = index;
    }
  });
  return best;
}

/**
 * The guest's position for the Home map. It follows the device once the
 * location is allowed, which the map never asks for on its own: the nearby
 * prompt and the map's locate button do. locate() asks when needed and
 * resolves with a fresh position, or null when it is refused or unavailable.
 */
export function useUserPosition() {
  const [position, setPosition] = useState<UserPosition | null>(null);
  const [locating, setLocating] = useState(false);
  const watchRef = useRef<Location.LocationSubscription | null>(null);
  const positionRef = useRef<UserPosition | null>(null);
  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  const startWatching = useCallback(async () => {
    if (watchRef.current) return;
    const subscription = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
      ({ coords }) =>
        setPosition({ lat: coords.latitude, lng: coords.longitude }),
    );
    // Focus may have been lost, or a second call won, while it started.
    if (watchRef.current) subscription.remove();
    else watchRef.current = subscription;
  }, []);

  // Each time the map gains focus, so a location allowed elsewhere (the
  // nearby prompt) shows here too.
  useFocusEffect(
    useCallback(() => {
      Location.getForegroundPermissionsAsync()
        .then(({ status }) => {
          if (status === Location.PermissionStatus.GRANTED) {
            return startWatching();
          }
        })
        .catch(() => {});
    }, [startWatching]),
  );

  useEffect(
    () => () => {
      watchRef.current?.remove();
      watchRef.current = null;
    },
    [],
  );

  const locate = useCallback(async (): Promise<UserPosition | null> => {
    // The watch keeps it current. A new read can wait a long time for a
    // fix while a watch runs (Chrome answered none at all).
    if (watchRef.current && positionRef.current) return positionRef.current;
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) return null;
      const { coords } = await getCurrentPosition({
        accuracy: Location.Accuracy.Balanced,
      });
      const next = { lat: coords.latitude, lng: coords.longitude };
      setPosition(next);
      void startWatching().catch(() => {});
      return next;
    } catch {
      return null;
    } finally {
      setLocating(false);
    }
  }, [startWatching]);

  return { position, locating, locate };
}
