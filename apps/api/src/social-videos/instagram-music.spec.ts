import { describe, expect, it } from '@jest/globals';
import type { InstagramAudio } from '../instagram-posts/instagram-graph.service';
import {
  genreSearches,
  INSTAGRAM_MUSIC_SEARCHES,
  MusicCatalog,
  parseMusicSearches,
  pickInstagramMusic,
} from './instagram-music';

/* Tracks like the ones Instagram's library answered on 1 December 2026. */
function track(
  audioId: string,
  title: string,
  artist: string | null = 'Library Artist',
  seconds: number | null = 180,
): InstagramAudio {
  return {
    audioId,
    title,
    artist,
    durationMs: seconds === null ? null : seconds * 1000,
    coverUrl: null,
    previewUrl: null,
  };
}

const VECHERAI = track('vecherai', 'Vecherai Rado', 'Azam Ali');
const BIRCH = track('birch', 'Birch Tree', 'Ljova and the Kontraband');
const MUROMETS = track('muromets', 'Muromets Path', 'Ljova and the Kontraband');
const BLACK_BROWED = track(
  'black-browed',
  'Black Browed',
  'Ljova and the Kontraband',
);
const SOULSTICE = track('soulstice', 'Soulstice', 'CALIDAD');
const PIANO_HOPE = track('piano-hope', 'Piano Hope', 'Sam Marshall');
// Popular tracks the library returns for any keyword.
const MAKE_MY_DAY = track('make-my-day', 'Make My Day', 'Marshall Rogalski');
const GOOD_TIME = track('good-time', 'Good Time', 'Alex Blue');
const NEON = track('neon', 'Neon Circuit', 'Adam Griffith');
const SHIZUKA = track('shizuka', 'Shizuka', 'Adam Griffith, Austin Woodward');
const DISCO_NIGHTS = track('disco-nights', 'Disco Nights', 'Scott Dugdale');
const LOFI = track('lofi-street', 'Lofi Street', 'bbox');
const JAZZ_CAFE = track('jazz-cafe', 'Jazz Café Conundrum', 'Global Genius');
const FIRE = track('fire', 'Fire', 'Tony Dark Eyes', 163);
const SHORT_HIT = track('short', 'The Vibe', 'Giulio Cercato', 15);

function catalog(overrides: Partial<MusicCatalog> = {}): MusicCatalog {
  return {
    fetchedAt: '2026-12-01T08:00:00Z',
    trending: [SHORT_HIT, FIRE, GOOD_TIME],
    searches: {
      narodna: [SOULSTICE, VECHERAI, BIRCH, MUROMETS, BLACK_BROWED],
      bulgarian: [PIANO_HOPE, VECHERAI],
      balkan: [],
      accordion: [],
      folk: [],
      techno: [SHIZUKA, MAKE_MY_DAY],
      house: [NEON, LOFI, GOOD_TIME],
      edm: [],
      electronic: [MAKE_MY_DAY, SHIZUKA],
      disco: [DISCO_NIGHTS, MAKE_MY_DAY],
      funk: [GOOD_TIME],
      groove: [],
      'hip hop': [],
      lofi: [LOFI, GOOD_TIME],
      acoustic: [],
      chill: [GOOD_TIME],
      coffee: [GOOD_TIME],
      jazz: [JAZZ_CAFE, GOOD_TIME, LOFI],
      'bossa nova': [],
      lounge: [],
      romantic: [],
      rock: [MAKE_MY_DAY, GOOD_TIME],
      indie: [],
      pop: [MAKE_MY_DAY],
      party: [MAKE_MY_DAY, GOOD_TIME],
      dance: [MAKE_MY_DAY, FIRE],
      upbeat: [MAKE_MY_DAY],
      summer: [GOOD_TIME],
      ...overrides.searches,
    },
    ...(overrides.trending ? { trending: overrides.trending } : {}),
  };
}

const pick = (
  profile: Parameters<typeof pickInstagramMusic>[1]['profile'],
  options: Partial<Parameters<typeof pickInstagramMusic>[1]> = {},
  music = catalog(),
) =>
  pickInstagramMusic(music, {
    profile,
    searches: INSTAGRAM_MUSIC_SEARCHES,
    minSeconds: 23,
    random: () => 0,
    ...options,
  });

