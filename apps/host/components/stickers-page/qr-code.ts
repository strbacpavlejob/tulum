import { toQR } from "toqr";

/** Error correction Q, as on the posters: a code still reads with a quarter
 * of it scuffed. */
const EC_QUARTILE = 3;
/** The white border a QR code needs, in modules (the QR standard's 4). */
const QUIET_ZONE = 4;

/** A QR code as one SVG path of its dark modules, inside its quiet zone. */
export function qrCode(text: string): { size: number; path: string } {
  const modules = toQR(text, EC_QUARTILE);
  const width = Math.sqrt(modules.length);
  let path = "";
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      if (!modules[y * width + x]) continue;
      let run = 1;
      while (x + run < width && modules[y * width + x + run]) run++;
      path += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
      x += run - 1;
    }
  }
  return { size: width + 2 * QUIET_ZONE, path };
}

/** The QR code alone as an SVG file, for a venue's menus or own designs. */
export function qrSvgFile(text: string): string {
  const { size, path } = qrCode(text);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path fill="#000" d="${path}"/></svg>\n`
  );
}
