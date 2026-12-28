import { Platform } from "react-native";
import { getDateRangeBounds } from "@/lib/date-range";
import { addDays } from "date-fns";
import {
  Event,
  EventPin,
  EventSummary,
  VenueContact,
  VenueOnNow,
} from "@/types/event";
import { Filter } from "@/types/filter";
import type { VenueType } from "@/types/filter";
import { type GenderFilter, type GuestVisibility, User } from "@/types/user";

const TULUM_API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

interface ActiveEventVenueContact {
  id: string;
  phone_number: string;
  is_viber: boolean;
  is_phone: boolean;
  is_sms: boolean;
  is_whatsapp: boolean;
  is_instagram: boolean;
  instagram_handle: string | null;
}

/** Slim response shape from GET /events/active (list) */
interface ActiveEventSummaryResponse {
  id: string;
  venue_id?: string;
  name: string;
  picture: string | null;
  venue_name: string;
  address: string;
  latitude: number;
  longitude: number;
  date: string;
  tags: string[];
  isFavorite: boolean;
  guest_count: number;
}

interface ActiveEventPinResponse {
  id: string;
  venue_id: string;
  name: string;
  picture: string | null;
  venue_name: string;
  address: string;
  latitude: number;
  longitude: number;
  instances: number;
}

interface ActiveEventsResponse {
  events: ActiveEventSummaryResponse[];
  pins: ActiveEventPinResponse[];
}

/** Full response shape from GET /events/active/:id (detail) */
interface ActiveEventDetailResponse {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  description: string;
  picture: string | null;
  venue_name: string;
  venue_picture: string | null;
  date: string;
  /** Absent from APIs from before the QR event page. */
  end_date_time?: string | null;
  /** Everyone going. Absent from APIs from before the QR event page. */
  going_count?: number;
  tags: string[];
  isFavorite: boolean;
  isSeen: boolean;
  isAttending: boolean;
  requires_reservation: boolean;
  venue_contact: ActiveEventVenueContact | null;
}

/**
 * Event start and end times are stored in UTC. Older API versions send them
 * without an offset (2026-10-29T19:00:00), which new Date() and date-fns read
 * as local time, so this adds the "Z". Every event time from the API goes
 * through here, so all screens show the same local time.
 */
function normalizeApiTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const hasExplicitOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  return hasExplicitOffset ? value : `${value}Z`;
}

function mapActiveEventSummaryToEventSummary(
  item: ActiveEventSummaryResponse,
): EventSummary {
  return {
    id: item.id,
    venueId: item.venue_id,
    image: item.picture ?? "",
    title: item.name,
    venueName: item.venue_name,
    address: item.address,
    location: {
      latitude: item.latitude,
      longitude: item.longitude,
      address: item.address,
    },
    date: normalizeApiTimestamp(item.date) ?? item.date,
    tags: item.tags ?? [],
    isFavorite: item.isFavorite ?? false,
    guestCount: item.guest_count ?? 0,
  };
}

function mapActiveEventPinToEventPin(item: ActiveEventPinResponse): EventPin {
  return {
    id: item.id,
    venueId: item.venue_id,
    image: item.picture ?? "",
    title: item.name,
    venueName: item.venue_name,
    address: item.address,
    location: {
      latitude: item.latitude,
      longitude: item.longitude,
      address: item.address,
    },
    instances: item.instances ?? 1,
  };
}

function mapActiveEventDetailToEvent(item: ActiveEventDetailResponse): Event {
  return {
    id: item.id,
    image: item.picture ?? "",
    title: item.name,
    venueName: item.venue_name,
    address: item.address,
    location: {
      latitude: item.latitude,
      longitude: item.longitude,
      address: item.address,
    },
    date: normalizeApiTimestamp(item.date) ?? item.date,
    endDate: normalizeApiTimestamp(item.end_date_time),
    tags: item.tags ?? [],
    isFavorite: item.isFavorite ?? false,
    guestCount: item.going_count ?? 0,
    venue_picture: item.venue_picture,
    description: item.description ?? "",
    isSeen: item.isSeen ?? false,
    isAttending: item.isAttending ?? false,
    price: 0,
    requiresReservation: item.requires_reservation ?? false,
    venueContact: item.venue_contact
      ? ({
          id: item.venue_contact.id,
          phoneNumber: item.venue_contact.phone_number,
          isViber: item.venue_contact.is_viber,
          isPhone: item.venue_contact.is_phone,
          isSms: item.venue_contact.is_sms,
          isWhatsapp: item.venue_contact.is_whatsapp,
          isInstagram: item.venue_contact.is_instagram,
          instagramHandle: item.venue_contact.instagram_handle,
        } as VenueContact)
      : null,
  };
}

/**
 * GET /config: the settings the API gives the app at launch, so they change
 * without a new build. capacityDisabled is the Disable Capacity flag: while
 * it is on, capacity isn't shown and full events still take guests.
 */
