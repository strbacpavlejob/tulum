import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_STYLES,
  ineligibility,
  manualSoundHint,
  MusicLibrary,
  musicProfile,
  MusicTrack,
  parseMusicLibrary,
  pickTrack,
  scoreTrack,
  tagGenres,
  trackVolume,
} from './music-library';

function track(
  overrides: Partial<MusicTrack> & Pick<MusicTrack, 'id'>,
): MusicTrack {
  return {
    file: `${overrides.id}.mp3`,
    title: `Track ${overrides.id}`,
    artist: 'Someone',
    license: {
      name: 'CC BY 4.0',
      commercialUse: true,
      attribution: null,
      platforms: ['instagram', 'tiktok'],
    },
    genres: [],
    moods: [],
    bpm: null,
    firstBeatSeconds: null,
    energy: null,
    durationSeconds: 180,
    highlightStartSeconds: 0,
    loudnessLufs: null,
    regions: [],
    trending: false,
    default: false,
    disabled: false,
    ...overrides,
  };
}

const library = (tracks: MusicTrack[]): MusicLibrary => ({
  tracks,
  styles: DEFAULT_STYLES,
  invalid: [],
});

const noJitter = () => 0;

describe('parseMusicLibrary', () => {
  it('reads valid tracks with defaults and lists the invalid ones', () => {
    const parsed = parseMusicLibrary({
      tracks: [
        {
          id: 'night-drive',
          file: 'night-drive.mp3',
          title: 'Night Drive',
          artist: 'Someone',
          license: {
            name: 'CC BY 4.0',
            commercialUse: true,
            attribution: 'Night Drive by Someone (CC BY 4.0)',
            platforms: ['instagram', 'tiktok'],
          },
          genres: ['house'],
          bpm: 124,
          durationSeconds: 182,
        },
        {
          id: 'no-license',
          file: 'x.mp3',
          title: 'X',
          artist: 'Y',
          durationSeconds: 60,
        },
        {
          id: 'bad-platform',
          file: 'y.mp3',
          title: 'Y',
          artist: 'Z',
          durationSeconds: 60,
          license: { name: 'x', commercialUse: true, platforms: ['youtube'] },
        },
      ],
      styles: {
        club: {
          genres: ['techno'],
          moods: ['dark'],
          bpm: [125, 140],
          energy: 0.9,
        },
        disco: { genres: [], moods: [], bpm: [1, 2], energy: 0 },
      },
    });

    expect(parsed.tracks.map((t) => t.id)).toEqual(['night-drive']);
    expect(parsed.tracks[0]).toMatchObject({
      moods: [],
      firstBeatSeconds: null,
      highlightStartSeconds: 0,
      trending: false,
      default: false,
    });
    expect(parsed.invalid).toHaveLength(3);
    expect(parsed.styles.club.genres).toEqual(['techno']);
    expect(parsed.styles.bar).toBe(DEFAULT_STYLES.bar);
  });

  it('reads nothing from a missing or broken file', () => {
    expect(parseMusicLibrary(null)).toMatchObject({ tracks: [], invalid: [] });
    expect(parseMusicLibrary({ tracks: 'x' }).tracks).toEqual([]);
  });
});

describe('licensing', () => {
  it('refuses tracks without commercial use', () => {
    const noncommercial = track({
      id: 'nc',
      license: {
        name: 'CC BY-NC',
        commercialUse: false,
        platforms: ['instagram', 'tiktok'],
      },
    });

    expect(ineligibility(noncommercial, ['instagram'])).toMatch(
      /no commercial use/,
    );
  });

  it("doesn't take a TikTok license for Instagram", () => {
    const tiktokOnly = track({
      id: 'cml',
      license: {
        name: 'TikTok CML',
        commercialUse: true,
        platforms: ['tiktok'],
      },
    });

    expect(ineligibility(tiktokOnly, ['tiktok'])).toBeNull();
    expect(ineligibility(tiktokOnly, ['instagram', 'tiktok'])).toBe(
      'license: not for instagram',
    );
    expect(
      pickTrack(library([tiktokOnly]), {
        profile: 'club',
        platforms: ['instagram', 'tiktok'],
      }),
    ).toEqual({
      source: 'none',
      reason: 'no track is licensed for every platform the video goes to',
    });
  });

  it('skips disabled tracks', () => {
    expect(ineligibility(track({ id: 'x', disabled: true }), [])).toBe(
      'disabled',
    );
  });
});

