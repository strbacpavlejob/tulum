"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Banner, type BannerContent } from "./banner";
import { Poster, type PosterContent } from "./poster";
import {
  STICKER_SIZES,
  Sticker,
  type StickerContent,
  type StickerSize,
} from "./sticker";

/**
 * What a print holds: A4 pages of stickers to cut out, or a page per
 * sticker with background to spare around it, for a print shop.
 */
export type StickerLayout = "sheet" | "shop";

/** A poster prints on A4, or on A3 as the same poster, larger. */
export type PosterLayout = "a4" | "a3";

/** How an A4 sheet holds each size: in rows of 3 or 2 or one under
 * another, with the top margin that centres them on the page, and the
 * corners. */
const SHEETS = {
  small: {
    perSheet: 12,
    className: "auto-rows-[68mm] grid-cols-[repeat(3,60mm)] pt-[9.5mm]",
    rounded: "rounded-[3mm]",
  },
  standard: {
    perSheet: 4,
    className: "auto-rows-[110mm] grid-cols-[repeat(2,90mm)] pt-[37.5mm]",
    rounded: "rounded-[4.5mm]",
  },
  big: {
    perSheet: 2,
    className: "auto-rows-[136mm] grid-cols-[120mm] pt-[11.5mm]",
    rounded: "rounded-[6mm]",
  },
} as const satisfies Record<StickerSize, object>;

/** How many stickers of a size fit on an A4 sheet. */
export const perSheet = (size: StickerSize) => SHEETS[size].perSheet;
/** The corners a sticker of a size is cut with. */
export const roundedCorners = (size: StickerSize) => SHEETS[size].rounded;
/** The print shop's bleed, in mm on every side. */
const BLEED = 3;
/** A3 is A4 enlarged by √2; this keeps it to A3's 420 mm. */
const A3_ZOOM = 420 / 297;

const subscribe = () => () => {};

/**
 * What the browser prints: a copy outside the dashboard, on the page's own
 * body, that only shows on paper or in a PDF. While it is there, printing
 * the page prints nothing else.
 */
function PrintCopy({ page, children }: { page: string; children: ReactNode }) {
  // There's no body to print into while the page renders on the server.
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!inBrowser) return null;

  return createPortal(
    <div data-sticker-print="">
      <style>{`
        @page { size: ${page}; margin: 0; }
        [data-sticker-print] { display: none; }
        @media print {
          body > :not([data-sticker-print]) { display: none !important; }
          [data-sticker-print] { display: block; }
        }
      `}</style>
      {children}
    </div>,
    document.body,
  );
}

/**
 * The stickers as the browser prints them, in order. With three languages
 * each sticker gets a row of its own: Serbian, Russian, English. Sheets
 * repeat the whole set as often as it fits in their places (12 small,
 * 4 standard or 2 big), so the copies keep their ratio (two mirrors to a
 * door), and leave the rest blank; more stickers take more sheets. A print
 * shop's PDF has each once.
 */
export function StickerPrint({
  stickers,
  layout,
  size,
}: {
  stickers: StickerContent[];
  layout: StickerLayout;
  size: StickerSize;
}) {
  const { width, height } = STICKER_SIZES[size];
  const sheet = SHEETS[size];
  const page =
    layout === "sheet"
      ? "A4"
      : `${width + 2 * BLEED}mm ${height + 2 * BLEED}mm`;
  const sheets = Math.ceil(stickers.length / sheet.perSheet);
  const sets = Math.floor((sheets * sheet.perSheet) / stickers.length);
  const printed = Array.from(
    { length: sets * stickers.length },
    (_, index) => stickers[index % stickers.length],
  );
  return (
    <PrintCopy page={page}>
      {layout === "sheet"
        ? Array.from({ length: sheets }, (_, index) => (
            <div
              key={index}
              className={cn(
                "grid w-[210mm] content-start justify-center gap-[2mm]",
                sheet.className,
                index > 0 && "break-before-page",
              )}
            >
              {printed
                .slice(index * sheet.perSheet, (index + 1) * sheet.perSheet)
                .map((sticker, place) => (
                  <Sticker
                    key={place}
                    {...sticker}
                    size={size}
                    className={sheet.rounded}
                  />
                ))}
            </div>
          ))
        : stickers.map((sticker, index) => (
            <Sticker
              key={index}
              {...sticker}
              size={size}
              bleed={BLEED}
              className={index > 0 ? "break-before-page" : undefined}
            />
          ))}
    </PrintCopy>
  );
}

/** A banner prints on A3, A2 or A1 paper, the A4 design enlarged. */
export const BANNER_LAYOUTS = {
  a3: { width: 297, height: 420 },
  a2: { width: 420, height: 594 },
  a1: { width: 594, height: 841 },
} as const;
export type BannerLayout = keyof typeof BANNER_LAYOUTS;

/** The banner as the browser prints it, a page of its paper. CSS names no
 * page size past A3, so the sizes are given in mm. */
export function BannerPrint({
  content,
  layout,
}: {
  content: BannerContent;
  layout: BannerLayout;
}) {
  const { width, height } = BANNER_LAYOUTS[layout];
  return (
    <PrintCopy page={`${width}mm ${height}mm`}>
      <div style={{ zoom: width / 210 }}>
        <Banner {...content} />
      </div>
    </PrintCopy>
  );
}

/** The poster as the browser prints it, a page of its size. */
export function PosterPrint({
  content,
  layout,
}: {
  content: PosterContent;
  layout: PosterLayout;
}) {
  return (
    <PrintCopy page={layout === "a3" ? "A3" : "A4"}>
      <div style={{ zoom: layout === "a3" ? A3_ZOOM : 1 }}>
        <Poster {...content} />
      </div>
    </PrintCopy>
  );
}
