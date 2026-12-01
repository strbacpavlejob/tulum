import { z } from 'zod';
import type { VenueType } from '../instagram-posts/instagram-post-rules';
import { normalizeText } from '../scrape/shared/scraper.helpers';
import type { VideoTheme } from './video-props';

/*
 * The music a video's file carries: tracks you have the rights to, uploaded
 * by hand to R2 under social-media/assets/music/ and described in
 * library.json there. Reels get Instagram's own music instead
 * (instagram-music.ts), so these are for TikTok videos (TikTok's API can't
 * add a sound) and for reels when Instagram's music doesn't answer. Chosen
 * by rules: the license must allow commercial use on the platform the
 * video goes to, then genre, mood, tempo and energy are matched to the
 * events, and recent tracks are avoided. No I/O.
 */

export type MusicPlatform = 'instagram' | 'tiktok';

/** Whose style a video's music follows: a venue type's, or the mixed one. */
export type MusicProfile = VenueType | 'general';

export interface MusicStyle {
  genres: string[];
  moods: string[];
  bpm: [number, number];
  /** 0 calm to 1 high. */
  energy: number;
}

/** library.json's "styles" replaces any of these. */
export const DEFAULT_STYLES: Record<MusicProfile, MusicStyle> = {
  club: {
    genres: ['techno', 'house', 'edm', 'electronic', 'dance'],
    moods: ['energetic', 'dark', 'euphoric'],
    bpm: [120, 145],
    energy: 0.85,
  },
  bar: {
    genres: ['funk', 'hip-hop', 'pop', 'disco', 'soul'],
    moods: ['groovy', 'fun', 'upbeat'],
    bpm: [95, 125],
    energy: 0.65,
  },
  cafe: {
    genres: ['lo-fi', 'chill', 'jazz', 'acoustic'],
    moods: ['calm', 'cozy', 'warm'],
    bpm: [65, 95],
    energy: 0.35,
  },
  restaurant: {
    genres: ['lounge', 'soul', 'jazz', 'bossa nova'],
    moods: ['warm', 'elegant', 'relaxed'],
    bpm: [75, 110],
    energy: 0.45,
  },
  tavern: {
    genres: ['balkan', 'acoustic', 'folk', 'brass'],
    moods: ['festive', 'warm', 'fun'],
    bpm: [90, 130],
    energy: 0.7,
  },
  event_venue: {
    genres: ['indie', 'rock', 'pop', 'electronic'],
    moods: ['upbeat', 'energetic'],
    bpm: [100, 135],
    energy: 0.7,
  },
  general: {
    genres: ['pop', 'electronic', 'dance', 'indie'],
    moods: ['upbeat', 'fun', 'energetic'],
    bpm: [110, 130],
    energy: 0.7,
  },
};

/* Event tags that name a genre, and the genre they mean. */
const TAG_GENRES: [RegExp, string][] = [
  [/techno/, 'techno'],
  [/house/, 'house'],
  [/\b(edm|electronic|elektronsk)/, 'electronic'],
  [/\b(jazz|dzez)/, 'jazz'],
  [/\b(rock|punk|metal)/, 'rock'],
  [/\b(hip ?hop|rap|trap)/, 'hip-hop'],
  [/\b(folk|narodn|etno|ethno)/, 'folk'],
  [/\b(balkan|kafan|starogradsk|tambur)/, 'balkan'],
  [/\b(pop)\b/, 'pop'],
  [/\b(indie|alternative|alternativ)/, 'indie'],
  [/\b(funk|soul|disco)/, 'funk'],
  [/\b(classical|klasicn|opera|orkestar|orchestra)/, 'classical'],
];

/** The genres an event's tags name, e.g. ["techno"] for "Techno Night". */
export function tagGenres(tags: readonly string[]): string[] {
  const genres = new Set<string>();
  for (const tag of tags) {
    const text = normalizeText(tag);
    for (const [pattern, genre] of TAG_GENRES) {
      if (pattern.test(text)) genres.add(genre);
    }
  }
  return [...genres];
}

/* A profile is a venue type's when at least this share of the events are
 * at venues of that type. */
const PROFILE_SHARE = 0.6;

