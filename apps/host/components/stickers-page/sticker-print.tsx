"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Poster, type PosterContent } from "./poster";
import {
  STICKER_HEIGHT,
  STICKER_WIDTH,
  Sticker,
  type StickerContent,
} from "./sticker";

/**
 * What a print holds: A4 pages of 2 stickers to cut out, or a page per
 * sticker with background to spare around it, for a print shop.
 */
export type StickerLayout = "sheet" | "shop";

/** A poster prints on A4, or on A3 as the same poster, larger. */
export type PosterLayout = "a4" | "a3";

const PER_SHEET = 2;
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
 * repeat the whole set as often as it fits in their 2 places, so the
 * copies keep their ratio (two mirrors to a door), and leave the rest
 * blank; more stickers take more sheets. A print shop's PDF has each once.
 */
export function StickerPrint({
  stickers,
  layout,
}: {
  stickers: StickerContent[];
  layout: StickerLayout;
}) {
  const page =
    layout === "sheet"
      ? "A4"
      : `${STICKER_WIDTH + 2 * BLEED}mm ${STICKER_HEIGHT + 2 * BLEED}mm`;
  const sheets = Math.ceil(stickers.length / PER_SHEET);
  const sets = Math.floor((sheets * PER_SHEET) / stickers.length);
  const printed = Array.from(
    { length: sets * stickers.length },
    (_, index) => stickers[index % stickers.length],
  );
  return (
    <PrintCopy page={page}>
      {layout === "sheet"
        ? Array.from({ length: sheets }, (_, sheet) => (
            <div
              key={sheet}
              className={cn(
                "grid w-[210mm] auto-rows-[136mm] grid-cols-[120mm] content-start justify-center gap-[2mm] pt-[11.5mm]",
                sheet > 0 && "break-before-page",
              )}
            >
              {printed
                .slice(sheet * PER_SHEET, (sheet + 1) * PER_SHEET)
                .map((sticker, place) => (
                  <Sticker key={place} {...sticker} className="rounded-[6mm]" />
                ))}
            </div>
          ))
        : stickers.map((sticker, index) => (
            <Sticker
              key={index}
              {...sticker}
              bleed={BLEED}
              className={index > 0 ? "break-before-page" : undefined}
            />
          ))}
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
