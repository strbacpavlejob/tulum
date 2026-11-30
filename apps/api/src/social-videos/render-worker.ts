import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import * as path from 'node:path';
import { API_DIR, COMPOSITION_DIR, preparePublicDir } from './video-public-dir';
import { SOCIAL_VIDEO_COMPOSITION, SocialVideoProps } from './video-props';

/*
 * Renders one video in a process of its own, forked by VideoRendererService,
 * so that Chrome, FFmpeg and webpack stay off the API's event loop and a
 * stuck render can be killed. It bundles the composition once per source
 * version (kept on disk until the container goes), copies the render's
 * files into the bundle's public folder, renders the MP4 and a JPEG cover,
 * and answers with what it made. Remotion is loaded only here.
 */

export interface RenderJob {
  /** A folder that outlives renders: the bundle and its public files. */
  cacheDir: string;
  /** Files copied into the bundle's public folder, by public path. */
  files: { from: string; to: string }[];
  /** Public paths deleted after the render (the posters). */
  temporary: string[];
  props: SocialVideoProps;
  videoPath: string;
  coverPath: string;
  coverFrame: number;
  concurrency: number;
  /** The worker stops the render itself after this long. */
  timeoutMs: number;
  /** A Remotion company license key, or null under the free license. */
  licenseKey: string | null;
  /** False for previews, which Remotion's usage count leaves out. */
  production: boolean;
  /**
   * Chrome's OpenGL: 'swangle' (software) lets transparent WebM capybaras
   * decode in the page; null leaves it to Chrome, and such videos are then
   * drawn frame by frame from FFmpeg instead.
   */
  gl: 'swangle' | null;
  /** Chrome and FFmpeg work at once: faster, but twice the memory. */
  parallelEncoding: boolean;
}

export interface RenderOutput {
  videoPath: string;
  coverPath: string;
  videoBytes: number;
  durationSeconds: number;
  /** Whether this render had to bundle the composition first. */
  bundled: boolean;
  bundleMs: number;
  renderMs: number;
  /** The worker's own peak memory (Chrome and FFmpeg are separate). */
  workerMaxRssMb: number;
}

export type WorkerMessage =
  | {
      type: 'progress';
      stage: 'browser' | 'bundle' | 'render';
      progress: number;
    }
  /* Chrome and the bundle are ready and the render's timeout starts. */
  | { type: 'started' }
  | { type: 'done'; output: RenderOutput }
  | { type: 'error'; error: string };

const ENTRY_POINT = path.join(COMPOSITION_DIR, 'index.ts');

/* The bundle imports these from src/ as well as video-composition/ (from
 * dist/ too:
 * the sources stay beside the build). */
const SHARED_SOURCES = [
  'src/social-videos/video-props.ts',
  'src/social-videos/video-timeline.ts',
  'src/instagram-posts/brand.ts',
].map((file) => path.join(API_DIR, file));

/* H.264 in yuv420p with AAC: what Instagram's Reels spec and TikTok take.
 * Instagram asks for 48 kHz audio at most and 128 kbps. */
const VIDEO_OPTIONS = {
  codec: 'h264',
  // TV-range BT.709, tagged: without it the frames' JPEGs leave full-range
  // yuvj420p, which players and the platforms may show washed out.
  colorSpace: 'bt709',
  crf: 21,
  x264Preset: 'medium',
  pixelFormat: 'yuv420p',
  audioCodec: 'aac',
  audioBitrate: '128k',
  enforceAudioTrack: true,
} as const;

const MEDIA_CACHE_BYTES = 256 * 1024 * 1024;

