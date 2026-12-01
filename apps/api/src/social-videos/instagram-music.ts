import type { InstagramAudio } from '../instagram-posts/instagram-graph.service';
import { normalizeText } from '../scrape/shared/scraper.helpers';
import type { MusicProfile } from './music-library';

/*
 * Instagram's own music for the reels, through Meta's Audio API (June
 * 2026): Instagram adds the track when it publishes the reel, so the video
 * file carries none. The library holds what Meta licenses for use by apps
 * (production music, not chart hits), and the API has no genre or mood,
 * only a keyword search and a trending list. So a track fits a venue type
 * when that type's searches find it and other types' searches don't, and
 * among the tracks that fit, trending ones win. No I/O.
 */

/**
 * The searches each style's tracks come from, most telling first. Tuned on
 * 1 December 2026 against the live library: "kafana", "tambura",
 * "trubaci" and "sevdah" find nothing, "narodna" and "bulgarian" find
 * Balkan folk, and a search with no real match returns popular tracks of
 * any kind (which the scoring below discounts).
 */
export const INSTAGRAM_MUSIC_SEARCHES: Record<MusicProfile, readonly string[]> =
  {
    club: ['techno', 'house', 'edm', 'electronic'],
    bar: ['disco', 'funk', 'groove', 'hip hop'],
    cafe: ['lofi', 'acoustic', 'chill', 'coffee'],
    restaurant: ['jazz', 'bossa nova', 'lounge', 'romantic'],
    tavern: ['narodna', 'bulgarian', 'balkan', 'accordion', 'folk'],
    event_venue: ['rock', 'indie', 'pop'],
    general: ['party', 'dance', 'upbeat', 'summer'],
  };

/* A concert's genres (music-library.ts tagGenres) and the search for each. */
const GENRE_SEARCHES: Record<string, string> = {
  techno: 'techno',
  house: 'house',
  electronic: 'electronic',
  jazz: 'jazz',
  rock: 'rock',
  'hip-hop': 'hip hop',
  folk: 'narodna',
  balkan: 'narodna',
  pop: 'pop',
  indie: 'indie',
  funk: 'funk',
  classical: 'classical',
};

/** The searches a concert's genres add, e.g. ["jazz"] for a jazz night. */
export function genreSearches(genres: readonly string[]): string[] {
  return [
    ...new Set(
      genres
        .map((genre) => GENRE_SEARCHES[genre])
        .filter((search): search is string => Boolean(search)),
    ),
  ];
}

/** What the API answered: the trending list and each search's results. */
export interface MusicCatalog {
  fetchedAt: string;
  /** Most trending first. */
  trending: InstagramAudio[];
  /** Each search's tracks, in Instagram's order. */
  searches: Record<string, InstagramAudio[]>;
}

export interface InstagramMusicPick {
  audio: InstagramAudio;
  /** The search that found it best, or "trending". */
  query: string;
  trending: boolean;
  /** The style it fits: the video's, the general one, or none (trending). */
  profile: MusicProfile | null;
  score: number;
}

/* How much a search's later answers count: 1 for the first, ½ for the
 * fifth, ⅓ for the ninth. */
const position = (rank: number) => 1 / (1 + rank / 4);

/* The first search of a style counts most. */
const SEARCH_WEIGHTS = [1, 0.85, 0.7, 0.6, 0.5];

/* What each signal adds to a track's score. */
const WEIGHTS = {
  /** A search's words in the title, e.g. "Disco Nights" for "disco". */
  title: 0.5,
  /** Per other track of its artist the style's searches found. */
  artist: 0.25,
  artistMax: 0.75,
  trending: 1,
  usedLastVideos: -3,
  usedRecently: -1,
  jitter: 0.3,
};

/* Below this a track doesn't fit the style. */
const MIN_FIT = 0.3;

/* The last few videos' tracks are avoided strongly, older ones a little. */
const LAST_VIDEOS = 3;

/* Never right under a night out, whatever the searches say. */
const UNFIT_WORDS =
  /\b(lullaby|sleep|meditation|funeral|halloween|hanukkah|chanukah|reels sound)\b/;

/**
 * The track for a reel: the best fit for `profile` among what its
 * searches found, else the best general one, else the most trending one
 * long enough. Fit counts more where other styles' searches didn't find
 * the track: popular tracks come back for any keyword. Trending tracks
 * gain, the last videos' tracks lose, and a little chance keeps the picks
 * varied. Null when nothing is long enough.
 */
