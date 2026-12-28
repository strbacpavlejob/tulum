import { isSnoozed, snooze } from "@/components/nearby-event/nearby-snoozes";
import { fetchVenuesOnNow } from "@/lib/api";
import {
  arrivalCheckWanted,
  locationDeclinedLately,
  markArrivalChecked,
  rememberLocationDeclined,
} from "@/lib/arrival-entry";
import { savePendingJoin } from "@/lib/pending-join";
import type { VenueOnNow } from "@/types/event";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ARRIVAL_SOURCE,
  ON_NOW_TIMEOUT_MS,
  POSITION_GIVE_UP_MS,
  POSITION_MAX_AGE_MS,
  POSITION_TIMEOUT_MS,
  SILENT_REFUSAL_MS,
  venuesHere,
  venuesOnAt,
  type VenueHere,
} from "./arrival-model";

export type ArrivalState =
  /** Looking: the loading logo, so the welcome doesn't flash first. */
  | { step: "checking" }
  /**
   * The location isn't allowed yet and an event is on: "Enable location"
   * or "Continue without location". The browser's own prompt may be over
   * it; locating once it was allowed.
   */
  | { step: "ask"; locating: boolean }
  /** At one venue ("Are you at X?") or several ("Where are you?"). */
  | { step: "here"; venues: VenueHere[] }
  /**
   * The usual start: the welcome, or the app when signed in. joinEventId is
   * the event of the venue the guest picked, saved as a pending join.
   */
  | { step: "done"; joinEventId: string | null };

type Permission = PermissionState | "unknown";

const GEOLOCATION_PERMISSION_DENIED = 1;

/** The browser's word on the location, without asking for it. */
async function geolocationPermission(): Promise<Permission> {
  try {
    const status = await Promise.race([
      navigator.permissions.query({ name: "geolocation" }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("No answer")), 1000),
      ),
    ]);
    return status.state;
  } catch {
    // No Permissions API (older Safari), or it didn't answer.
    return "unknown";
  }
}

/**
 * A position from the browser, which asks for the location first if it
 * hasn't been allowed. Read here rather than with expo-location, to tell a
 * refusal from a timeout and to accept a fix from the last minute.
 */
function readPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("No geolocation"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: POSITION_TIMEOUT_MS,
      maximumAge: POSITION_MAX_AGE_MS,
    });
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Timed out")), ms),
    ),
  ]);
}

