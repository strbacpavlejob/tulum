/**
 * Reading the permanent assets from R2: the listing, the two JSON files,
 * the local copies (downloaded once per version) and the posters. R2 is a
 * fake; the cache is a real folder under the system's temp directory.
 */
import { tmpdir } from 'node:os';
import { describe, expect, it, jest } from '@jest/globals';
import sharp from 'sharp';
import * as downloads from '../common/download-picture';
import { R2Service, StoredObjectInfo } from '../r2/r2.service';
import { SocialVideoAssetsService } from './social-video-assets.service';

const PREFIX = 'social-media/assets/';

function r2With(files: Record<string, string>, extra: StoredObjectInfo[] = []) {
  const getObject = jest.fn((key: string) =>
    Promise.resolve(key in files ? Buffer.from(files[key]) : null),
  );
  const r2 = {
    isConfigured: () => true,
    listObjects: jest.fn(() =>
      Promise.resolve([
        ...Object.keys(files).map((key) => ({
          key,
          size: files[key].length,
          etag: `etag-${files[key].length}`,
          lastModified: null,
        })),
        ...extra,
      ]),
    ),
    getObject,
  } as unknown as R2Service;
  return { service: new SocialVideoAssetsService(r2), getObject };
}

const LIBRARY = JSON.stringify({
  tracks: [
    {
      id: 'here',
      file: 'here.mp3',
      title: 'Here',
      artist: 'A',
      license: { name: 'CC0', commercialUse: true, platforms: ['instagram'] },
      durationSeconds: 60,
    },
    {
      id: 'missing',
      file: 'missing.mp3',
      title: 'Missing',
      artist: 'B',
      license: { name: 'CC0', commercialUse: true, platforms: ['instagram'] },
      durationSeconds: 60,
    },
  ],
});

describe('SocialVideoAssetsService', () => {
  it('lists the animations, the tracks whose files are there, and the manifest', async () => {
    const { service } = setupLibrary();

    const library = await service.library(PREFIX);

    expect(library.mascots.map((m) => `${m.category}/${m.name}`)).toEqual([
      'club/disco',
    ]);
    expect(library.mascotOverrides).toEqual({ 'club/disco': { height: 400 } });
    expect(library.music.tracks.map((t) => t.id)).toEqual(['here']);
    expect(library.music.invalid).toEqual([
      'missing: music/missing.mp3 is not in R2',
    ]);
  });

  it('works with neither JSON file', async () => {
    const { service } = r2With({});

    const library = await service.library(PREFIX);

    expect(library.music.tracks).toEqual([]);
    expect(library.mascotOverrides).toEqual({});
  });

  it('downloads a file once per version, under its own extension', async () => {
    const key = `${PREFIX}mascots/club/disco-${Date.now()}.webm`;
    const { service, getObject } = r2With({ [key]: 'webm bytes' });
    const asset = {
      key,
      etag: 'v1',
      category: 'club' as const,
      name: 'disco',
      format: 'webm' as const,
    };

    const first = await service.mascotFile(asset);
    const second = await service.mascotFile(asset);
    const changed = await service.mascotFile({ ...asset, etag: 'v2' });

    expect(first).toEqual(second);
    expect(first.publicPath).toMatch(/^media\/[0-9a-f]{20}\.webm$/);
    expect(changed.publicPath).not.toBe(first.publicPath);
    expect(getObject).toHaveBeenCalledTimes(2);
  });

  it('turns a poster into an upright JPEG and keeps its size', async () => {
    const png = await sharp({
      create: { width: 800, height: 1000, channels: 4, background: '#ff7a59' },
    })
      .png()
      .toBuffer();
    jest
      .spyOn(downloads, 'downloadPicture')
      .mockResolvedValueOnce({ picture: png })
      .mockResolvedValueOnce({ error: 'HTTP 404', gone: true });
    const { service } = r2With({});
    const dir = tmpdir();

    const poster = await service.poster(
      'https://img/x.webp',
      dir,
      `p-${Date.now()}`,
    );
    const missing = await service.poster('https://img/y.webp', dir, 'q');

    expect(poster).toMatchObject({ width: 800, height: 1000 });
    if ('path' in poster) {
      expect((await sharp(poster.path).metadata()).format).toBe('jpeg');
    }
    expect(missing).toEqual({ error: 'HTTP 404' });
  });
});

function setupLibrary() {
  return r2With({
    [`${PREFIX}mascots/club/disco.webm`]: 'webm',
    [`${PREFIX}mascots/manifest.json`]: JSON.stringify({
      'club/disco': { height: 400 },
    }),
    [`${PREFIX}music/library.json`]: LIBRARY,
    [`${PREFIX}music/here.mp3`]: 'mp3',
  });
}
