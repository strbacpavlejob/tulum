import { IconScissors } from "@tabler/icons-react";
import Logo from "@/components/common/logo";
import { cn } from "@/lib/utils";
import { qrCode } from "./qr-code";
import { nunito, type StickerContent } from "./sticker";
import { POSTER_COPY, stickerUrl, type StickerLanguage } from "./sticker-copy";

export interface PosterContent extends Omit<StickerContent, "mascot"> {
  /** The language of the steps and the call to scan, as the lines'. */
  language: StickerLanguage;
  /** Tear-off tabs along the bottom, each with the QR code. */
  tabs: boolean;
}

/** The website's dancing capybara (sections/feature-highlight), sharp enough
 * for A3. */
const HERO_MASCOT = "/images/mascots/cta-image.png";
/**
 * Find, swipe and match: the capybaras of the app's welcome screens
 * (apps/mobile/assets/images/welcome), the swipe one framed to show its cards.
 */
const STEP_MASCOTS = [
  { src: "/images/posters/find.webp", position: "50% 50%" },
  { src: "/images/posters/swipe.webp", position: "75% 50%" },
  { src: "/images/posters/match.webp", position: "50% 50%" },
];

const TAB_COUNT = 8;

/* A piece of confetti, as on the Instagram slides: left and top in mm,
 * width and height, colour and turn in degrees. A square piece is round. */
type Confetti = [number, number, number, number, string, number];

/* Around the capybara, clear of the headline. */
const CONFETTI: readonly Confetti[] = [
  [150, 11, 2.2, 6.2, "#ffd166", -50],
  [176, 22, 2.9, 2.9, "#ec4899", 0],
  [184, 60, 1.8, 5.2, "#c4b5fd", -32],
  [184, 100, 1.8, 5.4, "#ffffff", -18],
  [129, 106, 2.2, 6.2, "#ec4899", 58],
  [114, 112, 2.6, 2.6, "#ffd166", 0],
];

