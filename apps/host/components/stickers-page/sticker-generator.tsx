"use client";

import { useState } from "react";
import {
  IconChalkboard,
  IconCopy,
  IconDownload,
  IconFlag,
  IconPrinter,
  IconSticker,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { VenuePicker } from "@/components/common/venue-picker";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Venue, VenueType } from "@/lib/types/database";
import { cn } from "@/lib/utils";
import { Banner } from "./banner";
import { Poster } from "./poster";
import { qrSvgFile } from "./qr-code";
import {
  STICKER_SIZES,
  Sticker,
  type StickerContent,
  type StickerSize,
} from "./sticker";
import {
  BANNER_HOOK_USES,
  BANNER_HOOKS,
  POSTER_HOOK_USES,
  POSTER_HOOKS,
  STICKER_CODE,
  STICKER_HOOK_COPIES,
  STICKER_HOOK_USES,
  STICKER_HOOKS,
  STICKER_LANGUAGES,
  STICKER_MASCOTS,
  displayName,
  stickerUrl,
  venueCode,
  type StickerLanguage,
} from "./sticker-copy";
import {
  BANNER_LAYOUTS,
  BannerPrint,
  PosterPrint,
  StickerPrint,
  perSheet,
  roundedCorners,
  type BannerLayout,
  type PosterLayout,
  type StickerLayout,
} from "./sticker-print";

const VENUE_TYPES = Object.keys(STICKER_MASCOTS) as VenueType[];
const SIZES = Object.keys(STICKER_SIZES) as StickerSize[];
const BANNER_SIZES = Object.keys(BANNER_LAYOUTS) as BannerLayout[];

/** A sticker, a poster for a notice board, or a banner for a venue's night. */
type Kind = "sticker" | "poster" | "banner";
const KINDS = [
  { kind: "sticker", Icon: IconSticker },
  { kind: "poster", Icon: IconChalkboard },
  { kind: "banner", Icon: IconFlag },
] as const;
const TOGGLE_ITEM =
  "data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary px-4";

/** A line to pick, with where it fits under it. */
function HookLabel({
  htmlFor,
  headline,
  use,
}: {
  htmlFor: string;
  headline: string;
  use: string;
}) {
  return (
    <Label
      htmlFor={htmlFor}
      className="flex flex-col items-start gap-0.5 font-normal"
    >
      <span className="font-medium">{headline}</span>
      <span className="text-muted-foreground text-xs">{use}</span>
    </Label>
  );
}

/**
 * Makes a venue's stickers or a spot's, a poster for a notice board, or a
 * banner for the street in front of a venue on a special night: pick the
 * venue (its code and capybara follow), then the stickers (the door's, the
 * mirror's, ...) and their languages, or the poster's or banner's language
 * and line, and print an A4 sheet of stickers or a print shop's PDF, the
 * poster on A4 or A3, or the banner on A3 to A1. Each sticker prints in every language picked, side by
 * side. The QR code opens the web app tagged s-<code>, which becomes the
 * first source of the guests who sign up from it.
 */