export function pickInstagramMusic(
  catalog: MusicCatalog,
  {
    profile,
    searches,
    extraSearches = [],
    recentAudioIds = [],
    recentTitles = [],
    minSeconds,
    random = Math.random,
  }: {
    profile: MusicProfile;
    searches: Record<MusicProfile, readonly string[]>;
    /** Searches the events' genres add; they count as the style's first. */
    extraSearches?: readonly string[];
    /** Tracks of earlier videos, newest first. */
    recentAudioIds?: readonly string[];
    /** Their titles: another version of a song counts as the song. */
    recentTitles?: readonly string[];
    /** The video's length: a shorter track would stop before it ends. */
    minSeconds: number;
    random?: () => number;
  },
): InstagramMusicPick | null {
  const trendRank = new Map(
    catalog.trending.map((audio, rank) => [audio.audioId, rank]),
  );
  const recentSongs = recentTitles.map(songKey);
  const usedAt = (audio: InstagramAudio) => {
    const byId = recentAudioIds.indexOf(audio.audioId);
    const bySong = recentSongs.indexOf(songKey(audio.title));
    return byId === -1 ? bySong : bySong === -1 ? byId : Math.min(byId, bySong);
  };
  const extras = (audio: InstagramAudio) => {
    const trending = trendRank.get(audio.audioId);
    const used = usedAt(audio);
    return (
      (trending === undefined ? 0 : WEIGHTS.trending * position(trending)) +
      (used === -1
        ? 0
        : used < LAST_VIDEOS
          ? WEIGHTS.usedLastVideos
          : WEIGHTS.usedRecently) +
      WEIGHTS.jitter * random()
    );
  };
  const usable = (audio: InstagramAudio) =>
    (audio.durationMs === null || audio.durationMs >= minSeconds * 1000) &&
    !UNFIT_WORDS.test(normalizeText(audio.title));

  // Which styles' searches found each track and each artist.
  const found = new Map<string, Set<MusicProfile>>();
  const artists = new Map<string, Set<MusicProfile>>();
  for (const [style, queries] of Object.entries(searches) as [
    MusicProfile,
    readonly string[],
  ][]) {
    for (const query of queries) {
      for (const audio of catalog.searches[query] ?? []) {
        add(found, audio.audioId, style);
        if (audio.artist) add(artists, artistKey(audio.artist), style);
      }
    }
  }
  const styles = Object.keys(searches).length;

  const fitting = (style: MusicProfile, extra: readonly string[]) => {
    const queries = [
      ...extra.map((query) => ({ query, weight: SEARCH_WEIGHTS[0] })),
      ...searches[style].map((query, i) => ({
        query,
        weight: SEARCH_WEIGHTS[Math.min(i, SEARCH_WEIGHTS.length - 1)],
      })),
    ].filter(
      // A genre the style searches anyway counts once, as the first.
      (search, i, all) => all.findIndex((s) => s.query === search.query) === i,
    );
    const tracks = new Map<
      string,
      { audio: InstagramAudio; fit: number; best: number; query: string }
    >();
    const byArtist = new Map<string, Set<string>>();
    for (const { query, weight } of queries) {
      for (const [rank, audio] of (catalog.searches[query] ?? []).entries()) {
        const value = weight * position(rank);
        const track = tracks.get(audio.audioId) ?? {
          audio,
          fit: 0,
          best: 0,
          query,
        };
        track.fit += value;
        if (value > track.best) {
          track.best = value;
          track.query = query;
        }
        tracks.set(audio.audioId, track);
        if (audio.artist) add(byArtist, artistKey(audio.artist), audio.audioId);
      }
    }
    const picks: InstagramMusicPick[] = [];
    for (const { audio, fit, query } of tracks.values()) {
      if (!usable(audio)) continue;
      const spread = Math.max(1, found.get(audio.audioId)?.size ?? 0);
      const rarity = Math.log((1 + styles) / (1 + spread));
      const artist = audio.artist ? artistKey(audio.artist) : null;
      const sameArtist = artist ? (byArtist.get(artist)?.size ?? 1) - 1 : 0;
      // An artist the other styles' searches never find makes the style's
      // music (a folk band's whole album); a library's house artist doesn't.
      const artistFit =
        artist && (artists.get(artist)?.size ?? 0) <= 1
          ? Math.min(WEIGHTS.artistMax, WEIGHTS.artist * sameArtist)
          : 0;
      const title = normalizeText(audio.title);
      const titleFit = queries.some(({ query }) =>
        new RegExp(`\\b${normalizeText(query)}\\b`).test(title),
      )
        ? WEIGHTS.title
        : 0;
      const related = fit * rarity + artistFit + titleFit;
      if (related < MIN_FIT) continue;
      picks.push({
        audio,
        query,
        trending: trendRank.has(audio.audioId),
        profile: style,
        score: related + extras(audio),
      });
    }
    return best(picks);
  };

  return (
    fitting(profile, extraSearches) ??
    (profile === 'general' ? null : fitting('general', [])) ??
    best(
      catalog.trending.filter(usable).map((audio) => ({
        audio,
        query: 'trending',
        trending: true,
        profile: null,
        score: extras(audio),
      })),
    )
  );
}

function best(picks: InstagramMusicPick[]): InstagramMusicPick | null {
  return picks.reduce<InstagramMusicPick | null>(
    (top, pick) => (top === null || pick.score > top.score ? pick : top),
    null,
  );
}

function add<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key) ?? new Set<V>();
  set.add(value);
  map.set(key, set);
}

/* "Disco Love (Instrumental)" is "Disco Love". */
function songKey(title: string): string {
  return normalizeText(
    title.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\bfeat\b.*$/i, ''),
  );
}

/* "Adam Griffith, Austin Woodward" and "Adam Griffith" are one artist. */
function artistKey(artist: string): string {
  return normalizeText(artist.split(/,|&|\bfeat\b/i)[0]);
}

/**
 * The searches SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES sets, over the
 * defaults: a JSON object of style to searches, e.g. {"tavern":["narodna"]}.
 * Styles left out keep theirs; anything unreadable is a warning.
 */
export function parseMusicSearches(value: string | undefined): {
  searches: Record<MusicProfile, readonly string[]>;
  warning: string | null;
} {
  const searches = { ...INSTAGRAM_MUSIC_SEARCHES };
  if (!value?.trim()) return { searches, warning: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { searches, warning: 'is not JSON' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { searches, warning: 'is not a JSON object' };
  }
  const invalid: string[] = [];
  for (const [style, queries] of Object.entries(parsed)) {
    const list = Array.isArray(queries)
      ? queries
          .filter((q): q is string => typeof q === 'string')
          .map((q) => q.trim())
          .filter(Boolean)
      : [];
    if (style in INSTAGRAM_MUSIC_SEARCHES && list.length > 0) {
      searches[style as MusicProfile] = list;
    } else {
      invalid.push(style);
    }
  }
  return {
    searches,
    warning: invalid.length > 0 ? `left out ${invalid.join(', ')}` : null,
  };
}
