import "@fontsource/nunito/latin-700.css";
import "@fontsource/nunito/latin-800.css";
import "@fontsource/nunito/latin-900.css";
import "@fontsource/nunito/latin-ext-700.css";
import "@fontsource/nunito/latin-ext-800.css";
import "@fontsource/nunito/latin-ext-900.css";
import "@fontsource/nunito/cyrillic-700.css";
import "@fontsource/nunito/cyrillic-800.css";
import "@fontsource/nunito/cyrillic-900.css";
import Logo from "@/components/common/logo";
import { cn } from "@/lib/utils";
import { qrCode } from "./qr-code";
import { stickerUrl } from "./sticker-copy";

// The Instagram posts' typeface, with the letters Serbian and Russian need.
// Bundled from @fontsource rather than next/font/google: that one downloads
// the font while building, and a Vercel build failed when Google answered
// with font URLs Turbopack can't read (fonts.gstatic.com/l/font?kit=…&skey=…).
export const nunito = { className: "[font-family:Nunito,sans-serif]" };

export interface StickerContent {
  headline: string;
  subline: string;
  /** The venue in "tulum × <venue>"; null for a spot's sticker. */
  venueName: string | null;
  /** A capybara from STICKER_MASCOTS. */
  mascot: string;
  /** The code the QR code's link carries, as s-<code>. */
  code: string;
  /** The venue whose page the QR code opens; null for a spot's sticker. */
  venueId: string | null;
}

interface StickerProps extends StickerContent {
  /** Background around the sticker, in mm, for a print shop to cut into. */
  bleed?: number;
  /** The QR code's src tag instead of s-<code>, for a preview. */
  source?: string;
  size?: StickerSize;
  className?: string;
}

/* Long headlines and venue names get smaller, so they keep to their space. */
function headlinePoints(headline: string): number {
  const length = headline.length;
  if (length <= 16) return 14;
  if (length <= 21) return 12.5;
  if (length <= 25) return 11;
  return 10;
}

function brandPoints(venueName: string | null): number {
  const length = `tulum × ${venueName ?? ""}`.length;
  if (length <= 22) return 10;
  if (length <= 28) return 8.5;
  if (length <= 36) return 7;
  return 6;
}

/** The sizes a sticker prints at, in mm: the design (60 × 68 mm) for
 * mirrors and tight spots, the standard 90 × 110 mm (the default) for doors
 * and mirrors, or twice the design for doors and walls, seen from across a
 * bar and scanned from about 60 cm. The design is drawn to each size's
 * width; the standard one is taller, and the extra height goes above the QR
 * code. */
export const STICKER_SIZES = {
  small: { width: 60, height: 68 },
  standard: { width: 90, height: 110 },
  big: { width: 120, height: 136 },
} as const;

export type StickerSize = keyof typeof STICKER_SIZES;

/**
 * A sticker in the Instagram posts' look: their night-purple
 * gradient, the logo with "tulum × <venue>", the hook beside a capybara,
 * and the QR code with the web app's address under it. The code is printed
 * small along the left edge, to tell the stickers apart after cutting.
 */
export function Sticker({
  headline,
  subline,
  venueName,
  mascot,
  code,
  venueId,
  bleed = 0,
  source,
  size = "standard",
  className,
}: StickerProps) {
  const { width, height } = STICKER_SIZES[size];
  const zoom = width / STICKER_SIZES.small.width;
  const url = stickerUrl(code, venueId, source);
  const qr = qrCode(url.href);

  return (
    <div
      className={cn(
        nunito.className,
        // Chrome rounds each letter to whole pixels at small sizes, which
        // printed the 7 pt lines with gaps ("s ebe"); this places them exactly.
        "[text-rendering:geometricPrecision]",
        "relative overflow-hidden bg-[linear-gradient(160deg,#140a30_0%,#2a1170_52%,#6747f7_100%)] text-white [print-color-adjust:exact]",
        className,
      )}
      style={{
        width: `${width + 2 * bleed}mm`,
        height: `${height + 2 * bleed}mm`,
        padding: `${bleed}mm`,
      }}
    >
      {/* The design is drawn in its own mm, scaled to the size's width, and
          as tall as the size's shape. */}
      <div
        className="relative flex w-[60mm] flex-col p-[3.5mm]"
        style={{ zoom, height: `${height / zoom}mm` }}
      >
        <div className="absolute top-[3mm] -right-[9mm] size-[38mm] bg-[radial-gradient(circle,rgba(139,92,246,0.85)_0%,rgba(0,0,0,0)_70%)]" />
        {/* A plain img loads while the printed copy is hidden on screen. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mascot}
          alt=""
          className="absolute top-[9.5mm] right-0 h-[22.5mm] w-[27mm] object-contain"
        />
        <div
          className="relative flex items-center gap-[1.2mm] leading-none font-black whitespace-nowrap"
          style={{ fontSize: `${brandPoints(venueName)}pt` }}
        >
          {/* The logo as the Instagram posts draw it: purple, its cut-outs
              the website's dark background. */}
          <span
            className="h-[4.6mm] w-[5.5mm] flex-none"
            style={
              {
                "--primary": "#6747f7",
                "--background": "#18181b",
              } as React.CSSProperties
            }
          >
            <Logo className="size-full" />
          </span>
          <span>tulum</span>
          {venueName ? (
            <>
              <span className="font-extrabold text-[#c4b5fd]">×</span>
              <span className="truncate font-extrabold">{venueName}</span>
            </>
          ) : null}
        </div>
        <p
          className="relative mt-[3mm] w-[31mm] leading-[1.02] font-black text-balance"
          style={{ fontSize: `${headlinePoints(headline)}pt` }}
        >
          {headline}
        </p>
        <p className="relative mt-[1.5mm] w-[30mm] text-[7pt] leading-[1.15] font-bold text-[#c4b5fd]">
          {subline}
        </p>
        <div className="relative mt-auto size-[30mm] self-center overflow-hidden rounded-[3mm] shadow-[0_0_0_0.6mm_rgba(255,255,255,0.25)]">
          <svg
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            className="block size-full"
            role="img"
            aria-label={url.href}
          >
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#140a30" />
          </svg>
        </div>
        <p className="relative mt-[1.2mm] self-center text-[7pt] leading-none font-extrabold">
          {url.host}
        </p>
        <span className="absolute bottom-[3.5mm] left-[1.2mm] rotate-180 text-[4.5pt] leading-none font-bold text-white/45 [writing-mode:vertical-rl]">
          s-{code}
        </span>
      </div>
    </div>
  );
}