export function StickerGenerator({ venues }: { venues: Venue[] }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>("sticker");
  const [venue, setVenue] = useState<Venue | null>(null);
  const [code, setCode] = useState("");
  // The poster's or banner's language and line.
  const [language, setLanguage] = useState<StickerLanguage>("sr");
  const [hook, setHook] = useState(0);
  // The stickers to print, by STICKER_HOOKS index, and their languages.
  const [stickerHooks, setStickerHooks] = useState<number[]>([0]);
  const [stickerLanguages, setStickerLanguages] = useState<StickerLanguage[]>([
    ...STICKER_LANGUAGES,
  ]);
  const [headline, setHeadline] = useState(STICKER_HOOKS.sr[0].headline);
  const [subline, setSubline] = useState(STICKER_HOOKS.sr[0].subline);
  const [mascot, setMascot] = useState<VenueType>("bar");
  const [layout, setLayout] = useState<StickerLayout>("sheet");
  const [size, setSize] = useState<StickerSize>("standard");
  const [posterLayout, setPosterLayout] = useState<PosterLayout>("a4");
  const [bannerLayout, setBannerLayout] = useState<BannerLayout>("a2");
  // The night on the banner's badge.
  const [event, setEvent] = useState("");
  const [tabs, setTabs] = useState(true);
  const copy = (key: string) => `dashboard.stickersPage.${key}`;
  // The printed size, for the copy that names it.
  const sizeValues = {
    ...STICKER_SIZES[size],
    pageWidth: STICKER_SIZES[size].width + 6,
    pageHeight: STICKER_SIZES[size].height + 6,
    perSheet: perSheet(size),
  };
  // The preview stays as wide on screen at every size: the smaller ones are
  // drawn larger than their print.
  const previewZoom = STICKER_SIZES.big.width / STICKER_SIZES[size].width;
  const previewRounded = roundedCorners(size);
  const poster = kind === "poster";
  const banner = kind === "banner";
  // A poster and a banner have one language and one line.
  const single = poster || banner;
  const lineHooks = banner ? BANNER_HOOKS : POSTER_HOOKS;

  const validCode = STICKER_CODE.test(code);
  const link = stickerUrl(code, venue?.id).href;
  const target = {
    venueName: venue ? displayName(venue.name) : null,
    code,
    venueId: venue?.id ?? null,
  };
  const posterContent = { ...target, headline, subline, language, tabs };
  const bannerContent = {
    ...target,
    headline,
    subline,
    language,
    event,
    mascot: STICKER_MASCOTS[mascot],
  };
  // Only a single sticker in a single language takes edited lines.
  const oneSticker = stickerHooks.length === 1 && stickerLanguages.length === 1;
  // Each sticker in each language, a row per sticker and copy.
  const stickers: StickerContent[] = stickerHooks.flatMap((index) =>
    Array.from({ length: STICKER_HOOK_COPIES[STICKER_HOOK_USES[index]] }, () =>
      stickerLanguages.map((item) => ({
        ...target,
        ...(oneSticker ? { headline, subline } : STICKER_HOOKS[item][index]),
        mascot: STICKER_MASCOTS[mascot],
      })),
    ).flat(),
  );
  // A banner joins guests to the venue's event, so it needs the venue.
  const printable =
    validCode && (poster || (banner ? venue !== null : stickers.length > 0));

  const pickVenue = (next: Venue | null) => {
    setVenue(next);
    setCode(next ? venueCode(next.name) : "");
    setMascot(
      next && next.venue_type in STICKER_MASCOTS ? next.venue_type : "bar",
    );
  };

  const setLines = (line: { headline: string; subline: string }) => {
    setHeadline(line.headline);
    setSubline(line.subline);
  };

  // A language or line brings its lines back, over any edits.
  const pickHook = (
    nextLanguage: StickerLanguage,
    index: number,
    hooks = lineHooks,
  ) => {
    setLanguage(nextLanguage);
    setHook(index);
    setLines(hooks[nextLanguage][index]);
  };

  // Kept in STICKER_HOOKS and STICKER_LANGUAGES order, the print's order.
  const pickStickers = (
    nextHooks: number[],
    nextLanguages: StickerLanguage[],
  ) => {
    const hooks = STICKER_HOOKS.sr
      .map((_, index) => index)
      .filter((index) => nextHooks.includes(index));
    const languages = STICKER_LANGUAGES.filter((item) =>
      nextLanguages.includes(item),
    );
    setStickerHooks(hooks);
    setStickerLanguages(languages);
    if (hooks.length === 1 && languages.length === 1) {
      setLines(STICKER_HOOKS[languages[0]][hooks[0]]);
    }
  };

  // A poster and a banner have lines of their own.
  const pickKind = (next: Kind) => {
    setKind(next);
    if (next === "poster") pickHook(language, 0, POSTER_HOOKS);
    else if (next === "banner") pickHook(language, 0, BANNER_HOOKS);
    else pickStickers(stickerHooks, stickerLanguages);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t(copy("sticker.copied")));
    } catch {
      toast.error(t(copy("sticker.notCopied")));
    }
  };

  const downloadQr = () => {
    const file = new Blob([qrSvgFile(link)], { type: "image/svg+xml" });
    const href = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = `tulum-qr-s-${code}.svg`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  return (
    // One column on phones that the previews can't widen, two from lg.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <ToggleGroup
          type="single"
          variant="outline"
          size="lg"
          value={kind}
          onValueChange={(value) => {
            if (value) pickKind(value as Kind);
          }}
          aria-label={t(copy("kinds.label"))}
          className="self-start"
        >
          {KINDS.map(({ kind: item, Icon }) => (
            <ToggleGroupItem
              key={item}
              value={item}
              className="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary px-5"
            >
              <Icon />
              {t(copy(`kinds.${item}`))}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Card>
          <CardHeader>
            <CardTitle>{t(copy("venue.title"))}</CardTitle>
            <CardDescription>{t(copy("venue.description"))}</CardDescription>
          </CardHeader>
          <CardContent>
            <VenuePicker
              venues={venues}
              selectedId={venue?.id ?? null}
              onSelect={pickVenue}
              none={{
                name: t(copy("venue.none")),
                detail: t(copy("venue.noneDetail")),
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t(copy(`${kind}.title`))}</CardTitle>
            <CardDescription>{t(copy(`${kind}.description`))}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5 text-sm">
            <div className="flex flex-col gap-2">
              <Label htmlFor="sticker-code">{t(copy("sticker.code"))}</Label>
              <Input
                id="sticker-code"
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.trim().toLowerCase())
                }
                placeholder={
                  poster ? "etf-tabla" : banner ? "v-kst-maskenbal" : "etf"
                }
                aria-invalid={code !== "" && !validCode}
                className="max-w-xs font-mono"
              />
              {code !== "" && !validCode ? (
                <p className="text-destructive">
                  {t(copy("sticker.codeInvalid"))}
                </p>
              ) : (
                <p className="text-muted-foreground">
                  {t(copy(`${kind}.codeHint`))}
                </p>
              )}
              {banner && !venue ? (
                <p className="text-destructive">
                  {t(copy("banner.needsVenue"))}
                </p>
              ) : validCode ? (
                <p className="text-muted-foreground">
                  {t(copy(venue ? "sticker.venueLink" : "sticker.spotLink"))}
                </p>
              ) : null}
              {validCode ? (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="bg-muted rounded px-2 py-1 text-xs break-all">
                    {link}
                  </code>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => void copyLink()}
                  >
                    <IconCopy />
                    {t(copy("sticker.copyLink"))}
                  </Button>
                </div>
              ) : null}
            </div>

            {single ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label>{t(copy("sticker.language"))}</Label>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={language}
                    onValueChange={(value) => {
                      if (value) pickHook(value as StickerLanguage, hook);
                    }}
                    className="self-start"
                  >
                    {STICKER_LANGUAGES.map((item) => (
                      <ToggleGroupItem
                        key={item}
                        value={item}
                        className={TOGGLE_ITEM}
                      >
                        {t(copy(`sticker.languages.${item}`))}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>

                <div className="flex flex-col gap-2">
                  <Label>{t(copy("sticker.hook"))}</Label>
                  <RadioGroup
                    value={String(hook)}
                    onValueChange={(value) => pickHook(language, Number(value))}
                  >
                    {lineHooks[language].map((item, index) => (
                      <div
                        key={item.headline}
                        className="flex items-start gap-2"
                      >
                        <RadioGroupItem
                          value={String(index)}
                          id={`poster-hook-${index}`}
                          className="mt-0.5"
                        />
                        <HookLabel
                          htmlFor={`poster-hook-${index}`}
                          headline={item.headline}
                          use={t(
                            copy(
                              banner
                                ? `banner.hookUses.${BANNER_HOOK_USES[index]}`
                                : `poster.hookUses.${POSTER_HOOK_USES[index]}`,
                            ),
                          )}
                        />
                      </div>
                    ))}
                  </RadioGroup>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <Label>{t(copy("sticker.hooks"))}</Label>
                  {STICKER_HOOKS.sr.map((item, index) => (
                    <div key={item.headline} className="flex items-start gap-2">
                      <Checkbox
                        id={`sticker-hook-${index}`}
                        checked={stickerHooks.includes(index)}
                        onCheckedChange={(checked) =>
                          pickStickers(
                            checked === true
                              ? [...stickerHooks, index]
                              : stickerHooks.filter((other) => other !== index),
                            stickerLanguages,
                          )
                        }
                        className="mt-0.5"
                      />
                      <HookLabel
                        htmlFor={`sticker-hook-${index}`}
                        headline={
                          STICKER_HOOKS[stickerLanguages[0] ?? "sr"][index]
                            .headline
                        }
                        use={t(
                          copy(`sticker.hookUses.${STICKER_HOOK_USES[index]}`),
                        )}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-2">
                  <Label>{t(copy("sticker.language"))}</Label>
                  <ToggleGroup
                    type="multiple"
                    variant="outline"
                    value={stickerLanguages}
                    onValueChange={(value) =>
                      pickStickers(stickerHooks, value as StickerLanguage[])
                    }
                    className="self-start"
                  >
                    {STICKER_LANGUAGES.map((item) => (
                      <ToggleGroupItem
                        key={item}
                        value={item}
                        className={TOGGLE_ITEM}
                      >
                        {t(copy(`sticker.languages.${item}`))}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <p className="text-muted-foreground">
                    {t(copy("sticker.languagesHint"))}
                  </p>
                </div>
              </>
            )}

            {single || oneSticker ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="sticker-headline">
                    {t(copy("sticker.headline"))}
                  </Label>
                  <Input
                    id="sticker-headline"
                    value={headline}
                    maxLength={40}
                    onChange={(event) => setHeadline(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="sticker-subline">
                    {t(copy("sticker.subline"))}
                  </Label>
                  <Input
                    id="sticker-subline"
                    value={subline}
                    maxLength={single ? 60 : 50}
                    onChange={(event) => setSubline(event.target.value)}
                  />
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground">
                {t(
                  copy(
                    stickers.length > 0 ? "sticker.editOne" : "sticker.pickOne",
                  ),
                )}
              </p>
            )}

            {banner ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="banner-event">{t(copy("banner.event"))}</Label>
                <Input
                  id="banner-event"
                  value={event}
                  maxLength={28}
                  onChange={(change) => setEvent(change.target.value)}
                  placeholder={t(copy("banner.eventPlaceholder"))}
                  className="max-w-xs"
                />
                <p className="text-muted-foreground">
                  {t(copy("banner.eventHint"))}
                </p>
              </div>
            ) : null}

            {poster ? null : (
              <div className="flex flex-col gap-2">
                <Label>{t(copy("sticker.mascot"))}</Label>
                <Select
                  value={mascot}
                  onValueChange={(value) => setMascot(value as VenueType)}
                >
                  <SelectTrigger
                    className="w-60"
                    aria-label={t(copy("sticker.mascot"))}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VENUE_TYPES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {t(`venueDialog.types.${item}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t(copy("print.title"))}</CardTitle>
            <CardDescription>{t(copy("print.description"))}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {banner ? (
              <Select
                value={bannerLayout}
                onValueChange={(value) =>
                  setBannerLayout(value as BannerLayout)
                }
              >
                <SelectTrigger
                  className="w-full max-w-md"
                  aria-label={t(copy("print.layout"))}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BANNER_SIZES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {t(
                        copy(`print.bannerLayouts.${item}`),
                        BANNER_LAYOUTS[item],
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : poster ? (
              <>
                <Select
                  value={posterLayout}
                  onValueChange={(value) =>
                    setPosterLayout(value as PosterLayout)
                  }
                >
                  <SelectTrigger
                    className="w-full max-w-md"
                    aria-label={t(copy("print.layout"))}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="a4">
                      {t(copy("print.layouts.a4"))}
                    </SelectItem>
                    <SelectItem value="a3">
                      {t(copy("print.layouts.a3"))}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-2">
                  <Switch
                    id="poster-tabs"
                    checked={tabs}
                    onCheckedChange={setTabs}
                  />
                  <Label htmlFor="poster-tabs">{t(copy("print.tabs"))}</Label>
                </div>
              </>
            ) : (
              <>
                <Select
                  value={size}
                  onValueChange={(value) => setSize(value as StickerSize)}
                >
                  <SelectTrigger
                    className="w-full max-w-md"
                    aria-label={t(copy("print.size"))}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SIZES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {t(copy(`print.sizes.${item}`), {
                          ...STICKER_SIZES[item],
                          perSheet: perSheet(item),
                        })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={layout}
                  onValueChange={(value) => setLayout(value as StickerLayout)}
                >
                  <SelectTrigger
                    className="w-full max-w-md"
                    aria-label={t(copy("print.layout"))}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sheet">
                      {t(copy("print.layouts.sheet"), sizeValues)}
                    </SelectItem>
                    <SelectItem value="shop">
                      {t(copy("print.layouts.shop"))}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={!printable} onClick={() => window.print()}>
                <IconPrinter />
                {t(copy("print.print"))}
              </Button>
              <Button
                variant="outline"
                disabled={!validCode}
                onClick={downloadQr}
              >
                <IconDownload />
                {t(copy("print.downloadQr"))}
              </Button>
            </div>
            <p className="text-muted-foreground">
              {t(
                copy(
                  banner
                    ? "print.bannerHint"
                    : poster
                      ? "print.posterHint"
                      : "print.hint",
                ),
                sizeValues,
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="lg:sticky lg:top-4">
        <CardHeader>
          <CardTitle>{t(copy("preview.title"))}</CardTitle>
          <CardDescription>
            {t(
              copy(
                banner
                  ? "preview.bannerDescription"
                  : poster
                    ? "preview.posterDescription"
                    : stickers.length > 1
                      ? "preview.sheetDescription"
                      : "preview.description",
              ),
              sizeValues,
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          {printable && banner ? (
            <div className="[zoom:0.29] min-[360px]:[zoom:0.34] sm:[zoom:0.5] md:[zoom:0.45] lg:[zoom:0.4] xl:[zoom:0.5]">
              <Banner {...bannerContent} className="shadow-lg" />
            </div>
          ) : validCode && poster ? (
            // Scaled to its card: on a phone, beside the sidebar, and in
            // the second column from lg.
            <div className="[zoom:0.29] min-[360px]:[zoom:0.34] sm:[zoom:0.5] md:[zoom:0.45] lg:[zoom:0.4] xl:[zoom:0.5]">
              <Poster {...posterContent} className="rounded-[2mm] shadow-lg" />
            </div>
          ) : validCode && !banner && stickers.length === 1 ? (
            <div className="[zoom:0.5] min-[360px]:[zoom:0.6] sm:[zoom:0.75]">
              <div style={{ zoom: previewZoom }}>
                <Sticker
                  {...stickers[0]}
                  size={size}
                  className={cn(previewRounded, "shadow-lg")}
                />
              </div>
            </div>
          ) : validCode && !banner && stickers.length > 1 ? (
            // Three across fits a phone at this size.
            <div
              className="grid gap-[4mm] [zoom:0.19] min-[360px]:[zoom:0.21] sm:[zoom:0.3] lg:[zoom:0.25] xl:[zoom:0.3]"
              style={{
                gridTemplateColumns: `repeat(${stickerLanguages.length}, ${STICKER_SIZES.big.width}mm)`,
              }}
            >
              {stickers.map((item, index) => (
                <div key={index} style={{ zoom: previewZoom }}>
                  <Sticker
                    {...item}
                    size={size}
                    className={cn(previewRounded, "shadow-lg")}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div
              className={cn(
                "text-muted-foreground flex max-w-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm",
                single ? "aspect-[210/297] w-[105mm]" : "h-[110mm] w-[90mm]",
              )}
            >
              {t(
                copy(
                  banner
                    ? "preview.bannerEmpty"
                    : poster
                      ? "preview.posterEmpty"
                      : validCode
                        ? "sticker.pickOne"
                        : "preview.empty",
                ),
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {printable && banner ? (
        <BannerPrint content={bannerContent} layout={bannerLayout} />
      ) : validCode && poster ? (
        <PosterPrint content={posterContent} layout={posterLayout} />
      ) : printable ? (
        <StickerPrint stickers={stickers} layout={layout} size={size} />
      ) : null}
    </div>
  );
}
