import { toQR } from "toqr";

/** Error correction Q, as on the posters: a code still reads with a quarter
 * of it scuffed. */
const EC_QUARTILE = 3;
/** The white border a QR code needs, in modules (the QR standard's 4). */
const QUIET_ZONE = 4;
/** How round a module's outer corners are, in modules: 0.5 makes a lone
 * module a dot and a row of them a pill. */
const MODULE_RADIUS = 0.5;
/** The corner eyes' radii: the ring's outside, its hole, the centre. */
const EYE_RADII = [2.2, 1.4, 0.9] as const;

const round = (value: number) => +value.toFixed(2);

/* A rectangle whose corners (top left, top right, bottom right, bottom
 * left) each have their own radius. Drawn clockwise; counterclockwise cuts
 * a hole out of a clockwise shape around it. */
function roundedRect(
  x: number,
  y: number,
  size: number,
  [tl, tr, br, bl]: readonly number[],
  clockwise = true,
): string {
  const [l, t, r, b] = [x, y, x + size, y + size].map(round);
  const arc = (radius: number, toX: number, toY: number) =>
    `A${radius} ${radius} 0 0 ${clockwise ? 1 : 0} ${round(toX)} ${round(toY)}`;
  return clockwise
    ? `M${round(l + tl)} ${t}H${round(r - tr)}${arc(tr, r, t + tr)}V${round(b - br)}${arc(br, r - br, b)}H${round(l + bl)}${arc(bl, l, b - bl)}V${round(t + tl)}${arc(tl, l + tl, t)}Z`
    : `M${round(l + tl)} ${t}${arc(tl, l, t + tl)}V${round(b - bl)}${arc(bl, l + bl, b)}H${round(r - br)}${arc(br, r, b - br)}V${round(t + tr)}${arc(tr, r - tr, t)}Z`;
}

/**
 * A QR code as one SVG path of its dark modules, inside its quiet zone, with
 * round edges: a module's outer corners are rounded where no dark module
 * touches them, and the three corner eyes are rounded squares. The centres
 * of the modules, which scanners read, stay where they were.
 */
export function qrCode(text: string): { size: number; path: string } {
  const modules = toQR(text, EC_QUARTILE);
  const width = Math.sqrt(modules.length);
  const dark = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < width && !!modules[y * width + x];
  const eyes = [
    [0, 0],
    [width - 7, 0],
    [0, width - 7],
  ];
  const inEye = (x: number, y: number) =>
    eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7);

  let path = "";
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      if (!dark(x, y) || inEye(x, y)) continue;
      const corner = (a: boolean, b: boolean) => (a || b ? 0 : MODULE_RADIUS);
      const [up, down, left, right] = [
        dark(x, y - 1),
        dark(x, y + 1),
        dark(x - 1, y),
        dark(x + 1, y),
      ];
      path += roundedRect(x + QUIET_ZONE, y + QUIET_ZONE, 1, [
        corner(up, left),
        corner(up, right),
        corner(down, right),
        corner(down, left),
      ]);
    }
  }
  const [ring, hole, centre] = EYE_RADII;
  for (const [ex, ey] of eyes) {
    const [x, y] = [ex + QUIET_ZONE, ey + QUIET_ZONE];
    path += roundedRect(x, y, 7, [ring, ring, ring, ring]);
    path += roundedRect(x + 1, y + 1, 5, [hole, hole, hole, hole], false);
    path += roundedRect(x + 2, y + 2, 3, [centre, centre, centre, centre]);
  }
  return { size: width + 2 * QUIET_ZONE, path };
}

/** The QR code alone as an SVG file, for a venue's menus or own designs. */
export function qrSvgFile(text: string): string {
  const { size, path } = qrCode(text);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="3" fill="#fff"/><path fill="#000" d="${path}"/></svg>\n`
  );
}
