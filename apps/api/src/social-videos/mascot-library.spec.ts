import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import {
  bundledDanceAssets,
  MascotAsset,
  mascotVariations,
  parseMascotAssets,
  pickMascots,
  stillMascotPath,
  videoMascot,
} from './mascot-library';

const PREFIX = 'social-media/assets/';

const object = (key: string, size = 1000) => ({
  key: `${PREFIX}${key}`,
  etag: `etag-${key}`,
  size,
});

const asset = (category: string, name: string, format = 'webm') =>
  ({
    key: `${PREFIX}mascots/${category}/${name}.${format}`,
    etag: null,
    category,
    name,
    format,
  }) as MascotAsset;

describe('parseMascotAssets', () => {
  it('reads animations by category and format', () => {
    const assets = parseMascotAssets(
      [
        object('mascots/club/disco.webm'),
        object('mascots/club/disco.gif'),
        object('mascots/event_venue/headphones.GIF'),
        object('mascots/dating/hearts.webm'),
      ],
      PREFIX,
    );

    expect(assets.map((a) => `${a.category}/${a.name}.${a.format}`)).toEqual([
      'club/disco.webm',
      'club/disco.gif',
      'event_venue/headphones.gif',
      'dating/hearts.webm',
    ]);
  });

  it('leaves out unknown categories, other files, nested folders and huge files', () => {
    expect(
      parseMascotAssets(
        [
          object('mascots/stadium/wave.webm'),
          object('mascots/club/notes.txt'),
          object('mascots/club/old/disco.webm'),
          object('mascots/manifest.json'),
          object('music/club/disco.webm'),
          object('mascots/club/huge.webm', 20 * 1024 * 1024),
        ],
        PREFIX,
      ),
    ).toEqual([]);
  });
});

describe('mascotVariations', () => {
  it('keeps one file per animation, in the preferred format', () => {
    const assets = [
      asset('club', 'disco', 'gif'),
      asset('club', 'disco', 'webm'),
      asset('bar', 'cocktail', 'gif'),
    ];

    expect(
      mascotVariations(assets, 'webm').map((a) => `${a.name}.${a.format}`),
    ).toEqual(['cocktail.gif', 'disco.webm']);
    expect(
      mascotVariations(assets, 'gif').map((a) => `${a.name}.${a.format}`),
    ).toEqual(['cocktail.gif', 'disco.gif']);
  });

  it('leaves out animations the manifest disables', () => {
    expect(
      mascotVariations([asset('club', 'disco')], 'webm', {
        'club/disco': { disabled: true },
      }),
    ).toEqual([]);
  });
});

describe('bundledDanceAssets', () => {
  it('gives each dance one asset per known category, sharing its key', () => {
    const assets = bundledDanceAssets({
      dances: [
        {
          id: 'air-guitar',
          name: 'Air guitar',
          file: 'air-guitar.webm',
          categories: ['event_venue', 'nowhere'],
          genres: ['rock'],
        },
        {
          id: 'twist',
          name: 'Twist',
          file: 'twist.webm',
          categories: ['bar', 'restaurant'],
        },
        { id: 'Bad Id', name: 'x', file: 'x.webm', categories: ['bar'] },
      ],
    });

    expect(assets).toEqual([
      {
        key: 'bundled/dances/air-guitar.webm',
        etag: null,
        category: 'event_venue',
        name: 'air-guitar',
        format: 'webm',
        publicPath: 'mascots/dances/air-guitar.webm',
        genres: ['rock'],
      },
      expect.objectContaining({ category: 'bar', name: 'twist', genres: [] }),
      expect.objectContaining({ category: 'restaurant', name: 'twist' }),
    ]);
  });

  it('reads nothing from a manifest without dances', () => {
    expect(bundledDanceAssets(null)).toEqual([]);
    expect(bundledDanceAssets({ dances: 'none' })).toEqual([]);
  });
});