export async function fetchAppConfig(): Promise<{
  capacityDisabled: boolean;
}> {
  const response = await fetch(`${TULUM_API_URL}/config`);
  if (!response.ok) {
    throw new Error(`Failed to load the app config: ${response.status}`);
  }
  const body: { capacity_disabled?: boolean } = await response.json();
  return { capacityDisabled: body.capacity_disabled !== false };
}

/**
 * POST /sticker-scans: a QR code opened the web app. Public; with a token
 * the scan is kept with the signed-in guest.
 */
export async function sendStickerScan(
  scan: { src: string; path?: string; visitor_id?: string; platform?: string },
  token?: string | null,
): Promise<void> {
  const response = await fetch(`${TULUM_API_URL}/sticker-scans`, {
    method: "POST",
    headers: token
      ? authHeaders(token)
      : { "Content-Type": "application/json" },
    body: JSON.stringify(scan),
  });
  if (!response.ok) {
    throw new Error(`Failed to send the scan: ${response.status}`);
  }
}

export interface FetchActiveEventsParams {
  filter?: Partial<Filter>;
  token?: string;
}

export async function fetchActiveEvents(
  params?: FetchActiveEventsParams,
): Promise<{ events: EventSummary[]; pins: EventPin[] }> {
  const { filter, token } = params ?? {};
  const query = new URLSearchParams();

  if (filter?.venueType?.length) {
    query.set("venue_type", filter.venueType.join(","));
  }
  if (filter?.capacityRange?.min != null)
    query.set("capacity_min", String(filter.capacityRange.min));
  if (filter?.capacityRange?.max != null)
    query.set("capacity_max", String(filter.capacityRange.max));
  // Whole days, so the first day's early events and the last day's late ones
  // are included.
  const { from, to } = getDateRangeBounds(filter?.dateRange);
  if (from) query.set("date_start", from.toISOString());
  if (to) query.set("date_end", to.toISOString());
  // The API reads the user from the token; favorites need one.
  if (filter?.isOnlyFavorite && token) {
    query.set("only_favorites", "true");
  }
  // A venue sticker's venue (app/v/[id]): the API sends all its events,
  // also when the venue capacity filter keeps them out of the feed.
  if (filter?.venue) query.set("venue_id", filter.venue.id);

  const qs = query.toString();
  const url = `${TULUM_API_URL}/events/active${qs ? `?${qs}` : ""}`;
  const response = await fetch(url, {
    headers: token ? authHeaders(token) : undefined,
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch active events: ${response.status}`);
  }
  const data: ActiveEventsResponse | ActiveEventSummaryResponse[] =
    await response.json();

  if (Array.isArray(data)) {
    const events = data.map(mapActiveEventSummaryToEventSummary);
    const pins: EventPin[] = events.map((event) => ({
      id: event.venueId ?? event.id,
      venueId: event.venueId ?? event.id,
      image: event.image,
      title: event.venueName,
      venueName: event.venueName,
      address: event.address,
      location: event.location,
      instances: 1,
    }));
    return { events, pins };
  }

  return {
    events: (data.events ?? []).map(mapActiveEventSummaryToEventSummary),
    pins: (data.pins ?? []).map(mapActiveEventPinToEventPin),
  };
}

/**
 * A venue's events from now until `days` ahead, soonest first. The feed
 * keeps an event until it ends, so one that is on is there too.
 */
export async function fetchVenueEvents(
  venueId: string,
  days: number,
): Promise<EventSummary[]> {
  const today = new Date();
  const { events } = await fetchActiveEvents({
    filter: {
      venue: { id: venueId, name: null },
      dateRange: { start: today, end: addDays(today, days) },
    },
  });
  return events
    .filter((event) => event.venueId === venueId)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/** One venue of GET /events/on-now. */
interface VenueOnNowResponse {
  id: string;
  name: string;
  picture: string | null;
  latitude: number;
  longitude: number;
  event: {
    id: string;
    name: string;
    picture: string | null;
    start: string | null;
    end: string | null;
  };
}

/**
 * GET /events/on-now: the venues with an event on now and the API's
 * check-in radius, for the arrival check (components/arrival). Public, and
 * it never takes the guest's position: the app compares it on the phone.
 */
export async function fetchVenuesOnNow(
  signal?: AbortSignal,
): Promise<{ radiusM: number | null; venues: VenueOnNow[] }> {
  const response = await fetch(`${TULUM_API_URL}/events/on-now`, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load the venues on now: ${response.status}`);
  }
  const body: { radius_m?: number; venues?: VenueOnNowResponse[] } =
    await response.json();
  return {
    radiusM: typeof body.radius_m === "number" ? body.radius_m : null,
    venues: (body.venues ?? []).flatMap((venue): VenueOnNow[] => {
      const start = normalizeApiTimestamp(venue.event?.start);
      if (!start) return [];
      return [
        {
          id: venue.id,
          name: venue.name,
          picture: venue.picture ?? null,
          latitude: venue.latitude,
          longitude: venue.longitude,
          event: {
            id: venue.event.id,
            title: venue.event.name,
            picture: venue.event.picture ?? null,
            start,
            end: normalizeApiTimestamp(venue.event.end),
          },
        },
      ];
    }),
  };
}

