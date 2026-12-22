"use client";

import { useEffect, useRef, useState } from "react";
import { IconBrandInstagram, IconExternalLink } from "@tabler/icons-react";
import Logo from "@/components/common/logo";
import {
  nunito,
  Sticker,
  STICKER_SIZES,
} from "@/components/stickers-page/sticker";
import {
  STICKER_HOOK_USES,
  STICKER_HOOKS,
  STICKER_LANGUAGES,
  STICKER_MASCOTS,
  stickerUrl,
  venueCode,
  type StickerLanguage,
} from "@/components/stickers-page/sticker-copy";
import type { VenueType } from "@/lib/types/database";
import { cn } from "@/lib/utils";
import { SCENE_SIZE, StickerScene } from "./sticker-scene";
import {
  PREVIEW_SOURCE,
  VENUE_STICKER_PLACES,
  VENUE_STICKERS_COPY,
  type VenueStickerPlace,
} from "./venue-stickers-copy";

/** Where a venue writes to Tulum: its Instagram messages. */
const INSTAGRAM_DM_URL = "https://ig.me/m/tulum_app";

/** CSS px in a mm, as browsers draw mm. */
const PX_PER_MM = 96 / 25.4;
const STICKER_WIDTH_PX = STICKER_SIZES.standard.width * PX_PER_MM;

/** The stage's width before it is measured: a phone's, less the margins. */
const FIRST_STAGE_WIDTH = 343;

type View = "closeUp" | "inPlace";

interface VenueStickersPreviewProps {
  venue: { id: string; name: string; type: VenueType | null };
  /** The page's language from ?lang; the stickers start in it. */
  language: StickerLanguage;
}

/* The element's width, followed as it changes. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * A venue's door and mirror stickers as they will print (the standard size),
 * in any of the three languages, close up with a QR code that scans, or
 * drawn on a door or a mirror. Phone first: Instagram opens it in its own
 * browser.
 */
