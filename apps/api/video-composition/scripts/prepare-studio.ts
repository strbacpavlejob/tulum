import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import sharp from 'sharp';
import { preparePublicDir } from '../../src/social-videos/video-public-dir';

/*
 * Fills video-composition/public for Remotion Studio and the sample render: the
 * fonts and still capybaras the API uses, plus made-up fixtures (posters, a
 * 120 BPM beat, a transparent WebM and a GIF capybara). Everything here is
 * generated, so it carries no third-party rights. Files that exist are
 * kept; delete public/fixtures to make them again.
 *
 *   pnpm --filter tulum-api video:studio   (runs this first)
 */

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const FIXTURES_DIR = path.join(PUBLIC_DIR, 'fixtures');

const POSTERS = [
  {
    file: 'poster-1.jpg',
    width: 1000,
    height: 750,
    title: 'WAREHOUSE TECHNO',
    note: 'Hangar 011 · Fri 23:00',
    from: '#1b0b3a',
    to: '#8b5cf6',
  },
  {
    file: 'poster-2.jpg',
    width: 800,
    height: 1000,
    title: 'DŽEZ VEČE',
    note: 'Kafana Sloboda · Thu 21:00',
    from: '#033d2e',
    to: '#34d399',
  },
  {
    file: 'poster-3.jpg',
    width: 1080,
    height: 1080,
    title: 'БРУНЧ У БАШТИ',
    note: 'Café Doručak · Sat 11:00',
    from: '#4a2600',
    to: '#ffb627',
  },
  {
    file: 'poster-4.jpg',
    width: 1200,
    height: 675,
    title: 'THE NEON OWLS',
    note: 'Dom Kulture Stage · Sat 20:00',
    from: '#3d0526',
    to: '#ec4899',
  },
  {
    file: 'poster-5.jpg',
    width: 500,
    height: 375,
    title: 'COCKTAILS & VINYL',
    note: 'Bar Kod Žike · Fri 20:00',
    from: '#401203',
    to: '#ff7a59',
  },
];

async function main(): Promise<void> {
  await preparePublicDir(PUBLIC_DIR);
  await mkdir(path.join(FIXTURES_DIR, 'mascots'), { recursive: true });
  for (const poster of POSTERS) await makePoster(poster);
  await makeBeat(path.join(FIXTURES_DIR, 'beat-120.wav'), 120, 32);
  await makeGif(
    path.join(PUBLIC_DIR, 'mascots', 'mascot-week.webp'),
    path.join(FIXTURES_DIR, 'mascots', 'intro-wave.gif'),
  );
  await makeWebm(
    'mascot-club.webp',
    path.join(FIXTURES_DIR, 'mascots', 'club-dance.webm'),
  );
  console.log(`Studio assets are in ${PUBLIC_DIR}`);
}