/** GET /events/active/:id answered 404 (or 400 for an id that isn't one). */
export class EventNotFoundError extends Error {
  name = "EventNotFoundError";
}

export async function fetchEventDetails(
  eventId: string,
  token?: string,
): Promise<Event> {
  const url = `${TULUM_API_URL}/events/active/${encodeURIComponent(eventId)}`;
  const response = await fetch(url, {
    headers: token ? authHeaders(token) : undefined,
  });
  if (response.status === 404 || response.status === 400) {
    throw new EventNotFoundError(`Event not found: ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch event details: ${response.status}`);
  }
  const data: ActiveEventDetailResponse = await response.json();
  return mapActiveEventDetailToEvent(data);
}

// ─── Profile ──────────────────────────────────────────────────────────────────

/**
 * The profile details of a guests row: your own (GET /users/me) or those of a
 * guest you matched with (GET /matches/mine). bio and seeking always exist;
 * the rest are missing until the add_guest_profile_details migration is
 * applied.
 */
export interface GuestProfileDetails {
  bio?: string | null;
  seeking?: string | null;
  work?: string | null;
  education?: string | null;
  height_cm?: number | null;
  has_children?: User["hasChildren"] | null;
  drinking?: User["drinking"] | null;
  smoking?: User["smoking"] | null;
  languages?: string[];
  relationship_status?: User["relationship"] | null;
  sexuality?: User["sexuality"] | null;
  star_sign?: User["starSign"] | null;
  pets?: string[];
  religion?: User["religion"] | null;
}

interface MyProfileResponse {
  id: string;
  email: string;
  username: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  guest:
    | ({
        gender: "male" | "female" | "other" | null;
        seeking: string | null;
        interested_in: ("male" | "female" | "other")[];
        interests: string[];
        venue_types?: string[];
        picture_urls: string[];
        birthday: string | null;
        /** Absent from APIs and databases from before TASK-001. */
        visibility?: GuestVisibility;
      } & GuestProfileDetails)
    | null;
}

function mapSeekingToLookingFor(
  seeking: string | null | undefined,
): User["lookingFor"] {
  switch (seeking) {
    case "casual":
      return ["to date"];
    case "relationship":
      return ["ready for a relationship"];
    case "friendship":
      return ["open to chat"];
    case "party":
      return ["to party"];
    default:
      return undefined;
  }
}

function mapLookingForToSeeking(
  lookingFor: User["lookingFor"],
): SeekingValue | undefined {
  switch (lookingFor?.[0]) {
    case "to date":
      return "casual";
    case "ready for a relationship":
      return "relationship";
    case "open to chat":
      return "friendship";
    case "to party":
      return "party";
    default:
      return undefined;
  }
}

function mapInterestedInToLookingForGender(
  interestedIn: ("male" | "female" | "other")[] | null | undefined,
): User["lookingForGender"] {
  if (!interestedIn || interestedIn.length === 0) return undefined;
  const set = new Set(interestedIn);
  if (set.has("male") && set.has("female") && set.has("other")) {
    return "everyone";
  }
  if (set.has("male")) return "male";
  if (set.has("female")) return "female";
  return undefined;
}

/** A guest's profile details as the User fields the Profile views show. */
export function mapGuestDetails(
  guest: GuestProfileDetails | null | undefined,
): Partial<User> {
  return {
    info: guest?.bio ?? undefined,
    lookingFor: mapSeekingToLookingFor(guest?.seeking),
    work: guest?.work ?? undefined,
    education: guest?.education ?? undefined,
    height: guest?.height_cm ?? undefined,
    hasChildren: guest?.has_children ?? undefined,
    drinking: guest?.drinking ?? undefined,
    smoking: guest?.smoking ?? undefined,
    languages: guest?.languages ?? [],
    relationship: guest?.relationship_status ?? undefined,
    sexuality: guest?.sexuality ?? undefined,
    starSign: guest?.star_sign ?? undefined,
    pets: guest?.pets ?? [],
    religion: guest?.religion ?? undefined,
  };
}

export function mapProfileToUser(raw: MyProfileResponse): User {
  const birthday = raw.guest?.birthday
    ? raw.guest.birthday.split("T")[0]
    : undefined;

  let age: number | undefined;
  if (birthday) {
    const birth = new Date(birthday);
    const today = new Date();
    age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  }

  return {
    id: raw.id,
    email: raw.email,
    firstName: raw.first_name ?? undefined,
    lastName: raw.last_name ?? undefined,
    imgUrl: raw.avatar_url ?? undefined,
    photos: raw.guest?.picture_urls ?? [],
    gender: raw.guest?.gender ?? undefined,
    lookingForGender: mapInterestedInToLookingForGender(
      raw.guest?.interested_in,
    ),
    preferredVenueTypes: raw.guest?.venue_types ?? [],
    birthday,
    age,
    interests: raw.guest?.interests ?? [],
    tags: raw.guest?.interests ?? [],
    ...mapGuestDetails(raw.guest),
    visibility: raw.guest?.visibility ?? "everyone",
  };
}

