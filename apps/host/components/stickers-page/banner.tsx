import Logo from "@/components/common/logo";
import { cn } from "@/lib/utils";
import { qrCode } from "./qr-code";
import { nunito, type StickerContent } from "./sticker";
import { BANNER_COPY, stickerUrl, type StickerLanguage } from "./sticker-copy";

export interface BannerContent extends StickerContent {
  /** The language of the steps and the call to scan, as the lines'. */
  language: StickerLanguage;
  /** The night it's for, e.g. "Maskenbal · 31. 12.", on a pink badge; empty
   * for none. */
  event: string;
}

/* A piece of confetti, as on the poster: left and top in mm, width and
 * height, colour and turn in degrees. A square piece is round. */
type Confetti = [number, number, number, number, string, number];

/* Around the capybara and the QR code, clear of the text. */
const CONFETTI: readonly Confetti[] = [
  [146, 14, 2.4, 6.6, "#ffd166", -50],
  [190, 30, 3, 3, "#ec4899", 0],
  [196, 86, 1.9, 5.4, "#c4b5fd", -32],
  [20, 150, 2.4, 6.4, "#ec4899", 58],
  [184, 160, 2.8, 2.8, "#ffd166", 0],
  [26, 214, 2.6, 2.6, "#ffffff", 0],
  [182, 222, 1.9, 5.6, "#ffffff", -18],
];

/* Long headlines and venue names get smaller, so they keep to their space. */
function headlinePoints(headline: string): number {
  const length = headline.length;
  if (length <= 20) return 50;
  if (length <= 28) return 44;
  if (length <= 36) return 38;
  return 33;
}

function brandPoints(venueName: string | null): number {
  const length = `tulum × ${venueName ?? ""}`.length;
  if (length <= 22) return 26;
  if (length <= 30) return 21;
  if (length <= 38) return 17;
  return 14;
}

/**
 * A banner for the street in front of a venue on a special night, drawn on
 * A4 and printed larger: the stickers' night-purple to the paper's edges,
 * "tulum × <venue>" with the night's badge, the line beside the venue's
 * capybara, and the QR code as large as the lines leave room for, to scan
 * from a few steps away. It opens the venue's page, which joins the guest to the
 * event that's on and takes them to Matches (apps/mobile app/v/[id]). The
 * copy speaks of who's here, never of scanning to get in: the door checks
 * tickets with QR codes of its own. The code is printed small in the corner,
 * to tell the banners apart.
 */
export function Banner({
  headline,
  subline,
  venueName,
  mascot,
  code,
  venueId,
  language,
  event,
  className,
}: BannerContent & { className?: string }) {
  const url = stickerUrl(code, venueId);
  const qr = qrCode(url.href);
  const copy = BANNER_COPY[language];

  return (
    <div
      className={cn(
        nunito.className,
        "relative flex h-[297mm] w-[210mm] flex-col overflow-hidden bg-[linear-gradient(160deg,#140a30_0%,#2a1170_52%,#6747f7_100%)] px-[16mm] pt-[15mm] pb-[13mm] text-white [print-color-adjust:exact]",
        className,
      )}
    >
      <div className="absolute top-[4mm] -right-[30mm] size-[130mm] bg-[radial-gradient(circle,rgba(139,92,246,0.85)_0%,rgba(0,0,0,0)_68%)]" />
      <div className="absolute bottom-[34mm] left-1/2 size-[190mm] -translate-x-1/2 bg-[radial-gradient(circle,rgba(139,92,246,0.55)_0%,rgba(0,0,0,0)_62%)]" />
      {CONFETTI.map(([left, top, width, height, color, turn]) => (
        <span
          key={`${left}-${top}`}
          className="absolute"
          style={{
            left: `${left}mm`,
            top: `${top}mm`,
            width: `${width}mm`,
            height: `${height}mm`,
            borderRadius: width === height ? "50%" : "0.8mm",
            backgroundColor: color,
            transform: `rotate(${turn}deg)`,
          }}
        />
      ))}
      {/* A plain img loads while the printed copy is hidden on screen. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mascot}
        alt=""
        className="absolute top-[30mm] right-[8mm] h-[66mm] w-[80mm] object-contain"
      />

      <div
        className="relative flex items-center gap-[2.4mm] leading-none font-black whitespace-nowrap"
        style={{ fontSize: `${brandPoints(venueName)}pt` }}
      >
        {/* The logo as the stickers draw it: purple, its cut-outs the
            website's dark background. */}
        <span
          className="h-[1.1em] w-[1.32em] flex-none"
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

      {event.trim() ? (
        <span className="relative mt-[7mm] max-w-[100mm] flex-none -rotate-[3deg] self-start truncate rounded-[2.4mm] bg-[#ec4899] px-[3.4mm] pt-[1mm] pb-[1.6mm] text-[15pt] leading-none font-black tracking-[0.03em] uppercase shadow-[0_0_7mm_rgba(236,72,153,0.65)]">
          {event}
        </span>
      ) : null}

      <p
        className={cn(
          "relative w-[104mm] flex-none leading-[1.05] font-black text-balance",
          event.trim() ? "mt-[6mm]" : "mt-[12mm]",
        )}
        style={{ fontSize: `${headlinePoints(headline)}pt` }}
      >
        {headline}
      </p>
      <p className="relative mt-[4mm] w-[100mm] flex-none text-[17pt] leading-[1.2] font-bold text-balance text-[#c4b5fd]">
        {subline}
      </p>

      {/* The QR code takes the height the lines leave, up to 122 mm. */}
      <div className="relative mt-[8mm] flex min-h-0 flex-1 flex-col items-center justify-end">
        <div className="aspect-square max-h-[122mm] min-h-0 flex-1 overflow-hidden rounded-[6mm] shadow-[0_0_0_1.4mm_rgba(255,255,255,0.3),0_0_16mm_rgba(139,92,246,0.9)]">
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
        <p className="mt-[6mm] flex-none text-center text-[27pt] leading-[1.02] font-black text-balance">
          {copy.scan}
        </p>
        <p className="mt-[2.5mm] flex-none text-[16pt] leading-none font-extrabold text-[#c4b5fd]">
          {url.host}
        </p>
      </div>

      {/* See who's here, swipe, match: where the code leads, in a row. */}
      <ol className="relative mt-[8mm] flex flex-none items-center justify-center gap-[2.5mm]">
        {copy.steps.map((step, index) => (
          <li key={step} className="flex items-center gap-[2.5mm]">
            {index > 0 ? (
              <span className="text-[14pt] leading-none font-black text-[#c4b5fd]">
                →
              </span>
            ) : null}
            <span className="flex items-center gap-[1.8mm] rounded-full bg-white/12 py-[1.6mm] pr-[3.4mm] pl-[1.6mm] text-[11.5pt] leading-none font-black whitespace-nowrap shadow-[0_0_0_0.4mm_rgba(255,255,255,0.2)]">
              <span className="flex size-[6mm] items-center justify-center rounded-full bg-[#8b5cf6] text-[10pt]">
                {index + 1}
              </span>
              {step}
            </span>
          </li>
        ))}
      </ol>
      <p className="relative mt-[3mm] flex-none text-center text-[10pt] leading-[1.25] font-bold text-white/75">
        {copy.noInstall}
      </p>
      <span className="absolute bottom-[4mm] left-[16mm] text-[6pt] leading-none font-bold text-white/45">
        s-{code}
      </span>
    </div>
  );
}