/* Long headlines and venue names get smaller, so they keep to their space. */
function headlinePoints(headline: string): number {
  const length = headline.length;
  if (length <= 24) return 46;
  if (length <= 33) return 40;
  if (length <= 37) return 36;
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
 * The headline's last sentence, on a line of its own, or else its last word
 * goes on the violet highlight, as the Instagram slides set their key words.
 */
function splitHeadline(headline: string): {
  lead: string;
  highlighted: string;
  ownLine: boolean;
} {
  const text = headline.trim();
  const lastSentence = /^(.*[.!?…])\s+(\S.*)$/.exec(text);
  if (lastSentence) {
    return {
      lead: lastSentence[1],
      highlighted: lastSentence[2],
      ownLine: true,
    };
  }
  const lastWord = /^(.*\s)(\S+)$/.exec(text);
  return lastWord
    ? { lead: lastWord[1], highlighted: lastWord[2], ownLine: false }
    : { lead: "", highlighted: text, ownLine: false };
}

function QrSvg({
  qr,
  label,
  className,
}: {
  qr: { size: number; path: string };
  label?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      className={cn("block", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={qr.path} fill="#140a30" />
    </svg>
  );
}

/**
 * A poster for a notice board, on A4: the stickers' night-purple card, kept
 * 7 mm from the paper's edges so any printer prints it whole, with the
 * headline beside the dancing capybara, the app's three steps, and the QR
 * code with the web app's address. Tear-off tabs along the bottom carry the
 * QR code again, for those who'd rather take it along. The code is printed
 * small in the corner, to tell the posters apart.
 */
export function Poster({
  headline,
  subline,
  venueName,
  code,
  venueId,
  language,
  tabs,
  className,
}: PosterContent & { className?: string }) {
  const url = stickerUrl(code, venueId);
  const qr = qrCode(url.href);
  const copy = POSTER_COPY[language];
  const { lead, highlighted, ownLine } = splitHeadline(headline);

  return (
    <div
      className={cn(
        nunito.className,
        "flex h-[297mm] w-[210mm] flex-col bg-white px-[7mm] pt-[7mm] text-white [print-color-adjust:exact]",
        !tabs && "pb-[7mm]",
        className,
      )}
    >
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[6mm] bg-[linear-gradient(160deg,#140a30_0%,#2a1170_52%,#6747f7_100%)] px-[13mm] pt-[12mm] pb-[11mm]">
        <div className="absolute top-[14mm] -right-[22mm] size-[132mm] bg-[radial-gradient(circle,rgba(139,92,246,0.85)_0%,rgba(0,0,0,0)_68%)]" />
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
          src={HERO_MASCOT}
          alt=""
          className="absolute top-[17mm] right-[4mm] h-[96mm] w-[64mm] object-contain"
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

        <p
          className="relative mt-[13mm] w-[114mm] leading-[1.1] font-black text-balance"
          style={{ fontSize: `${headlinePoints(headline)}pt` }}
        >
          {/* Its own block, so the lead and the highlight balance apart. */}
          {ownLine ? <span className="block">{lead}</span> : lead}
          <span className="rounded-[0.3em] bg-[#8b5cf6] px-[0.18em] pb-[0.04em] shadow-[0_0_9mm_rgba(139,92,246,0.85)] [box-decoration-break:clone]">
            {highlighted}
          </span>
        </p>
        <p className="relative mt-[6mm] w-[96mm] text-[16pt] leading-[1.2] font-bold text-balance text-[#c4b5fd]">
          {subline}
        </p>

        {/* The steps share their rows, so titles and texts line up. Without
            tabs the poster is taller, and they sit midway down the space. */}
        <ol
          className={cn(
            "relative grid grid-cols-3 gap-x-[6mm]",
            tabs ? "mt-auto" : "my-auto",
          )}
        >
          {copy.steps.map((step, index) => (
            <li
              key={step.title}
              className="row-span-3 grid grid-rows-subgrid justify-items-center text-center"
            >
              <div className="relative size-[30mm]">
                <div className="size-full overflow-hidden rounded-full bg-white/10 shadow-[0_0_0_0.6mm_rgba(255,255,255,0.2)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={STEP_MASCOTS[index].src}
                    alt=""
                    className="size-full object-cover"
                    style={{ objectPosition: STEP_MASCOTS[index].position }}
                  />
                </div>
                <span className="absolute top-0 left-0 flex size-[8.5mm] items-center justify-center rounded-full bg-[#8b5cf6] text-[13pt] leading-none font-black shadow-[0_0_5mm_rgba(139,92,246,0.85)]">
                  {index + 1}
                </span>
              </div>
              <p className="mt-[3.5mm] text-[13pt] leading-[1.05] font-black text-balance">
                {step.title}
              </p>
              <p className="mt-[1.5mm] text-[8.5pt] leading-[1.3] font-bold text-balance text-[#c4b5fd]">
                {step.body}
              </p>
            </li>
          ))}
        </ol>

        <div className="relative mt-[11mm] flex items-center gap-[4mm]">
          <div className="flex min-w-0 flex-1 flex-col items-start">
            <span className="-rotate-[4deg] rounded-[2.4mm] bg-[#ec4899] px-[3mm] pt-[0.8mm] pb-[1.3mm] text-[12pt] leading-none font-black tracking-[0.04em] uppercase shadow-[0_0_7mm_rgba(236,72,153,0.65)]">
              {copy.free}
            </span>
            <p className="mt-[5mm] text-[25pt] leading-[1.02] font-black text-balance">
              {copy.scan}
            </p>
            <p className="mt-[3mm] text-[15pt] leading-none font-extrabold text-[#c4b5fd]">
              {url.host}
            </p>
            <p className="mt-[2.5mm] text-[10pt] leading-[1.25] font-bold text-white/75">
              {copy.noInstall}
            </p>
          </div>
          {/* A hand-drawn arrow from the call to scan to the code. */}
          <svg
            viewBox="0 0 48 36"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mb-[18mm] w-[15mm] flex-none"
            aria-hidden
          >
            <path d="M4 8c12-6 28-4 36 14" />
            <path d="M31 19l9 5 3-10" />
          </svg>
          <div className="size-[58mm] flex-none overflow-hidden rounded-[4mm] shadow-[0_0_0_1mm_rgba(255,255,255,0.25)]">
            <QrSvg qr={qr} label={url.href} className="size-full" />
          </div>
        </div>
        <span className="absolute bottom-[4mm] left-[13mm] text-[6pt] leading-none font-bold text-white/45">
          s-{code}
        </span>
      </div>

      {tabs ? (
        <div className="relative mt-[4mm] flex h-[36mm] flex-none border-t-[0.3mm] border-dashed border-[#140a30]/35 text-[#140a30]">
          <IconScissors
            stroke={1.6}
            className="absolute -top-[2.4mm] left-[1.5mm] size-[4.6mm] -rotate-90 bg-white px-[0.4mm] text-[#140a30]/60"
          />
          {Array.from({ length: TAB_COUNT }, (_, index) => (
            <div
              key={index}
              className="flex flex-1 flex-col items-center border-l-[0.3mm] border-dashed border-[#140a30]/35 pt-[2.6mm] last:border-r-[0.3mm]"
            >
              <QrSvg qr={qr} className="size-[19mm]" />
              <span className="mt-[1.4mm] flex items-center gap-[1mm] text-[10pt] leading-none font-black">
                <span
                  className="h-[1.1em] w-[1.32em] flex-none"
                  style={
                    {
                      "--primary": "#6747f7",
                      "--background": "#ffffff",
                    } as React.CSSProperties
                  }
                >
                  <Logo className="size-full" />
                </span>
                tulum
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
