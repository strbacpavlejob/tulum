// Adds the Serbian letters Fredoka lacks to one of its TrueType files:
// đ (U+0111) is the font's d with a crossbar cut from its own hyphen, the
// way Fredoka builds Ð from D and the hyphen, and Đ (U+0110) shows Ð, which
// it looks like. Without them a browser draws đ and Đ in another font.
// (č and ć are missing too, but browsers draw them as c plus Fredoka's own
// accents.)
//
// Usage: node apps/mobile/scripts/fredoka-add-dcroat.mjs <in.ttf> <out.ttf>
// The inputs are Google Fonts' Fredoka v17 Medium, SemiBold and Bold, the
// files @expo-google-fonts/fredoka 0.4.1 shipped; the outputs are in
// assets/fonts. Nothing else in the font changes.
import { Buffer } from "node:buffer";
import { readFileSync, writeFileSync } from "node:fs";

// The crossbar: the hyphen's rounded ends at this share of its thickness,
// centred between the x-height and the top of the stem, reaching these
// shares of the stem's width past its left and right edges. A longer right
// end runs into the dot of the i in "Pronađi".
const BAR_THICKNESS = 0.8;
const BAR_LEFT = 0.55;
const BAR_RIGHT = 0.1;
// The Macintosh standard name "dcroat" in the post table.
const POST_NAME_DCROAT = 257;

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("Usage: node fredoka-add-dcroat.mjs <in.ttf> <out.ttf>");
  process.exit(1);
}

const font = readFileSync(input);
const tables = new Map();
for (let i = 0; i < font.readUInt16BE(4); i++) {
  const record = 12 + 16 * i;
  const tag = font.toString("latin1", record, record + 4);
  const offset = font.readUInt32BE(record + 8);
  const length = font.readUInt32BE(record + 12);
  tables.set(tag, Buffer.from(font.subarray(offset, offset + length)));
}
const table = (tag) => {
  const data = tables.get(tag);
  if (!data) throw new Error(`no ${tag} table`);
  return data;
};

const head = table("head");
const hhea = table("hhea");
const maxp = table("maxp");
const hmtx = table("hmtx");
const post = table("post");
const numGlyphs = maxp.readUInt16BE(4);
const shortLoca = head.readInt16BE(50) === 0;
if (hhea.readUInt16BE(34) !== numGlyphs) {
  throw new Error("expected a metric for every glyph in hmtx");
}
if (post.readUInt32BE(0) !== 0x20000) throw new Error("expected post 2.0");

// ── cmap ─────────────────────────────────────────────────────────────────────

function readFormat4(cmap, offset) {
  const map = new Map();
  const segCount = cmap.readUInt16BE(offset + 6) / 2;
  const ends = offset + 14;
  const starts = ends + 2 * segCount + 2;
  const deltas = starts + 2 * segCount;
  const rangeOffsets = deltas + 2 * segCount;
  for (let s = 0; s < segCount; s++) {
    const start = cmap.readUInt16BE(starts + 2 * s);
    const end = cmap.readUInt16BE(ends + 2 * s);
    const delta = cmap.readUInt16BE(deltas + 2 * s);
    const rangeOffset = cmap.readUInt16BE(rangeOffsets + 2 * s);
    for (let code = start; code <= end && code !== 0xffff; code++) {
      let gid;
      if (rangeOffset === 0) {
        gid = (code + delta) & 0xffff;
      } else {
        const at = rangeOffsets + 2 * s + rangeOffset + 2 * (code - start);
        gid = cmap.readUInt16BE(at);
        if (gid !== 0) gid = (gid + delta) & 0xffff;
      }
      if (gid !== 0) map.set(code, gid);
    }
  }
  return map;
}

function buildFormat4(map) {
  const segments = [];
  for (const code of [...map.keys()].sort((a, b) => a - b)) {
    const delta = (map.get(code) - code) & 0xffff;
    const last = segments.at(-1);
    if (last && code === last.end + 1 && delta === last.delta) last.end = code;
    else segments.push({ start: code, end: code, delta });
  }
  segments.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const segCount = segments.length;
  const searchRange = 2 * 2 ** Math.floor(Math.log2(segCount));
  const data = Buffer.alloc(16 + 8 * segCount);
  data.writeUInt16BE(4, 0);
  data.writeUInt16BE(data.length, 2);
  data.writeUInt16BE(2 * segCount, 6);
  data.writeUInt16BE(searchRange, 8);
  data.writeUInt16BE(Math.log2(searchRange / 2), 10);
  data.writeUInt16BE(2 * segCount - searchRange, 12);
  segments.forEach(({ start, end, delta }, s) => {
    data.writeUInt16BE(end, 14 + 2 * s);
    data.writeUInt16BE(start, 16 + 2 * segCount + 2 * s);
    data.writeUInt16BE(delta, 16 + 4 * segCount + 2 * s);
  });
  return data;
}

