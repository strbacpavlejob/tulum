"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Poster, type PosterContent } from "./poster";
import { Sticker, type StickerContent } from "./sticker";

/**
 * What a print holds: an A4 page of 12 stickers to cut out, or a page per
 * sticker with background to spare around it, for a print shop.
 */
export type StickerLayout = "sheet" | "shop";

/** A poster prints on A4, or on A3 as the same poster, larger. */
export type PosterLayout = "a4" | "a3";

const PER_SHEET = 12;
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

/** The stickers as the browser prints them. */
export function StickerPrint({
  content,
  layout,
}: {
  content: StickerContent;
  layout: StickerLayout;
}) {
  const page =
    layout === "sheet" ? "A4" : `${60 + 2 * BLEED}mm ${68 + 2 * BLEED}mm`;
  return (
    <PrintCopy page={page}>
      {layout === "sheet" ? (
        <div className="grid w-[210mm] auto-rows-[68mm] grid-cols-[repeat(3,60mm)] content-start justify-center gap-[2mm] pt-[9.5mm]">
          {Array.from({ length: PER_SHEET }, (_, index) => (
            <Sticker key={index} {...content} className="rounded-[3mm]" />
          ))}
        </div>
      ) : (
        <Sticker {...content} bleed={BLEED} />
      )}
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
