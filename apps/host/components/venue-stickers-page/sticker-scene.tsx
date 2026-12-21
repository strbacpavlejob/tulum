import type { ReactNode } from "react";
import { STICKER_SIZES } from "@/components/stickers-page/sticker";
import type { VenueStickerPlace } from "./venue-stickers-copy";

/** The photos' size in px; the stage keeps their 3:4 shape. */
export const SCENE_SIZE = { width: 864, height: 1152 } as const;

/** CSS px in a mm, as browsers draw the sticker's mm. */
const PX_PER_MM = 96 / 25.4;
const STICKER_PX = {
  width: STICKER_SIZES.small.width * PX_PER_MM,
  height: STICKER_SIZES.small.height * PX_PER_MM,
};

/** The magnifier's width, as a share of the stage's. */
const LOUPE_SHARE = 0.42;

type Point = readonly [number, number];

interface Scene {
  photo: string;
  /**
   * The sticker's corners in the photo's px (top left, top right, bottom
   * right, bottom left), at its real size there.
   */
  corners: readonly [Point, Point, Point, Point];
  /** The light the photo has on the sticker. */
  filter: string;
  /**
   * The magnifier: where it is on the photo, the point it shows in its
   * middle (beside the sticker, to show what is next to it) and how much
   * closer it shows.
   */
  loupe: { at: Point; look: Point; zoom: number };
}

/*
 * Measured on the photos (864 × 1152). The glass door is seen straight on:
 * its leaf is 340 × 858 px, so at 90 cm wide it is drawn at 3.8 px a cm and
 * the sticker sits beside the pull bar, 150 cm up. The mirror is seen from
 * the left: its frame's corners are fitted from its edges, and the sticker's
 * corners come from mapping a 100 × 80 cm mirror onto them, the sticker
 * 5.5 cm from its left edge and 42 cm from its top.
 */
const SCENES: Record<VenueStickerPlace, Scene> = {
  door: {
    photo: "/images/venue-stickers/door.webp",
    corners: [
      [508.6, 453.1],
      [531.4, 453.1],
      [531.4, 478.9],
      [508.6, 478.9],
    ],
    filter: "brightness(0.74) saturate(0.95)",
    loupe: { at: [200, 230], look: [537, 468], zoom: 4.8 },
  },
  mirror: {
    photo: "/images/venue-stickers/mirror.webp",
    corners: [
      [150.5, 448.9],
      [194.3, 450.9],
      [194.4, 506.9],
      [150.6, 505.9],
    ],
    filter: "brightness(0.58) saturate(0.9)",
    loupe: { at: [200, 960], look: [165, 478], zoom: 2.8 },
  },
};

/* The CSS transform that lays a w × h box onto four points (Heckbert's
 * square-to-quad mapping), with the transform origin at the box's top left. */
function quadTransform(
  w: number,
  h: number,
  [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Scene["corners"],
): string {
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3];
  const [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3];
  const det = dx1 * dy2 - dx2 * dy1;
  const a13 = (dx3 * dy2 - dx2 * dy3) / det;
  const a23 = (dx1 * dy3 - dx3 * dy1) / det;
  const a11 = x1 - x0 + a13 * x1;
  const a21 = x3 - x0 + a23 * x3;
  const a12 = y1 - y0 + a13 * y1;
  const a22 = y3 - y0 + a23 * y3;
  return `matrix3d(${[
    a11 / w,
    a12 / w,
    0,
    a13 / w,
    a21 / h,
    a22 / h,
    0,
    a23 / h,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ].join(",")})`;
}

interface StickerSceneProps {
  place: VenueStickerPlace;
  /** The sticker, drawn at its printed size. */
  sticker: ReactNode;
  /** The stage's width over SCENE_SIZE.width. */
  scale: number;
}

/**
 * The sticker on a photo of a bar's glass entrance door or of its bathroom
 * mirror, at its real size there. A small sticker is small on a whole door,
 * so a ring marks it and a magnifier shows it closer; the close-up view has
 * the details.
 */
export function StickerScene({ place, sticker, scale }: StickerSceneProps) {
  const scene = SCENES[place];
  const centre = scene.corners
    .reduce(([x, y], [cx, cy]) => [x + cx / 4, y + cy / 4], [0, 0])
    .map((value) => value * scale);
  const [left, top, right, bottom] = scene.corners.reduce(
    ([l, t, r, b], [x, y]) => [
      Math.min(l, x),
      Math.min(t, y),
      Math.max(r, x),
      Math.max(b, y),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const ring = Math.max(Math.hypot(right - left, bottom - top) * scale + 8, 20);
  const loupe = SCENE_SIZE.width * LOUPE_SHARE * scale;
  const loupeCentre = scene.loupe.at.map((value) => value * scale);
  const zoom = scale * scene.loupe.zoom;
  // The line from the magnifier's edge to the ring's.
  const [dx, dy] = [centre[0] - loupeCentre[0], centre[1] - loupeCentre[1]];
  const length = Math.hypot(dx, dy);
  const [ux, uy] = [dx / length, dy / length];

  return (
    <div className="absolute inset-0" aria-hidden>
      <Photo scene={scene} sticker={sticker} transform={`scale(${scale})`} />
      <svg className="pointer-events-none absolute inset-0 size-full">
        <line
          x1={loupeCentre[0] + (ux * loupe) / 2}
          y1={loupeCentre[1] + (uy * loupe) / 2}
          x2={centre[0] - (ux * ring) / 2}
          y2={centre[1] - (uy * ring) / 2}
          stroke="rgba(255,255,255,0.75)"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
      </svg>
      <div
        className="absolute rounded-full ring-2 ring-white/85"
        style={{
          left: centre[0] - ring / 2,
          top: centre[1] - ring / 2,
          width: ring,
          height: ring,
        }}
      />
      <div
        className="absolute overflow-hidden rounded-full shadow-[0_10px_30px_-8px_rgba(0,0,0,0.8)] ring-2 ring-white"
        style={{
          left: loupeCentre[0] - loupe / 2,
          top: loupeCentre[1] - loupe / 2,
          width: loupe,
          height: loupe,
        }}
      >
        <Photo
          scene={scene}
          sticker={sticker}
          transform={`translate(${loupe / 2 - scene.loupe.look[0] * zoom}px, ${loupe / 2 - scene.loupe.look[1] * zoom}px) scale(${zoom})`}
        />
      </div>
    </div>
  );
}

/* The photo in its own px, with the sticker laid onto its corners. */
function Photo({
  scene,
  sticker,
  transform,
}: {
  scene: Scene;
  sticker: ReactNode;
  transform: string;
}) {
  return (
    <div
      className="absolute top-0 left-0 origin-top-left"
      style={{ ...SCENE_SIZE, transform }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={scene.photo}
        alt=""
        width={SCENE_SIZE.width}
        height={SCENE_SIZE.height}
        className="absolute inset-0 size-full select-none"
        draggable={false}
      />
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          ...STICKER_PX,
          transform: quadTransform(
            STICKER_PX.width,
            STICKER_PX.height,
            scene.corners,
          ),
          filter: scene.filter,
        }}
      >
        {sticker}
      </div>
    </div>
  );
}