/**
 * The guest columns for PATCH /users/me that store a Profile tab edit. Only
 * the fields in the patch are sent. A cleared value is sent as null, or as
 * an empty list for a list, so the server clears it too.
 */
export function mapUserPatchToGuestUpdates(
  patch: Partial<User>,
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};

  if ("tags" in patch) updates.interests = patch.tags ?? [];
  if ("info" in patch) updates.bio = patch.info || null;
  if ("lookingFor" in patch) {
    // The choice can be changed but not cleared, so an empty one is never
    // sent.
    const seeking = mapLookingForToSeeking(patch.lookingFor);
    if (seeking) updates.seeking = seeking;
  }
  if ("work" in patch) updates.work = patch.work || null;
  if ("education" in patch) updates.education = patch.education || null;
  if ("height" in patch) updates.height_cm = patch.height ?? null;
  if ("hasChildren" in patch) updates.has_children = patch.hasChildren || null;
  if ("drinking" in patch) updates.drinking = patch.drinking || null;
  if ("smoking" in patch) updates.smoking = patch.smoking || null;
  if ("languages" in patch) updates.languages = patch.languages ?? [];
  if ("relationship" in patch) {
    updates.relationship_status = patch.relationship || null;
  }
  if ("sexuality" in patch) updates.sexuality = patch.sexuality || null;
  if ("starSign" in patch) updates.star_sign = patch.starSign || null;
  if ("pets" in patch) updates.pets = patch.pets ?? [];
  if ("religion" in patch) updates.religion = patch.religion || null;
  // Never cleared: the column always holds one of the three choices.
  if (patch.visibility) updates.visibility = patch.visibility;

  return updates;
}

export async function fetchMyProfile(
  token: string,
  userId: string,
): Promise<User> {
  const url = `${TULUM_API_URL}/users/me?user_id=${encodeURIComponent(userId)}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch profile: ${response.status}`);
  }
  const data: MyProfileResponse = await response.json();
  return mapProfileToUser(data);
}

export async function updateMyProfile(
  token: string,
  userId: string,
  userUpdates: Record<string, unknown>,
  guestUpdates: Record<string, unknown>,
): Promise<User> {
  const url = `${TULUM_API_URL}/users/me`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      user_id: userId,
      user: userUpdates,
      guest: guestUpdates,
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to update profile: ${response.status}`);
  }
  const data: MyProfileResponse = await response.json();
  return mapProfileToUser(data);
}

/** DELETE /users/me refused: the account still hosts venues. */
export class AccountOwnsVenuesError extends Error {}

/**
 * Deletes the signed-in account: the API removes the photos and the Clerk
 * user, and Clerk's webhook then removes the rest of the user's data. Clerk
 * ends the session on the server, so sign out afterwards.
 */
export async function deleteMyAccount(token: string): Promise<void> {
  const response = await fetch(`${TULUM_API_URL}/users/me`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (response.status === 409) {
    const body = await response.json().catch(() => null);
    throw new AccountOwnsVenuesError(
      body?.message ?? "The account still hosts venues",
    );
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Failed to delete account: ${response.status} ${text}`);
  }
}

// ─── Guest onboarding ─────────────────────────────────────────────────────────

export type GenderValue = "male" | "female" | "other";
export type SeekingValue = "casual" | "relationship" | "friendship" | "party";

export interface GuestProfile {
  user_id: string;
  gender: GenderValue | null;
  seeking: SeekingValue | null;
  interested_in: GenderValue[];
  interests: string[];
  venue_types: string[];
  bio: string | null;
  picture_urls: string[];
  birthday: string;
}

export interface GuestMeResponse {
  guest: GuestProfile | null;
  isOnboardingComplete: boolean;
}

export interface OnboardingPayload {
  first_name: string;
  gender: GenderValue;
  /** Asked later, in "Finish your profile". */
  seeking?: SeekingValue;
  interested_in: GenderValue[];
  interests?: string[];
  venue_types?: VenueType[];
  bio?: string;
  picture_urls?: string[];
  birthday: string;
  /** "Email me when the Tulum app is out", and the text shown with it. */
  launch_email_opt_in?: boolean;
  consent_wording?: string;
  /** The app's language, e.g. EN. */
  language?: string;
  /** Where the app runs (appPlatform). */
  signup_platform?: string;
  /** The sticker or link the guest came from (lib/signup-source). */
  first_source?: string;
}

function authHeaders(token: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchGuestMe(token: string): Promise<GuestMeResponse> {
  const url = `${TULUM_API_URL}/guests/me`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch guest profile: ${response.status}`);
  }
  return response.json() as Promise<GuestMeResponse>;
}

export async function submitOnboarding(
  token: string,
  payload: OnboardingPayload,
): Promise<GuestMeResponse> {
  const url = `${TULUM_API_URL}/guests/onboarding`;
  const response = await fetch(url, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Failed to submit onboarding: ${response.status} ${body}`);
  }
  return response.json() as Promise<GuestMeResponse>;
}

// ─── Guest photos ─────────────────────────────────────────────────────────────

