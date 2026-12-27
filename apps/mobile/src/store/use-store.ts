import { fetchActiveEvents, type FetchActiveEventsParams } from "@/lib/api";
import {
  createDefaultDateRange,
  getDateRangeBounds,
  isInDateRange,
} from "@/lib/date-range";
import { readGuestMode, saveGuestMode } from "@/lib/guest-mode";
import { readSignedOutLanguage } from "@/lib/signed-out-language";
import { EventPin, EventSummary } from "@/types/event";
import { Filter } from "@/types/filter";
import { Settings } from "@/types/settings";
import { SignInPromptRequest } from "@/types/sign-in-prompt";
import { Ticket } from "@/types/ticket";
import { User } from "@/types/user";
import { create, type StoreApi, type UseBoundStore } from "zustand";

interface SwipeableCandidate {
  user_id: string;
  event_id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  gender: "male" | "female" | "other" | null;
  picture_urls: string[];
  age: number;
  interests: string[];
  bio?: string | null;
  liked_by_me?: boolean;
}

interface SwipeableCandidatesCacheEntry {
  eventTitle: string;
  candidates: SwipeableCandidate[];
}

// 2) Define the shape of your entire store
interface MyStore {
  user: User | null;
  settings: Settings;
  inboxUnreadCount: number;
  /** Goes up when the API says the inbox changed; the inbox reloads then. */
  inboxVersion: number;
  events?: EventSummary[];
  filteredEvents?: EventSummary[];
  pins?: EventPin[];
  filteredPins?: EventPin[];
  tickets?: Ticket[];
  selectedEventId?: string | null;
  swipeableCandidatesByEvent: Record<string, SwipeableCandidatesCacheEntry>;
  filter: Filter;
  /**
   * The API's Disable Capacity flag (GET /config): while it is on, the app
   * leaves venue capacity out. On until the API says otherwise.
   */
  capacityDisabled: boolean;
  /**
   * The guest chose to look around without an account (lib/guest-mode);
   * it counts only while they are signed out.
   */
  guestMode: boolean;
  /** The sign-in prompt a signed-out guest's tap opened, or null. */
  signInPrompt: SignInPromptRequest | null;

  // Actions (methods) to mutate the state
  setUser: (user: User | null) => void;
  setSettings: (settings: Settings) => void;
  setInboxUnreadCount: (count: number) => void;
  bumpInboxVersion: () => void;
  setTickets: (tickets: Ticket[]) => void;
  setSelectedEventId: (id: string | null) => void;
  setSwipeableCandidatesForEvent: (
    eventId: string,
    eventTitle: string,
    candidates: SwipeableCandidate[],
  ) => void;
  getSwipeableCandidatesForEvent: (
    eventId: string,
  ) => SwipeableCandidatesCacheEntry | null;
  clearSwipeableCandidatesForEvent: (eventId: string) => void;
  setFilter: (filter: Filter) => void;
  getFilter: () => Filter;
  applyEventsFilter: () => void;
  resetEventsFilter: () => void;
  /**
   * Loads the events list: the city's feed, or with a filter the list it
   * asks for. An answer that comes after a newer load's is dropped.
   */
  loadEvents: (params?: FetchActiveEventsParams) => Promise<void>;
  refreshEvents: (token?: string) => Promise<void>;
  updateEventFavorite: (eventId: string, isFavorite: boolean) => void;
  updateEventAttendance: (eventId: string, isAttending: boolean) => void;
  addTicket: (ticket: Ticket) => void;
  removeTicketByEventId: (eventId: string) => void;
  setCapacityDisabled: (capacityDisabled: boolean) => void;
  setGuestMode: (guestMode: boolean) => void;
  openSignInPrompt: (request: SignInPromptRequest) => void;
  closeSignInPrompt: () => void;
}

// The events list's loads, numbered as they start, and the newest one whose
// answer the list shows. An older load that answers later is dropped: when a
// guest signed in after scanning a venue's sticker, the city's feed
// (hooks/use-store-setup) could answer after the venue's month
// (hooks/use-venue-focus), asked for after it, and replace it.
let eventsLoadsStarted = 0;
let eventsLoadShown = 0;

