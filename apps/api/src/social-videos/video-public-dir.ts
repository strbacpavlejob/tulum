import { copyFile, mkdir, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import { BUNDLED_DANCES_PUBLIC_DIR } from './mascot-library';

/*
 * What the video composition loads from its public folder on every render:
 * Nunito (video-composition/fonts.ts), the dancing capybaras shipped with the
 * API, and the still capybaras of the Instagram slides, the fallback when no
 * animation fits. A render's own files (posters, animations from R2 and
 * music) are added to the bundle's copy of the folder by the render worker.
 */

const FONT_SUBSETS = ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext'];
const FONT_WEIGHTS = [800, 900];

/** apps/api, from src/social-videos and from dist/social-videos. */
export const API_DIR = path.join(__dirname, '..', '..');

/** The composition's sources. */
export const COMPOSITION_DIR = path.join(API_DIR, 'video-composition');

const STILL_MASCOTS_DIR = path.join(API_DIR, 'assets', 'instagram-posts');

/** The bundled dances: <id>.webm and manifest.json (mascot-library.ts). */
export const BUNDLED_DANCES_DIR = path.join(
  API_DIR,
  'assets',
  'social-videos',
  'dances',
);

/**
 * Copies the fonts and capybaras into dir (fonts/, mascots/ and
 * mascots/dances/).
 */
export async function preparePublicDir(dir: string): Promise<void> {
  const fontsDir = path.join(dir, 'fonts');
  const mascotsDir = path.join(dir, 'mascots');
  const dancesDir = path.join(dir, BUNDLED_DANCES_PUBLIC_DIR);
  await mkdir(fontsDir, { recursive: true });
  await mkdir(dancesDir, { recursive: true });

  const nunito = path.join(
    path.dirname(require.resolve('@fontsource/nunito/package.json')),
    'files',
  );
  for (const subset of FONT_SUBSETS) {
    for (const weight of FONT_WEIGHTS) {
      const file = `nunito-${subset}-${weight}-normal.woff2`;
      await copyFile(path.join(nunito, file), path.join(fontsDir, file));
    }
  }
  for (const file of await readdir(STILL_MASCOTS_DIR)) {
    if (file.endsWith('.webp')) {
      await copyFile(
        path.join(STILL_MASCOTS_DIR, file),
        path.join(mascotsDir, file),
      );
    }
  }
  for (const file of await readdir(BUNDLED_DANCES_DIR)) {
    if (file.endsWith('.webm')) {
      await copyFile(
        path.join(BUNDLED_DANCES_DIR, file),
        path.join(dancesDir, file),
      );
    }
  }
}