/**
 * Upload a single profile photo. The server compresses it to 800×600 WebP
 * (~200 KB) using sharp and stores it in R2.
 * Returns the full updated picture_urls array (up to 3 photos).
 */
export async function uploadGuestPhoto(
  token: string,
  fileUri: string,
  mimeType: string = "image/jpeg",
): Promise<string[]> {
  if (Platform.OS === "web") {
    // In the browser (Expo Web), the asset URI is a data: or blob: URL.
    // FormData requires an actual File/Blob — appending a plain object
    // would stringify it as "[object Object]", causing a 400 on the server.
    const res = await fetch(fileUri);
    const blob = await res.blob();
    const file = new File([blob], "photo.jpg", { type: mimeType });

    const formData = new FormData();
    formData.append("photo", file);

    const response = await fetch(`${TULUM_API_URL}/guests/photos`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      // Do NOT set Content-Type — the browser sets it with the correct boundary.
      body: formData,
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Failed to upload photo: ${response.status} ${text}`);
    }
    const data = (await response.json()) as { picture_urls: string[] };
    return data.picture_urls;
  }

  // React Native (iOS / Android): XHR is used instead of fetch because
  // React Native's fetch does not reliably set the multipart/form-data
  // boundary, causing multer on the server to miss the file entirely.
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("photo", {
      uri: fileUri,
      name: "photo.jpg",
      type: mimeType,
    } as unknown as Blob);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${TULUM_API_URL}/guests/photos`);
    // Do NOT set Content-Type manually — XHR sets it with the correct boundary.
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const data = JSON.parse(xhr.responseText) as { picture_urls: string[] };
        resolve(data.picture_urls);
      } else {
        reject(
          new Error(
            `Failed to upload photo: ${xhr.status} ${xhr.responseText}`,
          ),
        );
      }
    };
    xhr.onerror = () =>
      reject(new Error("Network error while uploading photo"));
    xhr.send(formData);
  });
}

/**
 * Delete a profile photo by its R2 URL.
 * Returns the full updated picture_urls array.
 */
export async function deleteGuestPhoto(
  token: string,
  url: string,
): Promise<string[]> {
  const response = await fetch(`${TULUM_API_URL}/guests/photos`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Failed to delete photo: ${response.status} ${body}`);
  }
  const data = (await response.json()) as { picture_urls: string[] };
  return data.picture_urls;
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export interface RemoteSettings {
  language: "EN" | "RS" | "RU";
  theme: "light" | "dark" | "system";
  /** null when not chosen; absent from APIs older than BUG-029's fix. */
  default_venue_type?: VenueType | null;
}

export async function fetchSettings(
  token: string,
  userId: string,
): Promise<RemoteSettings | null> {
  const url = `${TULUM_API_URL}/settings/me?user_id=${encodeURIComponent(userId)}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch settings: ${response.status}`);
  }
  return response.json() as Promise<RemoteSettings | null>;
}

export async function updateSettings(
  token: string,
  userId: string,
  patch: Partial<RemoteSettings>,
): Promise<RemoteSettings> {
  const url = `${TULUM_API_URL}/settings/me?user_id=${encodeURIComponent(userId)}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw new Error(`Failed to update settings: ${response.status}`);
  }
  return response.json() as Promise<RemoteSettings>;
}

// ─── Reports ─────────────────────────────────────────────────────────────────

export async function submitBugReport(
  token: string | undefined,
  payload: { description: string; additional_info?: string | null },
) {
  const url = `${TULUM_API_URL}/reports/bugs`;
  const response = await fetch(url, {
    method: "POST",
    headers: token
      ? authHeaders(token)
      : { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Failed to submit bug: ${response.status} ${text}`);
  }
  return response.json();
}

export async function submitVenueSuggestion(
  token: string | undefined,
  payload: {
    name: string;
    instagram_handle?: string | null;
    additionalInfo?: string | null;
  },
) {
  const url = `${TULUM_API_URL}/reports/venue-suggestions`;
  const response = await fetch(url, {
    method: "POST",
    headers: token
      ? authHeaders(token)
      : { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: payload.name,
      instagram_handle: payload.instagram_handle ?? null,
      additionalInfo: payload.additionalInfo ?? null,
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Failed to submit venue suggestion: ${response.status} ${text}`,
    );
  }
  return response.json();
}

// ─── Blocking and reporting guests ───────────────────────────────────────────

/**
 * The reasons the report sheet offers; the API accepts these
 * (apps/api/src/guest-safety/dto/create-guest-report.dto.ts).
 */
export const GUEST_REPORT_REASONS = [
  "harassment",
  "inappropriate",
  "fake_profile",
  "spam",
  "underage",
  "unsafe_meeting",
  "other",
] as const;

export type GuestReportReason = (typeof GUEST_REPORT_REASONS)[number];

/**
 * Blocks a guest. It works both ways: each leaves the other's Matches deck,
 * event guest lists, inbox and chats.
 */
export async function blockGuest(token: string, userId: string) {
  const response = await fetch(`${TULUM_API_URL}/blocks`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ user_id: userId }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Failed to block guest: ${response.status} ${text}`);
  }
}

/** Reports a guest for review. The API blocks them as well. */
export async function reportGuest(
  token: string,
  payload: {
    reportedUserId: string;
    reason: GuestReportReason;
    source: "profile" | "chat";
    details?: string | null;
    eventId?: string | null;
    matchId?: number | null;
  },
) {
  const response = await fetch(`${TULUM_API_URL}/reports/guests`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({
      reported_user_id: payload.reportedUserId,
      reason: payload.reason,
      source: payload.source,
      details: payload.details || null,
      event_id: payload.eventId ?? null,
      match_id: payload.matchId ?? null,
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Failed to report guest: ${response.status} ${text}`);
  }
}

