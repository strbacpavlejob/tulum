import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { downloadPicture } from '../common/download-picture';
import { R2Service, StoredObjectInfo } from '../r2/r2.service';
import {
  bundledDanceAssets,
  MascotAsset,
  MascotOverrides,
  parseMascotAssets,
} from './mascot-library';
import { MusicLibrary, MusicTrack, parseMusicLibrary } from './music-library';
import { BUNDLED_DANCES_DIR } from './video-public-dir';
import { VIDEO_CACHE_DIR } from './video-renderer.service';

/*
 * The permanent assets in R2 (social-media/assets/ by default): animated
 * capybaras under mascots/, music and its library.json under music/. They
 * are uploaded by hand; the API only reads them, and keeps a copy of each
 * file it uses on local disk, named by its key and ETag, so a file is
 * downloaded once per version while the container lives.
 */

export interface AssetLibrary {
  mascots: MascotAsset[];
  mascotOverrides: MascotOverrides;
  music: MusicLibrary;
  /** The music library's files in R2, by file name under music/. */
  musicFiles: Map<string, StoredObjectInfo>;
}

export interface CachedFile {
  /** On this machine. */
  path: string;
  /** In the bundle's public folder, as the props name it. */
  publicPath: string;
}

export type PosterDownload =
  | { path: string; width: number; height: number }
  | { error: string };

const ASSET_CACHE_DIR = path.join(VIDEO_CACHE_DIR, 'assets');

/* An empty library when R2 isn't set up or the files aren't there yet. */
const EMPTY_LIBRARY: AssetLibrary = {
  mascots: [],
  mascotOverrides: {},
  music: parseMusicLibrary({}),
  musicFiles: new Map(),
};

@Injectable()
export class SocialVideoAssetsService {
  private readonly logger = new Logger(SocialVideoAssetsService.name);

  constructor(private readonly r2Service: R2Service) {}

  /** What is in the assets folder now. Listing it is one or two requests. */
  async library(assetsPrefix: string): Promise<AssetLibrary> {
    if (!this.r2Service.isConfigured()) return EMPTY_LIBRARY;
    const objects = await this.r2Service.listObjects(assetsPrefix);
    const musicRoot = `${assetsPrefix}music/`;
    const musicFiles = new Map(
      objects
        .filter((object) => object.key.startsWith(musicRoot))
        .map((object) => [object.key.slice(musicRoot.length), object]),
    );

    const music = parseMusicLibrary(
      await this.readJson(`${musicRoot}library.json`),
    );
    const present = music.tracks.filter((track) => musicFiles.has(track.file));
    for (const track of music.tracks) {
      if (!musicFiles.has(track.file)) {
        music.invalid.push(`${track.id}: music/${track.file} is not in R2`);
      }
    }

    const overrides = await this.readJson(
      `${assetsPrefix}mascots/manifest.json`,
    );
    return {
      mascots: parseMascotAssets(objects, assetsPrefix),
      mascotOverrides:
        overrides && typeof overrides === 'object' && !Array.isArray(overrides)
          ? (overrides as MascotOverrides)
          : {},
      music: { ...music, tracks: present },
      musicFiles,
    };
  }

  /** The dances shipped with the API, one asset per category each. */
  async bundledMascots(): Promise<MascotAsset[]> {
    const manifest = await readFile(
      path.join(BUNDLED_DANCES_DIR, 'manifest.json'),
      'utf8',
    );
    return bundledDanceAssets(JSON.parse(manifest));
  }

  /** A local copy of an animation. */
  mascotFile(asset: MascotAsset): Promise<CachedFile> {
    return this.cached(asset.key, asset.etag);
  }

  /** A local copy of a track. */
  trackFile(
    track: MusicTrack,
    assetsPrefix: string,
    files: Map<string, StoredObjectInfo>,
  ): Promise<CachedFile> {
    const object = files.get(track.file);
    return this.cached(
      `${assetsPrefix}music/${track.file}`,
      object?.etag ?? null,
    );
  }

  /**
   * An event's poster in a render's folder, checked and measured: the scene
   * keeps its proportions.
   */
  async poster(
    url: string,
    dir: string,
    name: string,
  ): Promise<PosterDownload> {
    const download = await downloadPicture(url);
    if (!('picture' in download)) return { error: download.error };
    try {
      // A JPEG, upright, without alpha: what the renderer reads fastest.
      const { data, info } = await sharp(download.picture)
        .rotate()
        .flatten({ background: '#140a30' })
        .jpeg({ quality: 90 })
        .toBuffer({ resolveWithObject: true });
      const file = path.join(dir, `${name}.jpg`);
      await writeFile(file, data);
      return { path: file, width: info.width, height: info.height };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  /* Downloads an object once per ETag; the file name keeps its extension,
   * which the renderer goes by. */
  private async cached(key: string, etag: string | null): Promise<CachedFile> {
    const name = `${createHash('sha1')
      .update(`${key}:${etag ?? ''}`)
      .digest('hex')
      .slice(0, 20)}${path.extname(key).toLowerCase()}`;
    const file = path.join(ASSET_CACHE_DIR, name);
    if (!existsSync(file)) {
      const body = await this.r2Service.getObject(key);
      if (!body) throw new Error(`${key} is not in R2`);
      await mkdir(ASSET_CACHE_DIR, { recursive: true });
      const partial = `${file}.${process.pid}.part`;
      await writeFile(partial, body);
      await rename(partial, file);
    }
    return { path: file, publicPath: `media/${name}` };
  }

  private async readJson(key: string): Promise<unknown> {
    try {
      const body = await this.r2Service.getObject(key);
      return body ? (JSON.parse(body.toString('utf8')) as unknown) : null;
    } catch (error) {
      this.logger.warn(
        `social-videos.asset-unreadable ${JSON.stringify({ key, error: error instanceof Error ? error.message : String(error) })}`,
      );
      return null;
    }
  }
}