// 3) Create the Zustand store. Its type is written out: the actions read
// useStore.getState(), and TypeScript can't infer a type through that loop,
// so the store and every selector's state were `any`.
const useStore: UseBoundStore<StoreApi<MyStore>> = create<MyStore>((set) => ({
  // Initial state
  user: null,
  settings: {
    language: readSignedOutLanguage() ?? "RS",
    theme: "dark",
    notificationsEnabled: true,
  },
  inboxUnreadCount: 0,
  inboxVersion: 0,
  events: [],
  filteredEvents: [],
  pins: [],
  filteredPins: [],
  tickets: [],
  selectedEventId: null,
  swipeableCandidatesByEvent: {},
  filter: {
    title: "",
    tags: [],
    venueType: [],
    dateRange: createDefaultDateRange(),
    guestsLimit: null,
    isOnlyFavorite: false,
    venue: null,
    priceRange: {
      min: null,
      max: null,
    },
    capacityRange: {
      min: null,
      max: null,
    },
    // location: {
    //   latitude: null,
    //   longitude: null,
    //   radius: null, // in kilometers
    // },
  },
  capacityDisabled: true,
  guestMode: readGuestMode(),
  signInPrompt: null,

  // Action implementations
  setUser: (user: User | null) => set({ user }),
  setSettings: (settings: Settings) => set({ settings }),
  setInboxUnreadCount: (count: number) =>
    set({ inboxUnreadCount: Math.max(0, count) }),
  bumpInboxVersion: () =>
    set((state) => ({ inboxVersion: state.inboxVersion + 1 })),
  setTickets: (tickets: Ticket[]) => set({ tickets }),
  setSelectedEventId: (id: string | null) => set({ selectedEventId: id }),
  setSwipeableCandidatesForEvent: (
    eventId: string,
    eventTitle: string,
    candidates: SwipeableCandidate[],
  ) =>
    set((s) => ({
      swipeableCandidatesByEvent: {
        ...s.swipeableCandidatesByEvent,
        [eventId]: {
          eventTitle,
          candidates,
        },
      },
    })),
  getSwipeableCandidatesForEvent: (eventId: string) =>
    useStore.getState().swipeableCandidatesByEvent[eventId] ?? null,
  clearSwipeableCandidatesForEvent: (eventId: string) =>
    set((s) => {
      const next = { ...s.swipeableCandidatesByEvent };
      delete next[eventId];
      return { swipeableCandidatesByEvent: next };
    }),
  setFilter: (filter: Filter) => set({ filter }),
  getFilter: (): Filter => useStore.getState().filter,

  applyEventsFilter() {
    const { events = [], pins = [], filter } = useStore.getState();
    const {
      title,
      tags = [],
      dateRange = { start: null, end: null },
      guestsLimit,
      isOnlyFavorite,
      venue,
    } = filter;

    // Detect if any filter is actually active; if not, pass all events through.
    const isActive =
      Boolean(title?.trim()) ||
      (tags?.length ?? 0) > 0 ||
      !!dateRange.start ||
      !!dateRange.end ||
      typeof guestsLimit === "number" ||
      !!isOnlyFavorite ||
      !!venue;

    if (!isActive) {
      set({ filteredEvents: events, filteredPins: pins });
      return;
    }

    // Pre-normalize filter inputs
    const q = title?.trim().toLowerCase() ?? "";
    const tagSet = new Set((tags ?? []).map((t) => t.toLowerCase()));

    const dateBounds = getDateRangeBounds(dateRange);
    const now = new Date();

    const filtered = events.filter((event) => {
      // A venue sticker's venue (app/v/[id])
      if (venue && event.venueId !== venue.id) return false;

      // Search match (case-insensitive, substring) across event title + venue fields
      const titleText = (event.title ?? "").toLowerCase();
      const venueText = (event.venueName ?? "").toLowerCase();
      const addressText = (
        event.address ??
        event.location?.address ??
        ""
      ).toLowerCase();
      const tagsText = (event.tags ?? []).map((tag) => tag.toLowerCase());
      const searchOk = q
        ? titleText.includes(q) ||
          venueText.includes(q) ||
          addressText.includes(q) ||
          tagsText.some((tag) => tag.includes(q))
        : true;
      if (!searchOk) return false;

      // Tags overlap (case-insensitive)
      if (tagSet.size) {
        const eventTags = (event.tags ?? []).map((t: string) =>
          t.toLowerCase(),
        );
        const hasOverlap = eventTags.some((t) => tagSet.has(t));
        if (!hasOverlap) return false;
      }

      // Date range (the same rule as the API; live events stay listed)
      if (!isInDateRange(event.date, dateBounds, now)) return false;

      // Guests limit (by guestCount)
      if (typeof guestsLimit === "number") {
        if (event.guestCount > guestsLimit) return false;
      }

      // Only favorites
      if (isOnlyFavorite && !event.isFavorite) return false;

      return true;
    });
    const filteredVenueIds = new Set(
      filtered
        .map((event) => event.venueId)
        .filter((venueId): venueId is string => Boolean(venueId)),
    );
    const filteredPins = pins.filter((pin) =>
      filteredVenueIds.has(pin.venueId),
    );

    set({ filteredEvents: filtered, filteredPins });
  },

  resetEventsFilter() {
    const { events, pins } = useStore.getState();
    set({
      filter: {
        title: "",
        tags: [],
        venueType: [],
        dateRange: createDefaultDateRange(),
        guestsLimit: null,
        isOnlyFavorite: false,
        venue: null,
        priceRange: {
          min: null,
          max: null,
        },
        capacityRange: {
          min: null,
          max: null,
        },
      },
    });
    set({ filteredEvents: events, filteredPins: pins });
  },

  async loadEvents(params?: FetchActiveEventsParams) {
    const load = ++eventsLoadsStarted;
    const fresh = await fetchActiveEvents(params);
    if (load < eventsLoadShown) return;
    eventsLoadShown = load;
    set({ events: fresh.events, pins: fresh.pins });
    // The API applies the sheet's filters but not the search text or the tag
    // chip, so filter the new list here, with the filter as it is now.
    useStore.getState().applyEventsFilter();
  },

  async refreshEvents(token?: string) {
    const { filter, loadEvents } = useStore.getState();
    await loadEvents({ filter, token });
  },

  updateEventFavorite(eventId: string, isFavorite: boolean) {
    const patch = (list: EventSummary[] = []) =>
      list.map((e) => (e.id === eventId ? { ...e, isFavorite } : e));
    set((s) => ({
      events: patch(s.events),
      filteredEvents: patch(s.filteredEvents),
    }));
  },

  /**
   * Moves the event's going count by one when you start or stop attending it.
   * Call it once per change: replacing your ticket, or adding one the server
   * already counts, leaves the count as it is. Map pins count events per
   * venue, not guests, so they don't change.
   */
  updateEventAttendance(eventId: string, isAttending: boolean) {
    const patch = (list: EventSummary[] = []) =>
      list.map((e) =>
        e.id === eventId
          ? {
              ...e,
              isAttending,
              guestCount:
                typeof e.guestCount === "number"
                  ? Math.max(0, e.guestCount + (isAttending ? 1 : -1))
                  : e.guestCount,
            }
          : e,
      );

    set((s) => ({
      events: patch(s.events),
      filteredEvents: patch(s.filteredEvents),
    }));
  },

  // Only the list of your tickets; the going count is updateEventAttendance's.
  addTicket(ticket: Ticket) {
    set((s) => ({
      tickets: [
        ticket,
        ...(s.tickets ?? []).filter((t) => t.event_id !== ticket.event_id),
      ],
    }));
  },

  removeTicketByEventId(eventId: string) {
    set((s) => ({
      tickets: (s.tickets ?? []).filter((t) => t.event_id !== eventId),
    }));
  },

  setCapacityDisabled: (capacityDisabled: boolean) => set({ capacityDisabled }),

  setGuestMode: (guestMode: boolean) => {
    saveGuestMode(guestMode);
    set({ guestMode });
  },
  openSignInPrompt: (request: SignInPromptRequest) =>
    set({ signInPrompt: request }),
  closeSignInPrompt: () => set({ signInPrompt: null }),
}));

export default useStore;
