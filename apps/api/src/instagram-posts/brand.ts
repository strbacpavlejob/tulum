import type { EventGroup } from './instagram-post-rules';

/*
 * Tulum's colours, icons and logo as the Instagram slides and the videos
 * (apps/api/video-composition) draw them. Only types are imported, so the video
 * bundle can import this file too.
 */

export const WHITE = '#ffffff';
export const LILAC = '#c4b5fd';
export const VIOLET = '#8b5cf6';
/** The apps' primary colour. */
export const BRAND = '#6747f7';
export const NIGHT = '#140a30';
export const NIGHT_BACKGROUND = `linear-gradient(160deg, ${NIGHT} 0%, #2a1170 52%, ${BRAND} 100%)`;
/** The New Year campaign's accent: champagne and fireworks. */
export const GOLD = '#ffd166';
export const PINK = '#ec4899';

export const GROUP_COLORS: Record<
  EventGroup,
  { background: string; text: string }
> = {
  bars: { background: '#ff7a59', text: WHITE },
  taverns: { background: '#34d399', text: '#022c22' },
  clubs: { background: VIOLET, text: WHITE },
  food: { background: '#ffb627', text: '#2b1600' },
  culture: { background: '#ec4899', text: WHITE },
};

/* Icons from Lucide (lucide.dev, ISC licence), on a 24×24 grid. */
export const ICONS = {
  calendar:
    '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  sparkles:
    '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  // send: the paper plane Instagram's share button shows
  send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  // martini
  bars: '<path d="M8 22h8"/><path d="M12 11v11"/><path d="m19 3-7 8-7-8Z"/>',
  // beer
  taverns:
    '<path d="M17 11h1a3 3 0 0 1 0 6h-1"/><path d="M9 12v6"/><path d="M13 12v6"/><path d="M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5Z"/><path d="M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8"/>',
  // disc-3
  clubs:
    '<circle cx="12" cy="12" r="10"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><circle cx="12" cy="12" r="2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/>',
  // utensils
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  // ticket
  culture:
    '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
};

/**
 * The host website's dark background (apps/host/app/globals.css,
 * oklch(21.03% 0.006 285.89)): the logo's cut-outs, as the website draws them.
 */
export const SITE_DARK = '#18181b';

/*
 * The logo (apps/host/components/common/logo.tsx) on a 744×622 grid: two
 * hearts, the left one cut out in the background colour, each with an eye.
 * As on the website, `cutOut` paths are filled with the background and the
 * others with the brand's purple, and `outline` says which of the two
 * draws a path's edge.
 */
export const LOGO_VIEW_BOX = '0 0 744 622';

export const LOGO_PATHS: {
  d: string;
  cutOut: boolean;
  outline: 'brand' | 'background';
}[] = [
  {
    d: 'M36.9492 341.045C101.849 487.045 298.449 581.945 362.649 609.745C365.449 610.745 368.349 611.145 371.149 611.145C374.049 611.045 376.749 610.445 379.249 609.345C381.749 608.245 384.049 606.645 385.949 604.545C387.849 602.545 389.449 600.045 390.649 597.245C413.149 531.045 474.749 321.645 409.949 175.545C382.349 113.445 336.349 62.6453 281.849 34.2453C227.449 5.84527 169.049 2.24527 119.649 24.2453C70.1492 46.1453 33.6492 91.8452 18.1492 151.245C2.64925 210.645 9.44924 278.945 36.9492 341.045Z',
    cutOut: true,
    outline: 'brand',
  },
  {
    d: 'M706.349 341.045C641.549 487.045 444.949 581.945 380.749 609.745C377.849 610.745 374.949 611.145 372.149 611.145C369.349 611.045 366.649 610.445 364.149 609.345C361.549 608.245 359.349 606.645 357.349 604.545C355.449 602.545 353.849 600.045 352.749 597.245C330.149 531.045 268.649 321.645 333.449 175.545C360.949 113.445 407.049 62.6453 461.449 34.2453C515.949 5.84527 574.249 2.24527 623.749 24.2453C673.149 46.1453 709.649 91.8452 725.149 151.245C740.649 210.645 733.849 278.945 706.349 341.045Z',
    cutOut: false,
    outline: 'brand',
  },
  {
    d: 'M200.349 294.845C159.349 294.845 126.249 261.745 126.249 220.745C126.249 179.745 159.349 146.645 200.349 146.645C241.349 146.645 274.449 179.745 274.449 220.745C274.449 261.745 241.349 294.845 200.349 294.845Z',
    cutOut: false,
    outline: 'background',
  },
  {
    d: 'M532.349 307.845C491.349 307.845 458.249 274.745 458.249 233.745C458.249 192.745 491.349 159.645 532.349 159.645C573.349 159.645 606.449 192.745 606.449 233.745C606.449 274.745 573.349 307.845 532.349 307.845Z',
    cutOut: true,
    outline: 'brand',
  },
];

/** A logo path's fill and edge in the website's colours. */
export function logoColors(
  { cutOut, outline }: Pick<(typeof LOGO_PATHS)[number], 'cutOut' | 'outline'>,
  background = SITE_DARK,
): { fill: string; stroke: string } {
  return {
    fill: cutOut ? background : BRAND,
    stroke: outline === 'brand' ? BRAND : background,
  };
}

/** The logo as an SVG document, in the website's colours. */
export function logoSvg(background = SITE_DARK): string {
  const paths = LOGO_PATHS.map((path) => {
    const { fill, stroke } = logoColors(path, background);
    return `<path d="${path.d}" fill="${fill}" stroke="${stroke}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="744" height="622" viewBox="${LOGO_VIEW_BOX}" fill="none" stroke-width="20" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}