/** The style a video's music follows, from its events' venue types. */
export function musicProfile(
  theme: VideoTheme,
  venueTypes: readonly VenueType[],
): MusicProfile {
  if (venueTypes.length === 0) return 'general';
  const counts = new Map<VenueType, number>();
  for (const type of venueTypes) counts.set(type, (counts.get(type) ?? 0) + 1);
  const [top, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (theme === 'week' || theme === 'tonight') {
    return count === venueTypes.length ? top : 'general';
  }
  return count / venueTypes.length >= PROFILE_SHARE ? top : 'general';
}

const trackSchema = z.object({
  id: z.string().min(1),
  /** The file, under music/ in the assets folder. */
  file: z.string().min(1),
  title: z.string().min(1),
  artist: z.string().min(1),
  source: z.string().optional(),
  license: z.object({
    name: z.string().min(1),
    url: z.string().optional(),
    commercialUse: z.boolean(),
    /** The credit a video's caption must carry, if the license asks for one. */
    attribution: z.string().nullable().optional(),
    platforms: z.array(z.enum(['instagram', 'tiktok'])).min(1),
  }),
  genres: z.array(z.string()).default([]),
  moods: z.array(z.string()).default([]),
  bpm: z.number().min(40).max(220).nullable().default(null),
  firstBeatSeconds: z.number().min(0).nullable().default(null),
  energy: z.number().min(0).max(1).nullable().default(null),
  durationSeconds: z.number().positive(),
  /** Where the part worth hearing starts (a drop, a chorus). */
  highlightStartSeconds: z.number().min(0).default(0),
  /** Integrated loudness, for levelling tracks to each other. */
  loudnessLufs: z.number().min(-60).max(0).nullable().default(null),
  /** Where the track is popular, e.g. ["RS"]. */
  regions: z.array(z.string()).default([]),
  /** Set by hand or by the trends refresh: popular on the platforms now. */
  trending: z.boolean().default(false),
  /** Tulum's own track, used when nothing else fits the video. */
  default: z.boolean().default(false),
  disabled: z.boolean().default(false),
});

export type MusicTrack = z.infer<typeof trackSchema>;

const styleSchema = z.object({
  genres: z.array(z.string()),
  moods: z.array(z.string()),
  bpm: z.tuple([z.number(), z.number()]),
  energy: z.number().min(0).max(1),
});

export interface MusicLibrary {
  tracks: MusicTrack[];
  styles: Record<MusicProfile, MusicStyle>;
  /** Tracks left out, with why, for the plan route and the logs. */
  invalid: string[];
}

/** Reads library.json; a track that doesn't validate is left out. */
export function parseMusicLibrary(json: unknown): MusicLibrary {
  const root = (json && typeof json === 'object' ? json : {}) as {
    tracks?: unknown;
    styles?: unknown;
  };
  const tracks: MusicTrack[] = [];
  const invalid: string[] = [];
  for (const [i, entry] of (Array.isArray(root.tracks)
    ? root.tracks
    : []
  ).entries()) {
    const parsed = trackSchema.safeParse(entry);
    if (parsed.success) tracks.push(parsed.data);
    else
      invalid.push(
        `track ${i}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join('; ')}`,
      );
  }
  const styles = { ...DEFAULT_STYLES };
  if (root.styles && typeof root.styles === 'object') {
    for (const [profile, style] of Object.entries(root.styles)) {
      const parsed = styleSchema.safeParse(style);
      if (profile in DEFAULT_STYLES && parsed.success) {
        styles[profile as MusicProfile] = parsed.data;
      } else {
        invalid.push(`style ${profile}`);
      }
    }
  }
  return { tracks, styles, invalid };
}

/**
 * Why a track can't go in a video for `platforms`, or null when it can:
 * its license must allow commercial use on every one of them. A track
 * shorter than the video from its start loops.
 */
export function ineligibility(
  track: MusicTrack,
  platforms: readonly MusicPlatform[],
): string | null {
  if (track.disabled) return 'disabled';
  if (!track.license.commercialUse) return 'license: no commercial use';
  const missing = platforms.filter((p) => !track.license.platforms.includes(p));
  if (missing.length > 0) return `license: not for ${missing.join(', ')}`;
  return null;
}

/* How much each match adds to a track's score. */
const WEIGHTS = {
  genre: 3,
  extraGenre: 1,
  mood: 2,
  bpm: 2,
  energy: 1.5,
  trending: 1.5,
  region: 0.5,
  usedLastVideos: -4,
  usedRecently: -2,
  jitter: 0.75,
};

/* The last few videos' tracks are avoided strongly, the rest of the
 * history a little. */
const LAST_VIDEOS = 3;

/** A track's fit for a style; higher is better. */
export function scoreTrack(
  track: MusicTrack,
  style: MusicStyle,
  {
    extraGenres = [],
    recentTrackIds = [],
    random = Math.random,
  }: {
    /** Genres the events' tags name. */
    extraGenres?: readonly string[];
    /** Tracks of earlier videos, newest first. */
    recentTrackIds?: readonly string[];
    random?: () => number;
  } = {},
): number {
  const genres = new Set(track.genres.map(normalizeText));
  const wanted = [
    ...new Set([...extraGenres, ...style.genres].map(normalizeText)),
  ];
  const genreMatches = wanted.filter((genre) => genres.has(genre)).length;
  const moodMatch = track.moods
    .map(normalizeText)
    .some((mood) => style.moods.map(normalizeText).includes(mood));

  let score = 0;
  if (genreMatches > 0) {
    score += WEIGHTS.genre + WEIGHTS.extraGenre * Math.min(2, genreMatches - 1);
  }
  if (moodMatch) score += WEIGHTS.mood;
  if (track.bpm !== null) {
    const [low, high] = style.bpm;
    const distance =
      track.bpm < low
        ? low - track.bpm
        : track.bpm > high
          ? track.bpm - high
          : 0;
    score += Math.max(0, WEIGHTS.bpm - distance / 10);
  }
  if (track.energy !== null) {
    score += WEIGHTS.energy * (1 - Math.abs(track.energy - style.energy));
  }
  if (track.trending) score += WEIGHTS.trending;
  if (track.regions.map((r) => r.toUpperCase()).includes('RS')) {
    score += WEIGHTS.region;
  }
  const usedAt = recentTrackIds.indexOf(track.id);
  if (usedAt !== -1) {
    score +=
      usedAt < LAST_VIDEOS ? WEIGHTS.usedLastVideos : WEIGHTS.usedRecently;
  }
  return score + WEIGHTS.jitter * random();
}

/* Below this, a track matches nothing about the video, and Tulum's own
 * track is the better choice when there is one. */
const MIN_FIT = 3;

export type MusicChoice =
  | {
      source: 'library' | 'default';
      track: MusicTrack;
      score: number;
    }
  | { source: 'none'; reason: string };

/**
 * The track a video's file carries. In order: the best-fitting library
 * track, Tulum's default track when nothing fits, and silence.
 */
export function pickTrack(
  library: MusicLibrary,
  {
    profile,
    platforms,
    extraGenres = [],
    recentTrackIds = [],
    random = Math.random,
  }: {
    profile: MusicProfile;
    platforms: readonly MusicPlatform[];
    extraGenres?: readonly string[];
    recentTrackIds?: readonly string[];
    random?: () => number;
  },
): MusicChoice {
  const eligible = library.tracks.filter(
    (track) => ineligibility(track, platforms) === null,
  );
  if (eligible.length === 0) {
    return {
      source: 'none',
      reason:
        library.tracks.length === 0
          ? 'the music library is empty'
          : 'no track is licensed for every platform the video goes to',
    };
  }
  const style = library.styles[profile];
  const scored = eligible
    .filter((track) => !track.default)
    .map((track) => ({
      track,
      score: scoreTrack(track, style, { extraGenres, recentTrackIds, random }),
    }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  const fallback = eligible.find((track) => track.default);
  if (best && (best.score >= MIN_FIT || !fallback)) {
    return { source: 'library', track: best.track, score: best.score };
  }
  if (fallback) return { source: 'default', track: fallback, score: 0 };
  return { source: 'none', reason: 'no track fits' };
}

/* Instagram and TikTok play videos at about -14 LUFS. */
const TARGET_LUFS = -14;
const UNKNOWN_LOUDNESS_VOLUME = 0.8;

/** The track's volume (0–1) that brings it near the platforms' loudness. */
export function trackVolume(track: MusicTrack): number {
  if (track.loudnessLufs === null) return UNKNOWN_LOUDNESS_VOLUME;
  const gain = 10 ** ((TARGET_LUFS - track.loudnessLufs) / 20);
  return Math.round(Math.min(1, Math.max(0.1, gain)) * 100) / 100;
}

/** A trending sound's name, from the optional trends refresh. */
export interface TrendingSound {
  title: string;
  artist: string | null;
  url: string | null;
  /** Whether TikTok marks it for commercial use (its Commercial Music Library). */
  commercial: boolean | null;
}

/**
 * What to pick in the TikTok app when posting by hand: TikTok business
 * accounts may only use its Commercial Music Library, so the hint names the
 * style, and trending commercial sounds when the trends refresh found any.
 * A video without a track of its own needs one from there.
 */
export function manualSoundHint(
  style: MusicStyle,
  trending: readonly TrendingSound[] = [],
  hasTrack = true,
): string {
  const commercial = trending
    .filter((sound) => sound.commercial === true)
    .slice(0, 3);
  const styleHint = `${style.genres.slice(0, 3).join(', ')}, ${style.bpm[0]}–${style.bpm[1]} BPM`;
  const picks = commercial.map((sound) =>
    sound.artist ? `"${sound.title}" by ${sound.artist}` : `"${sound.title}"`,
  );
  const ask = hasTrack
    ? "Keep the video's track, or pick a Commercial Music Library sound"
    : 'Add a sound in the TikTok app from its Commercial Music Library';
  return picks.length > 0
    ? `${ask}, such as ${picks.join(', ')} (${styleHint}).`
    : `${ask}: ${styleHint}.`;
}
