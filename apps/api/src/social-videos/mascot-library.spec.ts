import { describe, expect, it } from '@jest/globals';
import {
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
      height: 340,
      placement: 'left',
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