export function VenueStickersPreview({
  venue,
  language: initialLanguage,
}: VenueStickersPreviewProps) {
  const [language, setLanguage] = useState(initialLanguage);
  const copy = VENUE_STICKERS_COPY[language];
  const [place, setPlace] = useState<VenueStickerPlace>("door");
  const [stickerLanguage, setStickerLanguage] =
    useState<StickerLanguage>(initialLanguage);
  const [view, setView] = useState<View>("closeUp");
  const [stageRef, measured] = useWidth<HTMLDivElement>();
  const stageWidth = measured ?? FIRST_STAGE_WIDTH;

  const code = venueCode(venue.name);
  const hook = STICKER_HOOKS[stickerLanguage][STICKER_HOOK_USES.indexOf(place)];
  const sticker = (
    <Sticker
      headline={hook.headline}
      subline={hook.subline}
      venueName={venue.name}
      mascot={STICKER_MASCOTS[venue.type ?? "bar"] ?? STICKER_MASCOTS.bar}
      code={code}
      venueId={venue.id}
      source={PREVIEW_SOURCE}
      size="standard"
    />
  );
  // The page and its stickers switch together, and the address keeps the
  // language (Serbian without ?lang), so a shared link opens in it.
  const switchLanguage = (next: StickerLanguage) => {
    setLanguage(next);
    setStickerLanguage(next);
    const url = new URL(window.location.href);
    if (next === "sr") url.searchParams.delete("lang");
    else url.searchParams.set("lang", next);
    window.history.replaceState(window.history.state, "", url);
    document.title = `tulum × ${venue.name} · ${VENUE_STICKERS_COPY[next].title}`;
  };
  const closeUpZoom = Math.min(
    Math.max((stageWidth * 0.8) / STICKER_WIDTH_PX, 0.6),
    1.7,
  );

  return (
    <div
      className={cn(
        nunito.className,
        "relative min-h-dvh overflow-x-clip bg-[#0d0820] text-white",
      )}
      lang={language}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(56rem 36rem at 90% -10%,rgba(103,71,247,0.38),transparent 62%),radial-gradient(40rem 30rem at -15% 105%,rgba(139,92,246,0.2),transparent 60%)",
        }}
      />
      <main className="relative mx-auto grid max-w-xl gap-6 px-4 pt-5 pb-12 [grid-template-areas:'header'_'places'_'stage'_'language'_'info'] sm:px-6 lg:max-w-5xl lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-x-14 lg:gap-y-7 lg:pt-12 lg:[grid-template-areas:'stage_header'_'stage_places'_'stage_language'_'stage_info']">
        <header className="flex min-w-0 flex-col gap-3 [grid-area:header]">
          <div className="flex items-center justify-between gap-3">
            <a
              href="/guest"
              className="flex items-center gap-2 text-lg font-black"
            >
              <span
                className="h-[22px] w-[26px]"
                style={
                  {
                    "--primary": "#a78bfa",
                    "--background": "#0d0820",
                  } as React.CSSProperties
                }
              >
                <Logo className="size-full" />
              </span>
              tulum
            </a>
            <Choice
              label={copy.pageLanguageLabel}
              options={STICKER_LANGUAGES.map((item) => ({
                value: item,
                label: item.toUpperCase(),
              }))}
              value={language}
              onChange={switchLanguage}
              compact
            />
          </div>
          <p className="mt-3 text-sm font-extrabold tracking-wide text-[#c4b5fd] uppercase">
            {copy.eyebrow}
          </p>
          <h1 className="text-[clamp(2rem,9vw,3.25rem)] leading-[1.02] font-black break-words text-balance">
            tulum <span className="text-[#a78bfa]">×</span> {venue.name}
          </h1>
          <p className="max-w-prose text-base text-white/75">{copy.lead}</p>
        </header>

        <section className="flex min-w-0 flex-col gap-2 [grid-area:places]">
          <h2 className="text-sm font-bold text-white/65">{copy.placeLabel}</h2>
          <Choice
            label={copy.placeLabel}
            options={VENUE_STICKER_PLACES.map((item) => ({
              value: item,
              label: copy.places[item].label,
            }))}
            value={place}
            onChange={setPlace}
          />
          <p className="text-sm text-white/70">{copy.places[place].note}</p>
        </section>

        <section className="flex min-w-0 flex-col gap-3 [grid-area:stage] lg:sticky lg:top-8 lg:self-start">
          <div
            ref={stageRef}
            className="relative aspect-[3/4] w-full overflow-hidden rounded-[28px] bg-white/[0.045] ring-1 ring-white/10"
            lang={stickerLanguage}
          >
            {view === "closeUp" ? (
              <div className="absolute inset-0 grid place-items-center">
                <div
                  key={`${place}-${stickerLanguage}`}
                  className="shadow-[0_24px_50px_-18px_rgba(0,0,0,0.75)] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-300"
                  style={{ zoom: closeUpZoom }}
                >
                  {sticker}
                </div>
              </div>
            ) : (
              <StickerScene
                place={place}
                sticker={sticker}
                scale={stageWidth / SCENE_SIZE.width}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Choice
              label={`${copy.closeUp} / ${copy.inPlace[place]}`}
              options={[
                { value: "closeUp", label: copy.closeUp },
                { value: "inPlace", label: copy.inPlace[place] },
              ]}
              value={view}
              onChange={setView}
              compact
            />
            <p className="text-sm font-bold text-white/60">
              {copy.size}
              {place === "mirror" ? " · ×2" : null}
            </p>
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-2 [grid-area:language]">
          <h2 className="text-sm font-bold text-white/65">
            {copy.stickerLanguage}
          </h2>
          <Choice
            label={copy.stickerLanguage}
            options={STICKER_LANGUAGES.map((item) => ({
              value: item,
              label: copy.languages[item],
            }))}
            value={stickerLanguage}
            onChange={setStickerLanguage}
          />
        </section>

        <section className="flex min-w-0 flex-col gap-6 [grid-area:info]">
          <div className="rounded-3xl bg-white/[0.05] p-5 ring-1 ring-white/10">
            <h2 className="text-lg leading-tight font-black">
              {copy.scanTitle}
            </h2>
            <ol className="mt-4 flex flex-col gap-3">
              {copy.scanSteps.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="grid size-7 flex-none place-items-center rounded-full bg-[#6747f7] text-sm font-black">
                    {index + 1}
                  </span>
                  <span className="pt-0.5 text-white/85">{step}</span>
                </li>
              ))}
            </ol>
            {/* Only where a phone can scan the screen. */}
            <p className="mt-4 hidden text-sm text-white/60 [@media(pointer:fine)]:block">
              {copy.scanHint}
            </p>
            <a
              href={stickerUrl(code, venue.id, PREVIEW_SOURCE).href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#c4b5fd] underline-offset-4 hover:underline"
            >
              {copy.openLink}
              <IconExternalLink className="size-4" aria-hidden />
            </a>
          </div>
          <p className="text-xl leading-snug font-black text-balance">
            {copy.free}
          </p>
          <a
            href={INSTAGRAM_DM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#6747f7] px-6 text-base font-black shadow-[0_12px_30px_-12px_rgba(103,71,247,0.95)] transition-colors hover:bg-[#7a5cff] sm:self-start"
          >
            <IconBrandInstagram className="size-5" aria-hidden />
            {copy.contact}
          </a>
        </section>
      </main>
    </div>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Sized to its labels rather than the row's width. */
  compact?: boolean;
}

/* A row of buttons of which one is on, large enough for a thumb. */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  compact = false,
}: ChoiceProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "gap-1 rounded-2xl bg-white/[0.06] p-1 ring-1 ring-white/10",
        compact ? "inline-flex" : "grid",
      )}
      style={
        compact
          ? undefined
          : {
              gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
            }
      }
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-11 rounded-xl px-3 text-sm leading-tight font-extrabold transition-colors focus-visible:ring-2 focus-visible:ring-[#c4b5fd] focus-visible:outline-none",
              on
                ? "bg-[#6747f7] text-white shadow-[0_6px_16px_-8px_rgba(103,71,247,0.9)]"
                : "text-white/70 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
