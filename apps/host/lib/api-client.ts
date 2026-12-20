/**
 * API Client - Centralized API calls for cleaner code organization
 * All database operations go through /api routes instead of direct Supabase calls
 */

import type { Venue, Event } from "./types/database";

// ============================================
// VENUES
// ============================================

export async function getVenues(hostId?: string): Promise<Venue[]> {
  const params = hostId ? `?host_id=${hostId}` : "";
  const response = await fetch(`/api/venues${params}`);
  if (!response.ok) throw new Error("Failed to fetch venues");
  return response.json();
}

export async function createVenue(
  venue: Omit<Venue, "id" | "created_at" | "updated_at">,
  imageFile?: File,
): Promise<Venue> {
  let response: Response;

  if (imageFile) {
    // Send as FormData with image
    const formData = new FormData();
    formData.append("host_id", venue.host_id);
    formData.append("name", venue.name);
    formData.append("venue_type", venue.venue_type);
    formData.append("latitude", venue.latitude.toString());
    formData.append("longitude", venue.longitude.toString());
    formData.append("address", venue.address);
    formData.append("capacity", (venue.capacity ?? 0).toString());
    if (venue.description) formData.append("description", venue.description);
    formData.append("picture", imageFile);

    response = await fetch("/api/venues", {
      method: "POST",
      body: formData,
    });
  } else {
    // Send as JSON (no image)
    response = await fetch("/api/venues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(venue),
    });
  }

  if (!response.ok) throw new Error("Failed to create venue");
  return response.json();
}