describe('the bundled manifest', () => {
  it('ends every video on the heart-hands dance', () => {
    const manifest = JSON.parse(
      readFileSync(
        path.join(__dirname, '../../assets/social-videos/dances/manifest.json'),
        'utf8',
      ),
    ) as unknown;
    const picks = pickMascots(
      [{ scene: 'outro' }],
      bundledDanceAssets(manifest),
    );

    expect(picks[0]?.name).toBe('heart-hands');
  });
});

describe('pickMascots', () => {
  const variations = [
    asset('intro', 'wave'),
    asset('club', 'disco'),
    asset('club', 'dj'),
    asset('general', 'idle'),
    asset('dating', 'hearts'),
  ];

  it("gives each scene its category's animation, falling back to general", () => {
    const picks = pickMascots(
      [
        { scene: 'intro' },
        { scene: 'event', venueType: 'club' },
        { scene: 'event', venueType: 'cafe' },
        { scene: 'outro' },
      ],
      variations,
      { random: () => 0 },
    );

    expect(picks.map((p) => p?.key.split('mascots/')[1])).toEqual([
      'intro/wave.webm',
      'club/disco.webm',
      'general/idle.webm',
      'dating/hearts.webm',
    ]);
  });

  it("avoids the last videos' animations and repeats within a video", () => {
    const picks = pickMascots(
      [
        { scene: 'event', venueType: 'club' },
        { scene: 'event', venueType: 'club' },
        { scene: 'event', venueType: 'club' },
      ],
      variations,
      {
        recentKeys: new Set([`${PREFIX}mascots/club/disco.webm`]),
        random: () => 0,
      },
    );

    // The third takes any, once every one has been used.
    expect(picks.map((p) => p?.name)).toEqual(['dj', 'disco', 'disco']);
  });

  it("prefers a fresh dance that suits the event's music", () => {
    const dances = bundledDanceAssets({
      dances: [
        {
          id: 'robot',
          name: 'Robot',
          file: 'robot.webm',
          categories: ['club'],
          genres: ['techno'],
        },
        {
          id: 'dab',
          name: 'Dab',
          file: 'dab.webm',
          categories: ['club'],
          genres: ['hip-hop'],
        },
      ],
    });
    const club = { scene: 'event' as const, venueType: 'club' as const };

    expect(
      pickMascots([{ ...club, genres: ['hip-hop'] }], dances, {
        random: () => 0,
      })[0]?.name,
    ).toBe('dab');
    // A recently used match gives way to a fresh dance.
    expect(
      pickMascots([{ ...club, genres: ['hip-hop'] }], dances, {
        recentKeys: new Set(['bundled/dances/dab.webm']),
        random: () => 0,
      })[0]?.name,
    ).toBe('robot');
  });

  it('picks nothing when no category has an animation', () => {
    expect(pickMascots([{ scene: 'event', venueType: 'tavern' }], [])).toEqual([
      null,
    ]);
  });
});

describe('videoMascot', () => {
  it('falls back to the still capybara of the venue type', () => {
    const slot = { scene: 'event' as const, venueType: 'event_venue' as const };

    expect(videoMascot(slot, null, null)).toEqual({
      src: 'mascots/mascot-event-venue.webp',
      format: 'still',
      height: 510,
      placement: 'center',
    });
    expect(stillMascotPath({ scene: 'intro' })).toBe(
      'mascots/mascot-week.webp',
    );
    expect(stillMascotPath({ scene: 'outro' })).toBe('mascots/mascot-app.webp');
  });

  it('uses the still one when the animation did not download', () => {
    expect(
      videoMascot({ scene: 'intro' }, asset('intro', 'wave'), null).format,
    ).toBe('still');
  });

  it("takes the manifest's size and side for an animation", () => {
    expect(
      videoMascot(
        { scene: 'event', venueType: 'club' },
        asset('club', 'disco'),
        'media/abc.webm',
        { overrides: { 'club/disco': { height: 420, placement: 'right' } } },
      ),
    ).toEqual({
      src: 'media/abc.webm',
      format: 'webm',
      height: 420,
      placement: 'right',
    });
  });
});
