import { mkdir, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import { VideoRendererService } from '../../src/social-videos/video-renderer.service';
import { STUDIO_PRESETS } from '../fixtures';

/*
 * Renders a preset (default week-5-still-music) to video-composition/out/<id>.mp4
 * through the same forked worker the API uses, from the fixtures that
 * prepare-studio.ts makes, and prints the time and peak memory it took.
 * Nothing is uploaded and nothing is read from the database.
 *
 *   pnpm --filter tulum-api video:sample [preset-id]
 */

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const OUT_DIR = path.join(__dirname, '..', 'out');

async function main(): Promise<void> {
  const id = process.argv[2] ?? 'week-5-still-music';
  const preset = STUDIO_PRESETS.find((p) => p.id === id);
  if (!preset) {
    throw new Error(
      `No preset ${id}; one of ${STUDIO_PRESETS.map((p) => p.id).join(', ')}`,
    );
  }
  await mkdir(OUT_DIR, { recursive: true });
  const fixtures = await readdir(path.join(PUBLIC_DIR, 'fixtures'), {
    recursive: true,
  });
  const files = fixtures
    .filter((file) => path.extname(file) !== '')
    .map((file) => ({
      from: path.join(PUBLIC_DIR, 'fixtures', file),
      to: path.join('fixtures', file),
    }));

  const started = Date.now();
  let shown = -1;
  const result = await new VideoRendererService().render(
    {
      files,
      temporary: [],
      props: preset.props,
      videoPath: path.join(OUT_DIR, `${id}.mp4`),
      coverPath: path.join(OUT_DIR, `${id}-cover.jpg`),
      coverFrame: Math.round(preset.props.timeline.introFrames * 0.75),
      concurrency: Number(process.env.SOCIAL_VIDEO_RENDER_CONCURRENCY ?? 1),
      timeoutMs: 10 * 60_000,
      licenseKey: null,
      production: false,
      gl: process.env.SOCIAL_VIDEO_CHROMIUM_GL === 'swangle' ? 'swangle' : null,
      parallelEncoding: process.env.SOCIAL_VIDEO_PARALLEL_ENCODING === 'true',
    },
    (stage, progress) => {
      const step = Math.floor(progress * 10);
      if (stage === 'render' && step !== shown) {
        shown = step;
        console.log(`render ${step * 10}%`);
      } else if (stage !== 'render' && progress >= 1) {
        console.log(`${stage} done`);
      }
    },
  );
  console.log(
    JSON.stringify(
      { ...result, wallMs: Date.now() - started, preset: id },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