/* A poster: a gradient, a few shapes and big type, at the given size. */
async function makePoster(poster: (typeof POSTERS)[number]): Promise<void> {
  const target = path.join(FIXTURES_DIR, poster.file);
  if (existsSync(target)) return;
  const { width, height } = poster;
  const size = Math.round(
    Math.min(height / 7, (width * 0.78) / (poster.title.length * 0.68)),
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${poster.from}"/><stop offset="1" stop-color="${poster.to}"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <circle cx="${width * 0.82}" cy="${height * 0.2}" r="${size * 1.6}" fill="white" fill-opacity="0.14"/>
  <circle cx="${width * 0.12}" cy="${height * 0.88}" r="${size * 2.2}" fill="white" fill-opacity="0.08"/>
  <rect x="${width * 0.08}" y="${height * 0.08}" width="${width * 0.84}" height="${height * 0.84}" rx="${size / 3}" fill="none" stroke="white" stroke-opacity="0.5" stroke-width="${Math.max(3, size / 14)}"/>
  <text x="50%" y="48%" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" font-size="${size}" fill="white">${escapeXml(poster.title)}</text>
  <text x="50%" y="${48 + 100 / 7 + 2}%" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="${Math.round(size * 0.42)}" fill="white" fill-opacity="0.85">${escapeXml(poster.note)}</text>
  <text x="50%" y="88%" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="${Math.round(size * 0.3)}" fill="white" fill-opacity="0.6">FIXTURE · NOT A REAL EVENT</text>
</svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toFile(target);
}

/* A drum loop synthesised from scratch: a kick on every beat, a hi-hat
 * between beats and a bass note on beats one and three; 16-bit mono WAV.
 * The first beat falls at 0.25 s (fixtures.ts says so too). */
async function makeBeat(target: string, bpm: number, seconds: number) {
  if (existsSync(target)) return;
  const rate = 44_100;
  const samples = new Float32Array(rate * seconds);
  const beat = 60 / bpm;
  const firstBeat = 0.25;
  for (let n = 0; firstBeat + n * beat < seconds; n++) {
    const at = firstBeat + n * beat;
    addSound(samples, rate, at, 0.3, (t) => {
      const freq = 50 + 110 * Math.exp(-t * 30);
      return Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 9) * 0.9;
    });
    addSound(
      samples,
      rate,
      at + beat / 2,
      0.06,
      (t) => (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.25,
    );
    if (n % 2 === 0) {
      const note = [55, 55, 65.4, 49][(n / 2) % 4];
      addSound(
        samples,
        rate,
        at,
        beat * 0.9,
        (t) =>
          Math.sin(2 * Math.PI * note * t) *
          Math.min(1, t * 40) *
          Math.exp(-t * 2.5) *
          0.45,
      );
    }
  }
  await writeFile(target, wav(samples, rate));
}

function addSound(
  samples: Float32Array,
  rate: number,
  at: number,
  length: number,
  wave: (t: number) => number,
): void {
  const start = Math.round(at * rate);
  for (let i = 0; i < length * rate && start + i < samples.length; i++) {
    samples[start + i] += wave(i / rate);
  }
}

function wav(samples: Float32Array, rate: number): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((value, i) =>
    data.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, value)) * 32_000),
      i * 2,
    ),
  );
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/* A waving loop: the still capybara rocking and hopping, 24 frames, with a
 * transparent background (GIF keeps one colour transparent). */
async function makeGif(source: string, target: string): Promise<void> {
  if (existsSync(target)) return;
  const size = 360;
  const mascot = await sharp(source)
    .resize(Math.round(size * 0.82), Math.round(size * 0.82), { fit: 'inside' })
    .png()
    .toBuffer();
  const frames: Buffer[] = [];
  for (let i = 0; i < 24; i++) {
    const phase = (i / 24) * Math.PI * 2;
    const rotated = await sharp(mascot)
      .rotate(Math.sin(phase) * 9, {
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
    const { width = size, height = size } = await sharp(rotated).metadata();
    const hop = Math.round(Math.abs(Math.sin(phase * 2)) * 24);
    frames.push(
      await sharp({
        create: {
          width: size,
          height: size,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([
          {
            input: rotated,
            left: Math.max(0, Math.round((size - width) / 2)),
            top: Math.max(0, size - height - hop),
          },
        ])
        .png()
        .toBuffer(),
    );
  }
  await sharp(frames, { join: { animated: true } })
    .gif({ delay: 42, loop: 0 })
    .toFile(target);
}

/* A dancing loop rendered by Remotion itself (the MascotLoop composition) as
 * VP8 WebM with an alpha channel. */
async function makeWebm(mascot: string, target: string): Promise<void> {
  if (existsSync(target)) return;
  const { bundle } = await import('@remotion/bundler');
  const { renderMedia, selectComposition } = await import('@remotion/renderer');
  const outDir = await mkdtemp(path.join(os.tmpdir(), 'tulum-mascot-loop-'));
  try {
    const serveUrl = await bundle({
      entryPoint: path.join(__dirname, '..', 'index.ts'),
      outDir,
      publicDir: PUBLIC_DIR,
    });
    const inputProps = { mascot };
    const composition = await selectComposition({
      serveUrl,
      id: 'MascotLoop',
      inputProps,
    });
    await renderMedia({
      composition,
      serveUrl,
      inputProps,
      codec: 'vp8',
      imageFormat: 'png',
      pixelFormat: 'yuva420p',
      outputLocation: target,
      muted: true,
    });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