// ─── Chats ────────────────────────────────────────────────────────────────────

export interface ChatMessage {
  id: string;
  chat_id: string;
  sender_id: string;
  text: string;
  sent_at: string;
}

export interface ChatOpenResponse {
  chat: {
    id: string;
    match_id: number;
    event_id: string | null;
    created_at: string;
  };
  messages: ChatMessage[];
}

/**
 * GET /chats/by-match answered 404: the match is gone, or a block closed the
 * chat.
 */
export class ChatUnavailableError extends Error {
  name = "ChatUnavailableError";
}

export async function fetchOrCreateChat(
  matchId: string | number,
  token: string,
): Promise<ChatOpenResponse> {
  const url = `${TULUM_API_URL}/chats/by-match/${matchId}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (response.status === 404) {
    throw new ChatUnavailableError(`Chat unavailable: ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(`Failed to open chat: ${response.status}`);
  }
  return response.json() as Promise<ChatOpenResponse>;
}

export async function sendChatMessage(
  token: string,
  payload: {
    chatId: string;
    senderId?: string | null;
    text: string;
  },
) {
  const url = `${TULUM_API_URL}/chats/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({
      chat_id: payload.chatId,
      sender_id: payload.senderId,
      message: payload.text,
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Failed to send message: ${response.status} ${text}`);
  }
  return response.json();
}

// ─── Matches ──────────────────────────────────────────────────────────────────

export interface MatchListItem {
  id: number;
  matched_at: string;
  chat_id: string | null;
  has_messages: boolean;
  last_message: {
    id: string;
    text: string;
    sender_id: string;
    sent_at: string;
  } | null;
  other_guest: {
    user_id: string | null;
    first_name: string | null;
    last_name: string | null;
    avatar_url: string | null;
    picture_urls: string[];
    birthday: string | null;
    interests: string[];
  } & GuestProfileDetails;
  event: {
    id: string;
    title: string;
    venue_name: string | null;
    venue_lat: number | null;
    venue_lng: number | null;
  } | null;
}

export async function fetchMyMatches(token: string): Promise<MatchListItem[]> {
  const url = `${TULUM_API_URL}/matches/mine`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch matches: ${response.status}`);
  }
  return response.json() as Promise<MatchListItem[]>;
}

// ─── Favorites ────────────────────────────────────────────────────────────────

/**
 * Saves the event as a favorite or removes it. It sends the state the user
 * chose instead of a toggle, so a heart that showed a saved event as not
 * saved can't remove the favorite.
 */
export async function setEventFavorite(
  token: string,
  eventId: string | number,
  isFavorite: boolean,
): Promise<{ isFavorite: boolean }> {
  const response = isFavorite
    ? await fetch(`${TULUM_API_URL}/favorites`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ event_id: eventId }),
      })
    : await fetch(
        `${TULUM_API_URL}/favorites?event_id=${encodeURIComponent(eventId)}`,
        { method: "DELETE", headers: authHeaders(token) },
      );
  if (!response.ok) {
    throw new Error(`Failed to update favorite: ${response.status}`);
  }
  return response.json() as Promise<{ isFavorite: boolean }>;
}

/** POST /tickets/attend refused: the event overlaps one you already attend. */
export class AttendConflictError extends Error {
  name = "AttendConflictError";
}

/**
 * POST /tickets/attend refused: the venue is full. Only while capacity is on
 * (the API's Disable Capacity flag is off).
 */
export class EventFullError extends Error {
  name = "EventFullError";
}

/** src is the QR poster that brought the guest, e.g. p07 from ?src=p07. */
export async function attendEvent(
  token: string,
  eventId: string | number,
  src?: string | null,
): Promise<{ ticket: Record<string, unknown>; isNew: boolean }> {
  const url = `${TULUM_API_URL}/tickets/attend`;
  const response = await fetch(url, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ event_id: eventId, ...(src ? { src } : {}) }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message =
      body?.message ?? `Failed to attend event: ${response.status}`;
    // A 409's message is meant for the guest: it names the overlapping event.
    if (response.status === 409) throw new AttendConflictError(message);
    if (response.status === 403 && body?.reason === "event_full") {
      throw new EventFullError(message);
    }
    throw new Error(message);
  }
  return response.json();
}

/**
 * The guest's answer to "Email me when the Tulum app is out". available is
 * false while the API can't store answers yet (its database migration isn't
 * applied); Settings then leaves the switch out.
 */
export async function fetchLaunchEmailConsent(
  token: string,
): Promise<{ available: boolean; granted: boolean }> {
  const response = await fetch(`${TULUM_API_URL}/users/me/consents`, {
    headers: authHeaders(token),
  });
  if (response.status === 503) return { available: false, granted: false };
  if (!response.ok) {
    throw new Error(`Failed to load consents: ${response.status}`);
  }
  const body: { app_launch: { granted: boolean } | null } =
    await response.json();
  return { available: true, granted: body.app_launch?.granted ?? false };
}

/** Records a new answer from Settings; the earlier ones are kept. */
export async function saveLaunchEmailConsent(
  token: string,
  answer: {
    granted: boolean;
    wording: string;
    language?: string;
    platform?: string;
  },
): Promise<void> {
  const response = await fetch(
    `${TULUM_API_URL}/users/me/consents/app-launch`,
    {
      method: "PUT",
      headers: authHeaders(token),
      body: JSON.stringify(answer),
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to save consent: ${response.status}`);
  }
}