const cmap = table("cmap");
const encodings = [];
for (let i = 0; i < cmap.readUInt16BE(2); i++) {
  const record = 4 + 8 * i;
  const offset = cmap.readUInt32BE(record + 4);
  if (cmap.readUInt16BE(offset) !== 4) {
    throw new Error("expected only format 4 cmap subtables");
  }
  encodings.push({
    platform: cmap.readUInt16BE(record),
    encoding: cmap.readUInt16BE(record + 2),
    offset,
  });
}
const charMap = readFormat4(cmap, encodings[0].offset);
for (const { offset } of encodings) {
  if (readFormat4(cmap, offset).size !== charMap.size) {
    throw new Error("expected the cmap subtables to agree");
  }
}
const gidOf = (code) => {
  const gid = charMap.get(code);
  if (!gid) throw new Error(`no glyph for U+${code.toString(16)}`);
  return gid;
};
if (charMap.has(0x110) || charMap.has(0x111)) {
  throw new Error("the font already has Đ or đ");
}

// ── glyf ─────────────────────────────────────────────────────────────────────

const loca = table("loca");
const glyf = table("glyf");
const locaAt = (gid) =>
  shortLoca ? 2 * loca.readUInt16BE(2 * gid) : loca.readUInt32BE(4 * gid);

function readSimpleGlyph(gid) {
  const glyph = glyf.subarray(locaAt(gid), locaAt(gid + 1));
  const contours = glyph.readInt16BE(0);
  if (contours <= 0) throw new Error(`glyph ${gid} isn't a simple glyph`);
  const endPts = [];
  for (let c = 0; c < contours; c++)
    endPts.push(glyph.readUInt16BE(10 + 2 * c));
  let at = 10 + 2 * contours;
  if (glyph.readUInt16BE(at) !== 0) {
    throw new Error(`glyph ${gid} has hinting instructions`);
  }
  at += 2;
  const count = endPts.at(-1) + 1;
  const flags = [];
  while (flags.length < count) {
    const flag = glyph[at++];
    flags.push(flag);
    if (flag & 0x08) for (let r = glyph[at++]; r > 0; r--) flags.push(flag);
  }
  const read = (shortBit, sameBit) => {
    let value = 0;
    return flags.map((flag) => {
      if (flag & shortBit) value += flag & sameBit ? glyph[at++] : -glyph[at++];
      else if (!(flag & sameBit)) {
        value += glyph.readInt16BE(at);
        at += 2;
      }
      return value;
    });
  };
  const xs = read(0x02, 0x10);
  const ys = read(0x04, 0x20);
  const points = flags.map((flag, i) => ({ x: xs[i], y: ys[i], on: flag & 1 }));
  return { endPts, points };
}

function encodeSimpleGlyph({ endPts, points }) {
  const flags = [];
  const xs = [];
  const ys = [];
  const encode = (delta, shortBit, sameBit, out) => {
    if (delta === 0) return sameBit;
    if (Math.abs(delta) < 256) {
      out.push(Buffer.from([Math.abs(delta)]));
      return shortBit | (delta > 0 ? sameBit : 0);
    }
    const word = Buffer.alloc(2);
    word.writeInt16BE(delta);
    out.push(word);
    return 0;
  };
  let x = 0;
  let y = 0;
  points.forEach((point, i) => {
    let flag = point.on ? 1 : 0;
    // The bar overlaps the stem; renderers fill the union either way, and
    // OVERLAP_SIMPLE says so for the ones that read it.
    if (i === 0) flag |= 0x40;
    flag |= encode(point.x - x, 0x02, 0x10, xs);
    flag |= encode(point.y - y, 0x04, 0x20, ys);
    flags.push(flag);
    x = point.x;
    y = point.y;
  });
  const bounds = {
    xMin: Math.min(...points.map((p) => p.x)),
    yMin: Math.min(...points.map((p) => p.y)),
    xMax: Math.max(...points.map((p) => p.x)),
    yMax: Math.max(...points.map((p) => p.y)),
  };
  const header = Buffer.alloc(10 + 2 * endPts.length + 2);
  header.writeInt16BE(endPts.length, 0);
  header.writeInt16BE(bounds.xMin, 2);
  header.writeInt16BE(bounds.yMin, 4);
  header.writeInt16BE(bounds.xMax, 6);
  header.writeInt16BE(bounds.yMax, 8);
  endPts.forEach((end, c) => header.writeUInt16BE(end, 10 + 2 * c));
  const data = Buffer.concat([header, Buffer.from(flags), ...xs, ...ys]);
  return { data, bounds };
}