export async function updateVenue(
  venueId: string,
  updates: Partial<Venue>,
  imageFile?: File,
): Promise<Venue> {
  let response: Response;

  if (imageFile) {
    // Send as FormData with image
    const formData = new FormData();

    // Add all update fields to FormData
    Object.entries(updates).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        if (typeof value === "object" && !Array.isArray(value)) {
          formData.append(key, JSON.stringify(value));
        } else {
          formData.append(key, value.toString());
        }
      }
    });

    formData.append("picture", imageFile);

    response = await fetch(`/api/venues/${venueId}`, {
      method: "PATCH",
      body: formData,
    });
  } else {
    // Send as JSON (no image)
    response = await fetch(`/api/venues/${venueId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
  }

  if (!response.ok) throw new Error("Failed to update venue");
  return response.json();
}

export async function deleteVenue(venueId: string): Promise<void> {
  const response = await fetch(`/api/venues/${venueId}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error("Failed to delete venue");
}

export async function getVenueContact(venueId: string): Promise<unknown> {
  const response = await fetch(`/api/venues/${venueId}/contact`);
  if (!response.ok) throw new Error("Failed to fetch venue contact");
  return response.json();
}

export async function upsertVenueContact(
  venueId: string,
  contact: {
    phone_number: string;
    is_phone: boolean;
    is_viber: boolean;
    is_sms: boolean;
    is_whatsapp: boolean;
    instagram_handle: string | null;
    is_instagram: boolean;
  },
): Promise<unknown> {
  const response = await fetch(`/api/venues/${venueId}/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(contact),
  });
  if (!response.ok) throw new Error("Failed to save venue contact");
  return response.json();
}

export async function deleteVenueContact(venueId: string): Promise<void> {
  const response = await fetch(`/api/venues/${venueId}/contact`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error("Failed to delete venue contact");
}

export async function importContactFromInstagram(
  venueId: string,
  instagramHandle: string,
): Promise<{
  phone_number: string;
  is_phone: boolean;
  is_viber: boolean;
  is_sms: boolean;
  is_whatsapp: boolean;
  instagram_handle: string | null;
  is_instagram: boolean;
}> {
  const response = await fetch(
    `/api/venues/${venueId}/contact/import-from-instagram`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instagram_handle: instagramHandle }),
    },
  );
  if (!response.ok) throw new Error("Failed to import contact from Instagram");
  return response.json();
}

export async function refreshVenueInstagramPicture(
  venueId: string,
): Promise<Venue> {
  const response = await fetch(
    `/api/venues/${venueId}/refresh-instagram-picture`,
    { method: "POST" },
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message ??
        "Failed to refresh Instagram picture",
    );
  }
  return response.json();
}

// ============================================
// EVENTS
// ============================================

export async function getEvents(
  venueId?: string,
  status?: string,
): Promise<Event[]> {
  const params = new URLSearchParams();
  if (venueId) params.set("venue_id", venueId.toString());
  if (status) params.set("status", status);
  const query = params.toString() ? `?${params.toString()}` : "";

  const response = await fetch(`/api/events${query}`);
  if (!response.ok) throw new Error("Failed to fetch events");
  return response.json();
}

export async function createEvent(
  event: Omit<Event, "id" | "created_at" | "updated_at">,
  imageFile?: File,
): Promise<Event> {
  let response: Response;

  if (imageFile) {
    // Send as FormData with image
    const formData = new FormData();
    formData.append("venue_id", event.venue_id.toString());
    formData.append("title", event.title);
    formData.append("description", event.description);
    formData.append("start_date_time", event.start_date_time);
    formData.append("end_date_time", event.end_date_time);
    formData.append("tags", JSON.stringify(event.tags));
    formData.append("status", event.status);
    formData.append("picture", imageFile);

    response = await fetch("/api/events", {
      method: "POST",
      body: formData,
    });
  } else {
    // Send as JSON (no image)
    response = await fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
  }

  if (!response.ok) throw new Error("Failed to create event");
  return response.json();
}

export async function updateEvent(
  eventId: string,
  updates: Partial<Event>,
  imageFile?: File,
): Promise<Event> {
  let response: Response;

  if (imageFile) {
    // Send as FormData with image
    const formData = new FormData();

    // Add all update fields to FormData
    Object.entries(updates).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        if (Array.isArray(value)) {
          formData.append(key, JSON.stringify(value));
        } else if (typeof value === "object") {
          formData.append(key, JSON.stringify(value));
        } else {
          formData.append(key, value.toString());
        }
      }
    });

    formData.append("picture", imageFile);

    response = await fetch(`/api/events/${eventId}`, {
      method: "PATCH",
      body: formData,
    });
  } else {
    // Send as JSON (no image)
    response = await fetch(`/api/events/${eventId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
  }

  if (!response.ok) throw new Error("Failed to update event");
  return response.json();
}

export async function deleteEvent(eventId: string): Promise<void> {
  const response = await fetch(`/api/events/${eventId}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error("Failed to delete event");
}

/**
 * An upcoming event at any venue: from the admins' list
 * (GET /venue-capacity/upcoming-events) or the public feed.
 */
export interface FeedEvent {
  id: string;
  title: string;
  venue_id: string;
  /** UTC, without an offset (a timestamp without time zone). */
  start_date_time: string;
}

/** Every venue's active events from now until `days` from now. */
export async function getUpcomingEvents(days: number): Promise<FeedEvent[]> {
  // Admins read every venue's, also those the venue capacity filter keeps
  // out of the public feed; the feed is the fallback until the API has the
  // route.
  const all = await fetch(`/api/venue-capacity/upcoming-events?days=${days}`);
  if (all.ok) return (await all.json()) as FeedEvent[];

  // The range bounds are UTC without an offset, as the API takes them.
  const bound = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  const now = Date.now();
  const params = new URLSearchParams({
    date_start: bound(now),
    date_end: bound(now + days * 24 * 60 * 60 * 1000),
  });
  const response = await fetch(`/api/events/active?${params}`);
  if (!response.ok) throw new Error("Failed to fetch events");
  // No events at all come back as an empty list.
  const feed = (await response.json()) as { events?: FeedEvent[] } | [];
  return Array.isArray(feed) ? [] : (feed.events ?? []);
}

// ============================================
// GUEST REPORTS (Tulum admins only)
// ============================================

export type GuestReportStatus =
  | "pending"
  | "in_review"
  | "resolved"
  | "rejected";

/** A guest's report of another guest, as GET /reports/guests sends it. */
export interface GuestReport {
  id: string;
  status: GuestReportStatus;
  reason:
    | "harassment"
    | "inappropriate"
    | "fake_profile"
    | "spam"
    | "underage"
    | "unsafe_meeting"
    | "other";
  source: "profile" | "chat";
  details: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  match_id: number | null;
  reporter: { user_id: string; name: string | null } | null;
  reported: {
    user_id: string;
    name: string | null;
    photos: string[];
    bio: string | null;
    /** Every report of this guest so far, this one included. */
    report_count: number;
  } | null;
  event: {
    id: string;
    title: string | null;
    start_date_time: string | null;
  } | null;
  /** A report from a chat: up to its last 50 messages, oldest first. */
  messages:
    | {
        from: "reporter" | "reported" | "other";
        message: string;
        sent_at: string;
      }[]
    | null;
}

/** The API refused: the signed-in user isn't a Tulum admin. */
export class AdminOnlyError extends Error {
  name = "AdminOnlyError";
}

export async function getGuestReports(
  status?: GuestReportStatus,
): Promise<GuestReport[]> {
  const params = status ? `?status=${status}` : "";
  const response = await fetch(`/api/reports/guests${params}`);
  if (response.status === 403) throw new AdminOnlyError("Admins only");
  if (!response.ok) throw new Error("Failed to fetch guest reports");
  return response.json();
}

/** Reports waiting for a review; null for anyone who isn't an admin. */
export async function getGuestReportsSummary(): Promise<{
  pending: number;
} | null> {
  const response = await fetch("/api/reports/guests/summary");
  if (!response.ok) return null;
  return response.json();
}

export async function updateGuestReportStatus(
  id: string,
  status: GuestReportStatus,
): Promise<{ id: string; status: GuestReportStatus; reviewed_at: string }> {
  const response = await fetch(`/api/reports/guests/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) throw new Error("Failed to update the report");
  return response.json();
}

// ============================================
// SOCIAL VIDEOS (Tulum admins only)
// ============================================

export type SocialVideoPlatform = "instagram" | "tiktok";

/** The daily reel, which the API publishes, or a TikTok video made here. */
export type SocialVideoKind = "reel" | "tiktok";

export type SocialVideoTheme =
  | "week"
  | "culture"
  | "food"
  | "bars"
  | "clubs"
  | "tonight";

export type SocialVideoPublicationStatus =
  | "awaiting_approval"
  | "ready"
  | "publishing"
  | "processing"
  | "published"
  | "failed"
  | "unknown"
  | "manual"
  | "abandoned";

/** An event a video shows, as it was when the video was made. */
export interface SocialVideoEvent {
  id: string;
  title: string;
  venue: string;
  startsAt: string;
}

/** A video's track, or why it has none. */
export interface SocialVideoMusic {
  /** "instagram": a track from Instagram's library, which Instagram adds
   * when it publishes the reel (the file itself is silent); "library" and
   * "default": the file carries the track. */
  source: "instagram" | "library" | "default" | "none";
  title?: string;
  artist?: string;
  license?: string;
  /** Why the video is silent. */
  reason?: string;
  /** For the TikTok post made by hand: which sound to pick in the app. */
  tiktokHint?: string;
  instagram?: SocialVideoInstagramTrack;
}

/** The track from Instagram's library a reel goes out with. */
export interface SocialVideoInstagramTrack {
  audioId: string;
  coverUrl: string | null;
  /** Instagram's preview of the track; it lasts about a day and a half. */
  previewUrl: string | null;
  durationSeconds: number | null;
  /** The search that found it, or "trending". */
  query: string;
  trending: boolean;
  pickedAt: string;
  /** Why Instagram refused it; the reel then went out without it. */
  dropped?: string;
  /** What Instagram says the published reel plays: MUSIC or ORIGINAL_SOUND. */
  publishedAudio?: string | null;
}

/** Where a video goes: one per platform. */
export interface SocialVideoPublication {
  id: string;
  platform: SocialVideoPlatform;
  /** "manual": an admin posts it and confirms it here (TikTok). */
  mode: "api" | "manual";
  status: SocialVideoPublicationStatus;
  caption: string | null;
  /** The earliest time it goes out. */
  publishAfter: string;
  permalink: string | null;
  attempts: number;
  error: string | null;
  nextAttemptAt: string | null;
}

/** A daily reel or a TikTok video made here, as GET /social-videos sends it. */
export interface SocialVideo {
  id: string;
  kind: SocialVideoKind;
  /** The Belgrade day it is for, YYYY-MM-DD. */
  date: string;
  theme: SocialVideoTheme;
  template: string;
  /** The intro's title; missing until the video is rendered. */
  title?: string;
  renderStatus: "pending" | "rendering" | "rendered" | "failed" | "abandoned";
  renderError: string | null;
  attempts: number;
  durationSeconds: number | null;
  /** The files, until every platform is done with them. */
  videoUrl: string | null;
  coverUrl: string | null;
  cleanupStatus: "retained" | "pending" | "cleaned_up" | "failed";
  events: SocialVideoEvent[];
  music: SocialVideoMusic | null;
  publications: SocialVideoPublication[];
}

/** GET /social-videos/plan: the settings, what is set up, today's plan. */
export interface SocialVideoPlan {
  settings: {
    enabled: boolean;
    dryRun: boolean;
    instagram: boolean;
    requireApproval: boolean;
    instagramMusic: boolean;
    generateAt: string;
    publishAt: string;
  };
  /** Whether Instagram's music library answers; null while it's off. */
  instagramMusic: {
    available: boolean;
    checkedAt: string;
    trending: { title: string; artist: string | null }[];
    error?: string;
  } | null;
  /** Settings the API couldn't read, so it uses their defaults. */
  warnings: string[];
  configured: { r2: boolean; instagram: boolean; history: boolean };
  today: { date: string; theme: SocialVideoTheme | null };
  eligibleEvents: SocialVideoEvent[];
  /** What R2 holds: null without R2, a message when it couldn't be listed. */
  assets:
    | { mascots: string[]; tracks: string[]; invalid: string[] }
    | string
    | null;
  /** Why the history can't be read: its migration isn't applied. */
  error?: string;
}

/** What the dashboard renders: a preview of the reel, or a TikTok video. */
export type SocialVideoRenderKind = "preview" | "tiktok";

/**
 * The latest preview or TikTok video, which the API renders in the
 * background and keeps while its files exist: rendering, or what came of it.
 */
export interface SocialVideoRender {
  kind: SocialVideoRenderKind;
  status: "rendering" | "rendered" | "too-few-events" | "failed";
  /** A TikTok video's row, listed with the other videos. */
  videoId: string | null;
  theme: SocialVideoTheme;
  startedAt: string;
  finishedAt: string | null;
  /** While rendering: Chrome's download (the first render after an API
   * deploy), the bundle or the frames, and how far it is (0 to 1). */
  stage: "browser" | "bundle" | "render" | null;
  progress: number | null;
  eligible: number | null;
  picked: number | null;
  error: string | null;
  video: {
    title: string;
    durationSeconds: number;
    videoUrl: string;
    coverUrl: string;
    events: SocialVideoEvent[];
    music: SocialVideoMusic | null;
    captions: Record<SocialVideoPlatform, string>;
  } | null;
}

/** Asking for a render answers at once; the render goes on behind. */
export type SocialVideoRenderStart =
  | { outcome: "started"; render: SocialVideoRender }
  | { outcome: "in-progress" }
  | { outcome: "failed"; error: string };

export type SocialVideoAction = "approve" | "confirm" | "abandon" | "retry";

/** The videos API refused or failed; `status` is the HTTP status. */
export class SocialVideosError extends Error {
  name = "SocialVideosError";
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function socialVideosRequest<T>(
  path: string,
  method: "GET" | "POST" = "GET",
): Promise<T> {
  const response = await fetch(`/api/social-videos${path}`, { method });
  if (response.status === 403) throw new AdminOnlyError("Admins only");
  if (!response.ok) {
    // The API's errors say what went wrong ("No video …"); a timeout doesn't.
    const body = (await response.json().catch(() => null)) as {
      message?: unknown;
    } | null;
    throw new SocialVideosError(
      typeof body?.message === "string" ? body.message : response.statusText,
      response.status,
    );
  }
  return response.json();
}

export function getSocialVideoPlan(): Promise<SocialVideoPlan> {
  return socialVideosRequest("/plan");
}

/** The last month's videos, newest first. */
export function getSocialVideos(): Promise<SocialVideo[]> {
  return socialVideosRequest("");
}

/**
 * Starts a render: a preview of the reel (nothing is recorded or
 * published), or a TikTok video to post by hand (listed with the videos).
 */
export function startSocialVideoRender(
  kind: SocialVideoRenderKind,
  theme: SocialVideoTheme,
): Promise<SocialVideoRenderStart> {
  return socialVideosRequest(
    kind === "tiktok" ? `/tiktok?theme=${theme}` : `/generate?theme=${theme}`,
    "POST",
  );
}

/** The latest preview or TikTok video, rendering or done; null before the first. */
export async function getSocialVideoRender(
  kind: SocialVideoRenderKind,
): Promise<SocialVideoRender | null> {
  if (kind === "tiktok") {
    const { render } = await socialVideosRequest<{
      render: SocialVideoRender | null;
    }>("/tiktok");
    return render;
  }
  const { preview } = await socialVideosRequest<{
    preview: SocialVideoRender | null;
  }>("/preview");
  return preview;
}

/** An admin's step on a video; the answer is the video as it is now. */
export function actOnSocialVideo(
  id: string,
  action: SocialVideoAction,
  options: { platform?: SocialVideoPlatform; permalink?: string } = {},
): Promise<SocialVideo> {
  const params = new URLSearchParams();
  if (options.platform) params.set("platform", options.platform);
  if (options.permalink) params.set("permalink", options.permalink);
  const query = params.toString();
  return socialVideosRequest(
    `/${id}/${action}${query ? `?${query}` : ""}`,
    "POST",
  );
}

// ============================================
// VENUE CAPACITY (Tulum admins only)
// ============================================

/** Smallest first: the filter compares categories in this order. */
export const VENUE_CAPACITY_ORDER = ["XS", "S", "M", "L", "XL", "XXL"] as const;

export type VenueCapacityCategory = (typeof VENUE_CAPACITY_ORDER)[number];

export type VenueCapacity = VenueCapacityCategory | "UNKNOWN";

export const CAPACITY_CONFIDENCES = [
  "HIGH",
  "MEDIUM",
  "LOW",
  "UNKNOWN",
] as const;

export type CapacityConfidence = (typeof CAPACITY_CONFIDENCES)[number];

export type CapacityStatus =
  | "unresearched"
  | "estimated"
  | "needs_review"
  | "manual";

export interface VenueCapacityFilter {
  enabled: boolean;
  minimumCapacity: VenueCapacityCategory;
  includeUnknownCapacity: boolean;
}

/** One piece of a venue's evidence (venues.capacity_evidence). */
export interface CapacityEvidenceItem {
  source?: string;
  kind?: string;
  min?: number;
  max?: number;
  url?: string | null;
  summary?: string;
  /** manual_override or released, for an admin's change. */
  type?: string;
  at?: string;
}

export interface VenueCapacityRow {
  id: string;
  name: string;
  venue_type: string;
  address: string;
  scraper: string | null;
  capacity_category: VenueCapacity;
  capacity_estimate_min: number | null;
  capacity_estimate_max: number | null;
  capacity_verified: number | null;
  capacity_confidence: CapacityConfidence;
  capacity_status: CapacityStatus;
  capacity_evidence: CapacityEvidenceItem[];
  capacity_sources: string[];
  capacity_notes: string | null;
  capacity_analyzed_at: string | null;
  instagram_handle: string | null;
  upcoming_events: number;
}

/** Venues with upcoming events, and their events, a minimum would show. */
export interface CapacityVisibility {
  venues: number;
  events: number;
}

export interface VenueCapacitySummary {
  filter: VenueCapacityFilter;
  shownNow: CapacityVisibility;
  totals: {
    venues: number;
    venuesWithUpcomingEvents: number;
    upcomingEvents: number;
  };
  categories: Record<VenueCapacity, number>;
  categoriesWithUpcomingEvents: Record<VenueCapacity, number>;
  statuses: Record<CapacityStatus, number>;
  thresholds: {
    minimumCapacity: VenueCapacityCategory;
    withoutUnknown: CapacityVisibility;
    withUnknown: CapacityVisibility;
  }[];
}

export interface VenueCapacityUpdate {
  capacity_category: VenueCapacity;
  capacity_confidence: CapacityConfidence;
  capacity_estimate_min: number | null;
  capacity_estimate_max: number | null;
  capacity_verified: number | null;
  capacity_notes: string | null;
  capacity_sources: string[];
  /** manual keeps research away; needs_review hands the venue back. */
  capacity_status: "manual" | "needs_review";
}

/**
 * Why the capacity routes refused: not an admin (403), or the API's
 * database lacks the venue capacity migration (503).
 */
export class VenueCapacityError extends Error {
  constructor(readonly status: number) {
    super(`Venue capacity request failed: ${status}`);
  }
}

async function venueCapacityRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`/api/venue-capacity${path}`, init);
  if (!response.ok) throw new VenueCapacityError(response.status);
  return response.json() as Promise<T>;
}

export function getVenueCapacitySummary() {
  return venueCapacityRequest<VenueCapacitySummary>("/summary");
}

export function getVenueCapacities() {
  return venueCapacityRequest<VenueCapacityRow[]>("/venues");
}

export function saveVenueCapacityFilter(filter: VenueCapacityFilter) {
  return venueCapacityRequest<VenueCapacityFilter>("/filter", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(filter),
  });
}

export function overrideVenueCapacity(id: string, update: VenueCapacityUpdate) {
  return venueCapacityRequest<Partial<VenueCapacityRow>>(`/venues/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  });
}