export async function unattendEvent(
  token: string,
  eventId: string | number,
): Promise<void> {
  const url = `${TULUM_API_URL}/tickets/attend?event_id=${eventId}`;
  const response = await fetch(url, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!response.ok) {
    throw new Error(`Failed to unattend event: ${response.status}`);
  }
}

// ─── Event Attendees ──────────────────────────────────────────────────────────

export interface EventAttendee {
  name: string;
  age: number | null;
  gender: "male" | "female" | "other" | null;
  uri: string | null;
  /** Your own row. Absent from APIs from before the paged guest list. */
  isViewer?: boolean;
}

export interface EventAttendeesData {
  maxSpots: number;
  averageAge: number | null;
  females: number;
  males: number;
  /** Everyone going, whether or not the list shows them. */
  goingCount: number;
  /** The guests loaded so far: you first, then a page at a time. */
  guestList: EventAttendee[];
  /**
   * Guests going whom the list leaves out: everyone, for someone not going;
   * otherwise guests whose visibility leaves you out, or blocked either way.
   */
  hiddenCount: number;
  /** Asks for the next page of guestList; null once it is all loaded. */
  nextCursor: string | null;
}

export async function fetchEventAttendees(
  eventId: string | number,
  token: string,
  cursor?: string | null,
  /** Guests a page, or 0 for the numbers alone; the API's page size if left out. */
  limit?: number,
): Promise<EventAttendeesData> {
  const searchParams = new URLSearchParams({ event_id: String(eventId) });
  if (cursor) {
    searchParams.set("cursor", cursor);
  }
  if (limit !== undefined) {
    searchParams.set("limit", String(limit));
  }
  const url = `${TULUM_API_URL}/tickets/attendees?${searchParams.toString()}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch event attendees: ${response.status}`);
  }
  const data = (await response.json()) as Omit<
    EventAttendeesData,
    "goingCount" | "hiddenCount" | "nextCursor"
  > &
    Partial<EventAttendeesData>;
  // APIs from before the paged guest list send the whole list without a
  // going count or a cursor; those from before TASK-001 no hiddenCount.
  const hiddenCount = data.hiddenCount ?? 0;
  return {
    ...data,
    hiddenCount,
    goingCount: data.goingCount ?? data.guestList.length + hiddenCount,
    nextCursor: data.nextCursor ?? null,
  };
}

export async function fetchMyTickets(token: string, userId: string) {
  const url = `${TULUM_API_URL}/tickets?guest_id=${encodeURIComponent(userId)}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch tickets: ${response.status}`);
  }
  const data = await response.json();

  return data.map((t: any) => ({
    ...t,
    date: normalizeApiTimestamp(t.date),
    end_date_time: normalizeApiTimestamp(t.end_date_time),
    location: {
      latitude: t.latitude,
      longitude: t.longitude,
      address: t.address,
    },
  }));
}

export interface SwipeableProfile {
  user_id: string;
  event_id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  gender: "male" | "female" | "other" | null;
  picture_urls: string[];
  age: number;
  interests: string[];
  // The only profile detail the deck gets; the rest come after a match.
  bio?: string | null;
  liked_by_me?: boolean;
}

export interface SwipeableResponse {
  event_id: string | null;
  event_title: string;
  event_venue: string;
  profiles: SwipeableProfile[];
  likes_used?: number;
  /** Null while the API's like limit is off: every like is allowed. */
  like_limit?: number | null;
  eligible_guest_count?: number;
  /** Guests here shown to you, before the filters. */
  present_guest_count?: number;
  /** Yours. Hidden pauses Matches: profiles is then empty. */
  visibility?: GuestVisibility;
  /**
   * The next page's cursor, null on the last page. Absent from APIs from
   * before paging, which send the whole deck, unfiltered.
   */
  next_cursor?: string | null;
  /** Where this page ends: guests who check in later come after it. */
  end_cursor?: string | null;
}

export interface SwipeFilters {
  genderFilter?: GenderFilter;
  ageMin?: number;
  ageMax?: number;
  selectedInterests?: string[];
}