describe('scoring and picking', () => {
  const house = track({
    id: 'house',
    genres: ['House', 'electronic'],
    moods: ['energetic'],
    bpm: 126,
    energy: 0.85,
  });
  const lofi = track({
    id: 'lofi',
    genres: ['lo-fi'],
    moods: ['calm'],
    bpm: 80,
    energy: 0.3,
  });

  it('scores a club track above a café track for clubs, and the reverse', () => {
    const club = DEFAULT_STYLES.club;
    const cafe = DEFAULT_STYLES.cafe;

    expect(scoreTrack(house, club, { random: noJitter })).toBeGreaterThan(
      scoreTrack(lofi, club, { random: noJitter }),
    );
    expect(scoreTrack(lofi, cafe, { random: noJitter })).toBeGreaterThan(
      scoreTrack(house, cafe, { random: noJitter }),
    );
  });

  it('matches the genres an event names', () => {
    const jazz = track({ id: 'jazz', genres: ['jazz'] });
    const style = DEFAULT_STYLES.event_venue;

    expect(
      scoreTrack(jazz, style, { extraGenres: ['jazz'], random: noJitter }),
    ).toBeGreaterThan(scoreTrack(jazz, style, { random: noJitter }));
  });

  it('avoids the tracks of the last videos', () => {
    const other = track({ ...house, id: 'other-house' });

    const choice = pickTrack(library([house, other]), {
      profile: 'club',
      platforms: ['instagram'],
      recentTrackIds: ['house'],
      random: noJitter,
    });

    expect(choice).toMatchObject({
      source: 'library',
      track: { id: 'other-house' },
    });
  });

  it('prefers trending and Serbian tracks among equals', () => {
    const trending = track({ ...house, id: 'trending', trending: true });
    const local = track({ ...house, id: 'local', regions: ['RS'] });
    const style = DEFAULT_STYLES.club;

    expect(scoreTrack(trending, style, { random: noJitter })).toBeGreaterThan(
      scoreTrack(house, style, { random: noJitter }),
    );
    expect(scoreTrack(local, style, { random: noJitter })).toBeGreaterThan(
      scoreTrack(house, style, { random: noJitter }),
    );
  });

  it("uses Tulum's default track when nothing fits", () => {
    const fallback = track({ id: 'tulum-theme', default: true });

    expect(
      pickTrack(library([lofi, fallback]), {
        profile: 'club',
        platforms: ['instagram'],
        random: noJitter,
      }),
    ).toMatchObject({ source: 'default', track: { id: 'tulum-theme' } });
  });

  it('is silent without any track', () => {
    expect(
      pickTrack(library([]), { profile: 'general', platforms: ['instagram'] }),
    ).toEqual({ source: 'none', reason: 'the music library is empty' });
  });
});

describe('profiles, tags, volume and hints', () => {
  it("follows the venue type most of a theme's events share", () => {
    expect(musicProfile('clubs', ['club', 'club', 'club'])).toBe('club');
    expect(musicProfile('bars', ['bar', 'bar', 'tavern'])).toBe('bar');
    expect(musicProfile('food', ['restaurant', 'cafe'])).toBe('general');
    expect(musicProfile('week', ['club', 'bar'])).toBe('general');
    expect(musicProfile('tonight', ['club', 'club'])).toBe('club');
    expect(musicProfile('week', [])).toBe('general');
  });

  it('reads genres from tags, Serbian ones included', () => {
    expect(tagGenres(['Techno Night', 'džez', 'Starogradska muzika'])).toEqual([
      'techno',
      'jazz',
      'balkan',
    ]);
  });

  it('levels tracks to about -14 LUFS', () => {
    expect(trackVolume(track({ id: 'loud', loudnessLufs: -8 }))).toBe(0.5);
    expect(trackVolume(track({ id: 'quiet', loudnessLufs: -20 }))).toBe(1);
    expect(trackVolume(track({ id: 'unknown' }))).toBe(0.8);
  });

  it('suggests commercial trending sounds for the manual TikTok post', () => {
    const hint = manualSoundHint(DEFAULT_STYLES.club, [
      { title: 'Hit', artist: 'DJ', url: null, commercial: true },
      { title: 'Not cleared', artist: null, url: null, commercial: false },
    ]);

    expect(hint).toContain('"Hit" by DJ');
    expect(hint).not.toContain('Not cleared');
    expect(hint).toContain('120–145 BPM');
  });
});