// ── đ: the d plus a crossbar made from the hyphen ───────────────────────────

const d = readSimpleGlyph(gidOf(0x64));
const hyphen = readSimpleGlyph(gidOf(0x2d));
const xHeight = table("OS/2").readInt16BE(86);
const advanceOf = (gid) => hmtx.readUInt16BE(4 * gid);
const dAdvance = advanceOf(gidOf(0x64));

const stemTop = Math.max(...d.points.map((p) => p.y));
const stemPoints = d.points.filter((p) => p.y > (xHeight + stemTop) / 2);
const stemLeft = Math.min(...stemPoints.map((p) => p.x));
const stemRight = Math.max(...stemPoints.map((p) => p.x));
const stemWidth = stemRight - stemLeft;

// The hyphen is two rounded ends joined by straight edges. Each end keeps
// its shape, scaled about the on-curve point where its straight edge starts.
const hyphenBottom = Math.min(...hyphen.points.map((p) => p.y));
const hyphenTop = Math.max(...hyphen.points.map((p) => p.y));
const hyphenMiddle = (hyphenBottom + hyphenTop) / 2;
const edgeXs = hyphen.points
  .filter((p) => p.on && (p.y === hyphenBottom || p.y === hyphenTop))
  .map((p) => p.x);
const hyphenLeftEdge = Math.min(...edgeXs);
const hyphenRightEdge = Math.max(...edgeXs);
const hyphenLeft = Math.min(...hyphen.points.map((p) => p.x));
const hyphenRight = Math.max(...hyphen.points.map((p) => p.x));

const scale = BAR_THICKNESS;
const barMiddle = (xHeight + stemTop) / 2;
const barLeft = stemLeft - BAR_LEFT * stemWidth;
const barRight = Math.min(stemRight + BAR_RIGHT * stemWidth, dAdvance);
const barLeftEdge = barLeft + (hyphenLeftEdge - hyphenLeft) * scale;
const barRightEdge = barRight - (hyphenRight - hyphenRightEdge) * scale;
const bar = hyphen.points.map((p) => {
  const left = p.x < (hyphenLeftEdge + hyphenRightEdge) / 2;
  const [from, to] = left
    ? [hyphenLeftEdge, barLeftEdge]
    : [hyphenRightEdge, barRightEdge];
  return {
    x: Math.round(to + (p.x - from) * scale),
    y: Math.round(barMiddle + (p.y - hyphenMiddle) * scale),
    on: p.on,
  };
});

const dcroat = encodeSimpleGlyph({
  endPts: [...d.endPts, ...hyphen.endPts.map((end) => end + d.points.length)],
  points: [...d.points, ...bar],
});
const dcroatGid = numGlyphs;

// ── Tables ───────────────────────────────────────────────────────────────────

const glyfEnd = locaAt(numGlyphs);
const glyphStart = (glyfEnd + 3) & ~3;
const glyphData = Buffer.concat([
  dcroat.data,
  Buffer.alloc(((dcroat.data.length + 3) & ~3) - dcroat.data.length),
]);
tables.set(
  "glyf",
  Buffer.concat([
    glyf.subarray(0, glyfEnd),
    Buffer.alloc(glyphStart - glyfEnd),
    glyphData,
  ]),
);

const offsets = [];
for (let gid = 0; gid < numGlyphs; gid++) offsets.push(locaAt(gid));
offsets.push(glyphStart, glyphStart + glyphData.length);
if (shortLoca && offsets.at(-1) > 0x1fffe) throw new Error("glyf too long");
const newLoca = Buffer.alloc(offsets.length * (shortLoca ? 2 : 4));
offsets.forEach((offset, gid) =>
  shortLoca
    ? newLoca.writeUInt16BE(offset / 2, 2 * gid)
    : newLoca.writeUInt32BE(offset, 4 * gid),
);
tables.set("loca", newLoca);

const { xMin, yMin, xMax, yMax } = dcroat.bounds;
const metric = Buffer.alloc(4);
metric.writeUInt16BE(dAdvance, 0);
metric.writeInt16BE(xMin, 2);
tables.set("hmtx", Buffer.concat([hmtx.subarray(0, 4 * numGlyphs), metric]));