export interface SwipeablePage {
  /** The end_cursor of the page before; none for the first page. */
  cursor?: string | null;
  /** Profiles in the page; 0 asks for the counts alone. */
  limit?: number;
}

export async function fetchSwipeableProfiles(
  token: string,
  eventId?: string,
  filters?: SwipeFilters,
  page?: SwipeablePage,
): Promise<SwipeableResponse> {
  const searchParams = new URLSearchParams();

  if (eventId) {
    searchParams.set("event_id", eventId);
  }
  if (filters?.genderFilter) {
    searchParams.set("gender_filter", filters.genderFilter);
  }
  if (typeof filters?.ageMin === "number") {
    searchParams.set("age_min", String(filters.ageMin));
  }
  if (typeof filters?.ageMax === "number") {
    searchParams.set("age_max", String(filters.ageMax));
  }
  if (filters?.selectedInterests?.length) {
    searchParams.set("selected_interests", filters.selectedInterests.join(","));
  }
  if (page?.cursor) {
    searchParams.set("cursor", page.cursor);
  }
  if (typeof page?.limit === "number") {
    searchParams.set("limit", String(page.limit));
  }

  const qs = searchParams.toString();
  const url = `${TULUM_API_URL}/guests/swipeable${qs ? `?${qs}` : ""}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    throw new Error(`Failed to fetch swipeable profiles: ${response.status}`);
  }
  return response.json() as Promise<SwipeableResponse>;
}

/**
 * POST /matches/swipe answered 404: the guest blocked you, you blocked them,
 * or their visibility no longer includes you.
 */
export class GuestUnavailableError extends Error {
  name = "GuestUnavailableError";
}

export async function createMatchSwipe(
  token: string,
  otherUserId: string,
  eventId: string,
  liked: boolean,
  filters?: SwipeFilters,
): Promise<{
  matched: boolean;
  match_id: number | null;
  was_already_liked?: boolean;
  likes_used?: number;
  like_limit?: number | null;
  eligible_guest_count?: number;
  limit_reached?: boolean;
}> {
  const url = `${TULUM_API_URL}/matches/swipe`;
  const response = await fetch(url, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({
      other_user_id: otherUserId,
      event_id: eventId,
      liked,
      gender_filter: filters?.genderFilter,
      age_min: filters?.ageMin,
      age_max: filters?.ageMax,
      selected_interests: filters?.selectedInterests ?? [],
    }),
  });
  if (response.status === 404) {
    throw new GuestUnavailableError(`Guest unavailable: ${response.status}`);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    let parsedBody: unknown = null;
    try {
      parsedBody = body ? (JSON.parse(body) as unknown) : null;
    } catch {
      parsedBody = null;
    }

    const parsedRecord =
      parsedBody && typeof parsedBody === "object"
        ? (parsedBody as Record<string, unknown>)
        : null;
    const nestedMessage =
      parsedRecord &&
      parsedRecord.message &&
      typeof parsedRecord.message === "object"
        ? (parsedRecord.message as Record<string, unknown>).message
        : null;
    const apiMessage =
      (typeof nestedMessage === "string" && nestedMessage) ||
      (parsedRecord && typeof parsedRecord.message === "string"
        ? parsedRecord.message
        : null) ||
      body;

    throw new Error(apiMessage || `Failed to submit swipe: ${response.status}`);
  }
  return response.json() as Promise<{
    matched: boolean;
    match_id: number | null;
    was_already_liked?: boolean;
    likes_used?: number;
    like_limit?: number | null;
    eligible_guest_count?: number;
    limit_reached?: boolean;
  }>;
}

/** Why POST /events/sessions refused a check-in. */
export type CheckInRefusal =
  | "no_ticket"
  | "not_live"
  | "no_venue_location"
  | "too_far";

/**
 * POST /events/sessions answered 403: the API checks the ticket, the event's
 * time and the position as the app does, and refused this check-in.
 */
export class CheckInRefusedError extends Error {
  name = "CheckInRefusedError";
  constructor(
    message: string,
    readonly reason: CheckInRefusal | null,
  ) {
    super(message);
  }
}

/** Where the phone was when it passed the location check. */
export interface CheckInPosition {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

export async function createEventSession(
  token: string,
  eventId: string,
  position: CheckInPosition,
): Promise<void> {
  const url = `${TULUM_API_URL}/events/sessions`;
  const { latitude, longitude, accuracy } = position;
  const response = await fetch(url, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({
      event_id: eventId,
      latitude,
      longitude,
      ...(typeof accuracy === "number" && accuracy >= 0 ? { accuracy } : {}),
    }),
  });
  if (response.status === 403) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
      reason?: CheckInRefusal;
    } | null;
    throw new CheckInRefusedError(
      body?.message ?? "Check-in refused",
      body?.reason ?? null,
    );
  }
  // If already checked in, server may return 409 or 4xx; ignore non-fatal errors
  if (!response.ok && response.status !== 409) {
    throw new Error(`Failed to create event session: ${response.status}`);
  }
}