describe('pickInstagramMusic', () => {
  it('gives taverns the Balkan folk their searches find', () => {
    const chosen = pick('tavern');

    expect(chosen).toMatchObject({
      audio: { audioId: 'vecherai' },
      profile: 'tavern',
      query: 'narodna',
      trending: false,
    });
  });

  it("prefers a folk band's album to a track found once, once the first pick was used", () => {
    const chosen = pick('tavern', { recentAudioIds: ['vecherai'] });

    expect(chosen?.audio.artist).toBe('Ljova and the Kontraband');
  });

  it('counts a track less the more styles find it', () => {
    // Make My Day comes first for techno too, but every style finds it.
    expect(pick('club')?.audio.audioId).toBe('shizuka');
    expect(pick('bar')?.audio.audioId).toBe('disco-nights');
    expect(pick('restaurant')?.audio.audioId).toBe('jazz-cafe');
  });

  it('picks the trending track among those that fit', () => {
    const trendingNeon = catalog({ trending: [NEON, FIRE] });

    expect(pick('club', {}, trendingNeon)).toMatchObject({
      audio: { audioId: 'neon' },
      trending: true,
    });
  });

  it('never picks a track shorter than the video, or one for a different mood', () => {
    const music = catalog({
      searches: {
        lofi: [SHORT_HIT, track('sleep', 'Deep Sleep Lofi'), LOFI],
      },
    });

    expect(pick('cafe', {}, music)?.audio.audioId).toBe('lofi-street');
  });

  it('avoids the last videos’ tracks', () => {
    expect(pick('club', { recentAudioIds: ['shizuka'] })?.audio.audioId).toBe(
      'neon',
    );
  });

  it('takes another version of a recent song for the song', () => {
    const instrumental = track('disco-love-i', 'Disco Love (Instrumental)');
    const vocal = track('disco-love', 'Disco Love (feat. Someone)');
    const music = catalog({
      searches: { disco: [instrumental, vocal, DISCO_NIGHTS] },
    });

    const next = pick(
      'bar',
      {
        recentAudioIds: ['disco-love-i'],
        recentTitles: ['Disco Love (Instrumental)'],
      },
      music,
    );

    expect(next?.audio.audioId).toBe('disco-nights');
  });

  it('counts a concert’s genres as its first searches', () => {
    const chosen = pick('event_venue', { extraSearches: ['jazz'] });

    expect(chosen).toMatchObject({
      audio: { audioId: 'jazz-cafe' },
      query: 'jazz',
    });
  });

  it('falls back to the general style, then to the most trending track', () => {
    const general = pick(
      'tavern',
      {},
      catalog({ searches: { narodna: [], bulgarian: [] } }),
    );
    expect(general).toMatchObject({ profile: 'general' });

    const empty = Object.fromEntries(
      Object.values(INSTAGRAM_MUSIC_SEARCHES)
        .flat()
        .map((query) => [query, [] as InstagramAudio[]]),
    );
    const trending = pick('tavern', {}, catalog({ searches: empty }));
    // The most trending track is too short; the next one plays it out.
    expect(trending).toMatchObject({
      audio: { audioId: 'fire' },
      query: 'trending',
      profile: null,
    });

    expect(
      pick('tavern', {}, catalog({ searches: empty, trending: [SHORT_HIT] })),
    ).toBeNull();
  });
});

describe('genreSearches', () => {
  it("searches for a concert's genres, folk as narodna", () => {
    expect(
      genreSearches(['jazz', 'folk', 'balkan', 'hip-hop', 'opera']),
    ).toEqual(['jazz', 'narodna', 'hip hop']);
  });
});

describe('parseMusicSearches', () => {
  it('keeps the defaults without a value', () => {
    expect(parseMusicSearches(undefined)).toEqual({
      searches: INSTAGRAM_MUSIC_SEARCHES,
      warning: null,
    });
  });

  it('replaces the styles it names', () => {
    const { searches, warning } = parseMusicSearches(
      '{"tavern":["narodna"," kafana ",""],"club":[]}',
    );

    expect(warning).toBe('left out club');
    expect(searches.tavern).toEqual(['narodna', 'kafana']);
    expect(searches.club).toBe(INSTAGRAM_MUSIC_SEARCHES.club);
  });

  it('warns about values it cannot read', () => {
    expect(parseMusicSearches('tavern=narodna').warning).toBe('is not JSON');
    expect(parseMusicSearches('["narodna"]').warning).toBe(
      'is not a JSON object',
    );
  });
});