hhea.writeUInt16BE(numGlyphs + 1, 34);
hhea.writeUInt16BE(Math.max(hhea.readUInt16BE(10), dAdvance), 10);
hhea.writeInt16BE(Math.min(hhea.readInt16BE(12), xMin), 12);
hhea.writeInt16BE(Math.min(hhea.readInt16BE(14), dAdvance - xMax), 14);
hhea.writeInt16BE(Math.max(hhea.readInt16BE(16), xMax), 16);

maxp.writeUInt16BE(numGlyphs + 1, 4);
if (maxp.readUInt32BE(0) === 0x10000) {
  maxp.writeUInt16BE(
    Math.max(maxp.readUInt16BE(6), d.points.length + bar.length),
    6,
  );
  maxp.writeUInt16BE(
    Math.max(maxp.readUInt16BE(8), d.endPts.length + hyphen.endPts.length),
    8,
  );
}

const nameIndexes = post.subarray(34, 34 + 2 * numGlyphs);
for (let gid = 0; gid < numGlyphs; gid++) {
  if (nameIndexes.readUInt16BE(2 * gid) === POST_NAME_DCROAT) {
    throw new Error("a glyph is already named dcroat");
  }
}
const postCount = Buffer.alloc(2);
postCount.writeUInt16BE(numGlyphs + 1);
const postName = Buffer.alloc(2);
postName.writeUInt16BE(POST_NAME_DCROAT);
tables.set(
  "post",
  Buffer.concat([
    post.subarray(0, 32),
    postCount,
    nameIndexes,
    postName,
    post.subarray(34 + 2 * numGlyphs),
  ]),
);

charMap.set(0x110, gidOf(0xd0));
charMap.set(0x111, dcroatGid);
const subtable = buildFormat4(charMap);
const newCmap = Buffer.alloc(4 + 8 * encodings.length);
newCmap.writeUInt16BE(encodings.length, 2);
encodings.forEach(({ platform, encoding }, i) => {
  newCmap.writeUInt16BE(platform, 4 + 8 * i);
  newCmap.writeUInt16BE(encoding, 6 + 8 * i);
  newCmap.writeUInt32BE(newCmap.length, 8 + 8 * i);
});
tables.set("cmap", Buffer.concat([newCmap, subtable]));

head.writeInt16BE(Math.min(head.readInt16BE(36), xMin), 36);
head.writeInt16BE(Math.min(head.readInt16BE(38), yMin), 38);
head.writeInt16BE(Math.max(head.readInt16BE(40), xMax), 40);
head.writeInt16BE(Math.max(head.readInt16BE(42), yMax), 42);
head.writeUInt32BE(0, 8);

// ── Write ────────────────────────────────────────────────────────────────────

function checksum(data) {
  let sum = 0;
  const padded = Buffer.concat([
    data,
    Buffer.alloc((4 - (data.length % 4)) % 4),
  ]);
  for (let at = 0; at < padded.length; at += 4) {
    sum = (sum + padded.readUInt32BE(at)) >>> 0;
  }
  return sum;
}

const tags = [...tables.keys()].sort();
const searchRange = 16 * 2 ** Math.floor(Math.log2(tags.length));
let offset = 12 + 16 * tags.length;
const records = tags.map((tag) => {
  const data = tables.get(tag);
  const record = { tag, data, offset };
  offset += (data.length + 3) & ~3;
  return record;
});
const out = Buffer.alloc(offset);
out.writeUInt32BE(font.readUInt32BE(0), 0);
out.writeUInt16BE(tags.length, 4);
out.writeUInt16BE(searchRange, 6);
out.writeUInt16BE(Math.log2(searchRange / 16), 8);
out.writeUInt16BE(16 * tags.length - searchRange, 10);
records.forEach(({ tag, data, offset: at }, i) => {
  out.write(tag, 12 + 16 * i, "latin1");
  out.writeUInt32BE(checksum(data), 16 + 16 * i);
  out.writeUInt32BE(at, 20 + 16 * i);
  out.writeUInt32BE(data.length, 24 + 16 * i);
  data.copy(out, at);
});
const headAt = records.find((record) => record.tag === "head").offset;
out.writeUInt32BE((0xb1b0afba - checksum(out)) >>> 0, headAt + 8);
writeFileSync(output, out);

console.log(
  `${output}: đ is glyph ${dcroatGid} (stem ${stemLeft}–${stemRight}, ` +
    `bar ${Math.min(...bar.map((p) => p.x))}–${Math.max(...bar.map((p) => p.x))} ` +
    `× ${Math.min(...bar.map((p) => p.y))}–${Math.max(...bar.map((p) => p.y))}), Đ shows Ð`,
);