async function loadVenuesOnNow() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ON_NOW_TIMEOUT_MS);
  try {
    return await fetchVenuesOnNow(controller.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const DONE: ArrivalState = { step: "done", joinEventId: null };

/**
 * The arrival check: when the web app opens on its plain address, it looks
 * whether the guest is at a venue whose event is on, and offers to join it
 * before the welcome or the app. It asks for the location only while an
 * event is on, never again for a while after a refusal, and compares the
 * position with the venues here, on the phone. Without the location, an
 * event, a position in time or a venue here, the usual start follows.
 */
export function useArrivalCheck() {
  const [state, setState] = useState<ArrivalState>(() =>
    arrivalCheckWanted() ? { step: "checking" } : DONE,
  );
  const startedRef = useRef(false);
  // Set once the check has ended: answers that come later change nothing.
  const settledRef = useRef(state.step === "done");
  const onNowRef = useRef<{
    venues: VenueOnNow[];
    radiusM: number | null;
  } | null>(null);

  const finish = useCallback((joinEventId: string | null = null) => {
    if (settledRef.current) return;
    settledRef.current = true;
    markArrivalChecked();
    setState({ step: "done", joinEventId });
  }, []);

  const showVenuesAt = useCallback(
    ({ coords }: GeolocationPosition) => {
      if (settledRef.current) return;
      const onNow = onNowRef.current;
      const here = onNow
        ? venuesHere(venuesOnAt(onNow.venues, Date.now()), coords, onNow.radiusM)
        : [];
      if (here.length === 0) finish();
      else setState({ step: "here", venues: here });
    },
    [finish],
  );

  /** Asks the browser for the position: by itself, or from the button. */
  const requestPosition = useCallback(
    async (fromTap: boolean) => {
      const askedAt = Date.now();
      try {
        showVenuesAt(await readPosition());
      } catch (error) {
        if (settledRef.current) return;
        const refused =
          (error as GeolocationPositionError | null)?.code ===
          GEOLOCATION_PERMISSION_DENIED;
        // Refused at once without a tap: the browser asks only after one.
        // The screen stays, with its button.
        if (refused && !fromTap && Date.now() - askedAt < SILENT_REFUSAL_MS) {
          return;
        }
        if (refused) rememberLocationDeclined();
        finish();
      }
    },
    [finish, showVenuesAt],
  );

  useEffect(() => {
    if (state.step !== "checking" || startedRef.current) return;
    startedRef.current = true;

    void (async () => {
      const permission = await geolocationPermission();
      if (
        permission === "denied" ||
        (permission !== "granted" && locationDeclinedLately(Date.now()))
      ) {
        finish();
        return;
      }
      // Already allowed: the position is read while the venues load.
      const position =
        permission === "granted"
          ? withTimeout(readPosition(), POSITION_GIVE_UP_MS)
          : null;
      position?.catch(() => {});

      const onNow = await loadVenuesOnNow();
      const now = Date.now();
      const venues = onNow
        ? venuesOnAt(onNow.venues, now).filter(
            (venue) => !isSnoozed(venue.event.id, now),
          )
        : [];
      // Nothing on: no reason to ask for the location.
      if (!onNow || venues.length === 0) {
        finish();
        return;
      }
      onNowRef.current = { venues, radiusM: onNow.radiusM };

      if (position) {
        try {
          showVenuesAt(await position);
        } catch {
          finish();
        }
        return;
      }
      setState({ step: "ask", locating: false });
      void requestPosition(false);
    })();
  }, [state.step, finish, showVenuesAt, requestPosition]);

  // Allowed in the browser's prompt or its settings: the screen says it is
  // looking, and asks for a position again in case the first request was
  // refused before. Some in-app browsers never answer after that, so it
  // gives up in time.
  const asking = state.step === "ask";
  const locating = state.step === "ask" && state.locating;
  useEffect(() => {
    if (!asking) return;
    let status: PermissionStatus | null = null;
    let closed = false;
    const onChange = () => {
      if (status?.state !== "granted") return;
      setState((prev) =>
        prev.step === "ask" ? { step: "ask", locating: true } : prev,
      );
      void requestPosition(true);
    };
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((result) => {
        if (closed) return;
        status = result;
        result.addEventListener("change", onChange);
      })
      .catch(() => {});
    return () => {
      closed = true;
      status?.removeEventListener("change", onChange);
    };
  }, [asking, requestPosition]);
  useEffect(() => {
    if (!locating) return;
    const timer = setTimeout(() => finish(), POSITION_GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [locating, finish]);

  /** "Enable location": the browser asks, from this tap. */
  const enableLocation = useCallback(() => {
    void requestPosition(true);
  }, [requestPosition]);

  /** "Continue without location": not asked again for a while. */
  const continueWithoutLocation = useCallback(() => {
    rememberLocationDeclined();
    finish();
  }, [finish]);

  /**
   * The guest's venue: its event is kept through sign-in and onboarding
   * (lib/pending-join), and its page joins it and opens Matches.
   */
  const chooseVenue = useCallback(
    (venue: VenueHere) => {
      savePendingJoin(venue.event.id, ARRIVAL_SOURCE);
      finish(venue.event.id);
    },
    [finish],
  );

  /** "I'm somewhere else": these events aren't offered for a while. */
  const somewhereElse = useCallback(() => {
    if (state.step === "here") {
      snooze(...state.venues.map((venue) => venue.event.id));
    }
    finish();
  }, [state, finish]);

  return {
    state,
    enableLocation,
    continueWithoutLocation,
    chooseVenue,
    somewhereElse,
  };
}
