"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Sticker, type StickerContent } from "./sticker";

/**
 * What a print holds: an A4 page of 12 stickers to cut out, or a page per
 * sticker with background to spare around it, for a print shop.
 */
export type StickerLayout = "sheet" | "shop";

const PER_SHEET = 12;
/** The print shop's bleed, in mm on every side. */
const BLEED = 3;

const subscribe = () => () => {};

/**
 * The stickers as the browser prints them: a copy outside the dashboard,
 * on the page's own body, that only shows on paper or in a PDF. While it is
 * there, printing the page prints nothing else.
 */
export function StickerPrint({
  content,
  layout,
}: {
  content: StickerContent;
  layout: StickerLayout;
}) {
  // There's no body to print into while the page renders on the server.
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!inBrowser) return null;

  const page =
    layout === "sheet" ? "A4" : `${60 + 2 * BLEED}mm ${68 + 2 * BLEED}mm`;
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
      {layout === "sheet" ? (
        <div className="grid w-[210mm] auto-rows-[68mm] grid-cols-[repeat(3,60mm)] content-start justify-center gap-[2mm] pt-[9.5mm]">
          {Array.from({ length: PER_SHEET }, (_, index) => (
            <Sticker key={index} {...content} className="rounded-[3mm]" />
          ))}
        </div>
      ) : (
        <Sticker {...content} bleed={BLEED} />
      )}
    </div>,
    document.body,
  );
}
