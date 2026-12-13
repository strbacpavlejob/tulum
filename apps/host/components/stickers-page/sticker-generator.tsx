"use client";

import { useState } from "react";
import {
  IconChalkboard,
  IconCopy,
  IconDownload,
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
import { Poster } from "./poster";
import { qrSvgFile } from "./qr-code";
import { Sticker } from "./sticker";
import {
  POSTER_HOOK_USES,
  POSTER_HOOKS,
  STICKER_CODE,
  STICKER_HOOK_USES,
  STICKER_HOOKS,
  STICKER_LANGUAGES,
  STICKER_MASCOTS,
  stickerUrl,
  venueCode,
  type StickerLanguage,
} from "./sticker-copy";
import {
  PosterPrint,
  StickerPrint,
  type PosterLayout,
  type StickerLayout,
} from "./sticker-print";

const VENUE_TYPES = Object.keys(STICKER_MASCOTS) as VenueType[];

/** A sticker, or a poster for a notice board. */
type Kind = "sticker" | "poster";
const KINDS = [
  { kind: "sticker", Icon: IconSticker },
  { kind: "poster", Icon: IconChalkboard },
] as const;
const HOOKS = { sticker: STICKER_HOOKS, poster: POSTER_HOOKS };
const HOOK_USES = { sticker: STICKER_HOOK_USES, poster: POSTER_HOOK_USES };

/**
 * Makes a venue's stickers or a spot's, or a poster for a notice board: pick
 * the venue (its code and capybara follow), the language and hook, then
 * print an A4 sheet of stickers or a print shop's PDF, or the poster on A4
 * or A3. The QR code opens the web app tagged s-<code>, which becomes the
 * first source of the guests who sign up from it.
 */
export function StickerGenerator({ venues }: { venues: Venue[] }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>("sticker");
  const [venue, setVenue] = useState<Venue | null>(null);
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState<StickerLanguage>("sr");
  const [hook, setHook] = useState(0);
  const [headline, setHeadline] = useState(STICKER_HOOKS.sr[0].headline);
  const [subline, setSubline] = useState(STICKER_HOOKS.sr[0].subline);
  const [mascot, setMascot] = useState<VenueType>("bar");
  const [layout, setLayout] = useState<StickerLayout>("sheet");
  const [posterLayout, setPosterLayout] = useState<PosterLayout>("a4");
  const [tabs, setTabs] = useState(true);
  const copy = (key: string) => `dashboard.stickersPage.${key}`;
  const poster = kind === "poster";

  const validCode = STICKER_CODE.test(code);
  const link = stickerUrl(code, venue?.id).href;
  const shared = {
    headline,
    subline,
    venueName: venue?.name ?? null,
    code,
    venueId: venue?.id ?? null,
  };
  const stickerContent = { ...shared, mascot: STICKER_MASCOTS[mascot] };
  const posterContent = { ...shared, language, tabs };

  const pickVenue = (next: Venue | null) => {
    setVenue(next);
    setCode(next ? venueCode(next.name) : "");
    setMascot(
      next && next.venue_type in STICKER_MASCOTS ? next.venue_type : "bar",
    );
  };

  // A language or hook brings its lines back, over any edits.
  const pickHook = (
    nextLanguage: StickerLanguage,
    index: number,
    nextKind = kind,
  ) => {
    setLanguage(nextLanguage);
    setHook(index);
    setHeadline(HOOKS[nextKind][nextLanguage][index].headline);
    setSubline(HOOKS[nextKind][nextLanguage][index].subline);
  };

  // A poster has lines of its own, for a notice board.
  const pickKind = (next: Kind) => {
    setKind(next);
    pickHook(language, 0, next);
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
                placeholder={poster ? "etf-tabla" : "etf"}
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
              {validCode ? (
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
                    className="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary px-4"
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
                {HOOKS[kind][language].map((item, index) => (
                  <div key={item.headline} className="flex items-start gap-2">
                    <RadioGroupItem
                      value={String(index)}
                      id={`sticker-hook-${index}`}
                      className="mt-0.5"
                    />
                    <Label
                      htmlFor={`sticker-hook-${index}`}
                      className="flex flex-col items-start gap-0.5 font-normal"
                    >
                      <span className="font-medium">{item.headline}</span>
                      <span className="text-muted-foreground text-xs">
                        {t(copy(`${kind}.hookUses.${HOOK_USES[kind][index]}`))}
                      </span>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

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
                  maxLength={poster ? 60 : 50}
                  onChange={(event) => setSubline(event.target.value)}
                />
              </div>
            </div>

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
            {poster ? (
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
                    {t(copy("print.layouts.sheet"))}
                  </SelectItem>
                  <SelectItem value="shop">
                    {t(copy("print.layouts.shop"))}
                  </SelectItem>
                </SelectContent>
              </Select>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={!validCode} onClick={() => window.print()}>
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
              {t(copy(poster ? "print.posterHint" : "print.hint"))}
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
                poster ? "preview.posterDescription" : "preview.description",
              ),
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          {validCode && poster ? (
            // Scaled to its card: on a phone, beside the sidebar, and in
            // the second column from lg.
            <div className="[zoom:0.29] min-[360px]:[zoom:0.34] sm:[zoom:0.5] md:[zoom:0.45] lg:[zoom:0.4] xl:[zoom:0.5]">
              <Poster {...posterContent} className="rounded-[2mm] shadow-lg" />
            </div>
          ) : validCode ? (
            <div className="[zoom:1] min-[360px]:[zoom:1.2] sm:[zoom:1.5]">
              <Sticker
                {...stickerContent}
                className="rounded-[3mm] shadow-lg"
              />
            </div>
          ) : (
            <div
              className={cn(
                "text-muted-foreground flex max-w-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm",
                poster ? "aspect-[210/297] w-[105mm]" : "h-[102mm] w-[90mm]",
              )}
            >
              {t(copy(poster ? "preview.posterEmpty" : "preview.empty"))}
            </div>
          )}
        </CardContent>
      </Card>

      {validCode && poster ? (
        <PosterPrint content={posterContent} layout={posterLayout} />
      ) : validCode ? (
        <StickerPrint content={stickerContent} layout={layout} />
      ) : null}
    </div>
  );
}