export async function runRenderJob(
  job: RenderJob,
  report: (message: WorkerMessage) => void = () => undefined,
): Promise<RenderOutput> {
  const {
    ensureBrowser,
    makeCancelSignal,
    renderMedia,
    renderStill,
    RenderInternals,
    selectComposition,
  } = await import('@remotion/renderer');

  await ensureBrowser({
    onBrowserDownload: () => ({
      version: null,
      onProgress: ({ percent }) =>
        report({ type: 'progress', stage: 'browser', progress: percent }),
    }),
  });

  const bundleStarted = Date.now();
  const { serveUrl, bundled } = await ensureBundle(job.cacheDir, (progress) =>
    report({ type: 'progress', stage: 'bundle', progress: progress / 100 }),
  );
  const bundleMs = Date.now() - bundleStarted;

  const publicDir = path.join(serveUrl, 'public');
  for (const file of job.files) {
    const target = path.join(publicDir, file.to);
    if (existsSync(target) && !job.temporary.includes(file.to)) continue;
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(file.from, target);
  }

  const { cancelSignal, cancel } = makeCancelSignal();
  const timer = setTimeout(cancel, job.timeoutMs);
  report({ type: 'started' });
  const renderStarted = Date.now();
  try {
    const inputProps = job.props as unknown as Record<string, unknown>;
    const chromiumOptions = job.gl ? { gl: job.gl } : {};
    const composition = await selectComposition({
      serveUrl,
      id: SOCIAL_VIDEO_COMPOSITION,
      inputProps,
      chromiumOptions,
    });
    const rendered = `${job.videoPath}.rendered.mp4`;
    await renderMedia({
      ...VIDEO_OPTIONS,
      composition,
      serveUrl,
      inputProps,
      outputLocation: rendered,
      concurrency: job.concurrency,
      chromiumOptions,
      cancelSignal,
      timeoutInMilliseconds: 60_000,
      offthreadVideoCacheSizeInBytes: MEDIA_CACHE_BYTES,
      mediaCacheSizeInBytes: MEDIA_CACHE_BYTES,
      // Off by default: it doubles the peak memory (2.9 GB against 1.2 GB for
      // 25 s on a laptop) to save about a third of the time.
      disallowParallelEncoding: !job.parallelEncoding,
      ...(job.licenseKey
        ? { licenseKey: job.licenseKey, isProduction: job.production }
        : {}),
      onProgress: ({ progress }) =>
        report({ type: 'progress', stage: 'render', progress }),
    });
    // Instagram's Reels spec wants no edit lists, which FFmpeg writes for
    // the encoder delay, and the moov atom first: a copy with Remotion's own
    // FFmpeg fixes both without encoding again.
    await RenderInternals.callFf({
      bin: 'ffmpeg',
      args: [
        '-y',
        '-i',
        rendered,
        '-map',
        '0',
        '-c',
        'copy',
        '-use_editlist',
        '0',
        '-movflags',
        '+faststart',
        job.videoPath,
      ],
      indent: false,
      logLevel: 'error',
      binariesDirectory: null,
      cancelSignal,
    });
    await rm(rendered, { force: true });
    await renderStill({
      composition,
      serveUrl,
      inputProps,
      output: job.coverPath,
      frame: job.coverFrame,
      imageFormat: 'jpeg',
      jpegQuality: 88,
      chromiumOptions,
      cancelSignal,
    });

    return {
      videoPath: job.videoPath,
      coverPath: job.coverPath,
      videoBytes: (await stat(job.videoPath)).size,
      durationSeconds: composition.durationInFrames / composition.fps,
      bundled,
      bundleMs,
      renderMs: Date.now() - renderStarted,
      workerMaxRssMb: Math.round(process.resourceUsage().maxRSS / 1024),
    };
  } finally {
    clearTimeout(timer);
    for (const file of job.temporary) {
      await rm(path.join(publicDir, file), { force: true, recursive: true });
    }
  }
}

/* The bundle for the current sources: reused while they don't change, so
 * webpack runs once per deploy at most. Built in a folder of its own, then
 * moved into place, so a killed build leaves nothing half-made. */
async function ensureBundle(
  cacheDir: string,
  onProgress: (progress: number) => void,
): Promise<{ serveUrl: string; bundled: boolean }> {
  const serveUrl = path.join(cacheDir, `bundle-${await sourceHash()}`);
  if (existsSync(path.join(serveUrl, 'index.html'))) {
    return { serveUrl, bundled: false };
  }

  const { bundle } = await import('@remotion/bundler');
  const publicDir = path.join(cacheDir, 'public');
  await preparePublicDir(publicDir);
  const building = `${serveUrl}.building-${process.pid}`;
  await rm(building, { recursive: true, force: true });
  await bundle({
    entryPoint: ENTRY_POINT,
    outDir: building,
    publicDir,
    onProgress,
  });
  await rm(serveUrl, { recursive: true, force: true });
  await rename(building, serveUrl);
  return { serveUrl, bundled: true };
}

/* A hash of everything the bundle is built from. */
async function sourceHash(): Promise<string> {
  const hash = createHash('sha256');
  const remotionVersion = (
    JSON.parse(
      await readFile(require.resolve('remotion/package.json'), 'utf8'),
    ) as { version: string }
  ).version;
  hash.update(remotionVersion);
  const files = [...(await sourceFiles(COMPOSITION_DIR)), ...SHARED_SOURCES];
  for (const file of files.sort()) {
    hash.update(path.relative(API_DIR, file));
    hash.update(await readFile(file));
  }
  return hash.digest('hex').slice(0, 16);
}

async function sourceFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'public' && entry.name !== 'scripts') {
        files.push(...(await sourceFiles(full)));
      }
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

/* Forked by VideoRendererService: one job, one answer, then exit. */
if (require.main === module && process.send) {
  const send = (message: WorkerMessage) => process.send?.(message);
  process.once('message', (job: RenderJob) => {
    runRenderJob(job, send)
      .then((output) => send({ type: 'done', output }))
      .catch((error: unknown) =>
        send({
          type: 'error',
          error: error instanceof Error ? error.message : String(error),
        }),
      )
      .finally(() => {
        // Let the last message reach the parent before leaving.
        setTimeout(() => process.exit(0), 200);
      });
  });
}
