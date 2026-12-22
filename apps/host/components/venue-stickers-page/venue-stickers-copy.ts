import {
  STICKER_LANGUAGES,
  type StickerLanguage,
} from "@/components/stickers-page/sticker-copy";

/** The website in production: messages to venues link there whichever
 * server the dashboard runs on. */
const SITE_URL = "https://tulum-app.com";

/** The stickers a venue gets, in STICKER_HOOK_USES' words. */
export const VENUE_STICKER_PLACES = ["door", "mirror"] as const;
export type VenueStickerPlace = (typeof VENUE_STICKER_PLACES)[number];

/**
 * The tag in the page's QR codes instead of the sticker's s-<code>: a venue
 * trying the code from its preview isn't counted as a sticker's sign-up.
 */
export const PREVIEW_SOURCE = "sticker-preview";

/**
 * The public page that shows a venue its door and mirror stickers before
 * they are printed, in the language the message to it is written in
 * (Serbian without ?lang, to keep the link short).
 */
export function venueStickersUrl(
  venueId: string,
  language: StickerLanguage,
): string {
  const url = new URL(`/venue-stickers/${venueId}`, SITE_URL);
  if (language !== "sr") url.searchParams.set("lang", language);
  return url.href;
}

/** The page's language from ?lang; Serbian by default. */
export function pageLanguage(lang: unknown): StickerLanguage {
  return STICKER_LANGUAGES.find((item) => item === lang) ?? "sr";
}

interface VenueStickersCopy {
  /** The browser tab's title after "tulum × <venue>". */
  title: string;
  eyebrow: string;
  lead: string;
  placeLabel: string;
  places: Record<VenueStickerPlace, { label: string; note: string }>;
  /** The page's language switch, for screen readers. */
  pageLanguageLabel: string;
  stickerLanguage: string;
  /** Each language in its own words, as language pickers name them. */
  languages: Record<StickerLanguage, string>;
  closeUp: string;
  inPlace: Record<VenueStickerPlace, string>;
  size: string;
  /** Under the QR code where a phone can scan the screen. */
  scanHint: string;
  openLink: string;
  scanTitle: string;
  scanSteps: [string, string, string];
  free: string;
  contact: string;
}

const LANGUAGE_NAMES: Record<StickerLanguage, string> = {
  sr: "Srpski",
  ru: "Русский",
  en: "English",
};

export const VENUE_STICKERS_COPY: Record<StickerLanguage, VenueStickersCopy> = {
  sr: {
    title: "nalepnice",
    eyebrow: "Besplatne nalepnice za vaš lokal",
    lead: "Ovako bi izgledale vaše nalepnice sa QR kodom. Pravimo ih, štampamo i donosimo besplatno.",
    placeLabel: "Gde ide nalepnica",
    places: {
      door: {
        label: "Ulazna vrata",
        note: "Jedna nalepnica na ulaznim vratima, da je gosti vide čim stignu.",
      },
      mirror: {
        label: "Ogledalo u toaletu",
        note: "Dve nalepnice, za muški i ženski toalet.",
      },
    },
    pageLanguageLabel: "Jezik stranice",
    stickerLanguage: "Jezik nalepnice",
    languages: LANGUAGE_NAMES,
    closeUp: "Izbliza",
    inPlace: { door: "Na vratima", mirror: "Na ogledalu" },
    size: "90 × 110 mm",
    scanHint: "Skenirajte kod telefonom i probajte sami.",
    openLink: "Otvori link iz koda",
    scanTitle: "Šta gost dobija kad skenira kod",
    scanSteps: [
      "Tulum se odmah otvara u browseru, bez instaliranja.",
      "Vidi sve vaše događaje na jednom mestu.",
      "Dok događaj traje, prijavljuje se na njega i mečuje se sa ljudima koji su u lokalu.",
    ],
    free: "Tulum je potpuno besplatan, i za lokale i za goste.",
    contact: "Pišite nam na Instagramu",
  },
  en: {
    title: "stickers",
    eyebrow: "Free stickers for your venue",
    lead: "This is how your QR stickers would look. We make them, print them and bring them to you for free.",
    placeLabel: "Where it goes",
    places: {
      door: {
        label: "Entrance door",
        note: "One sticker on the entrance door, so guests see it as they arrive.",
      },
      mirror: {
        label: "Bathroom mirror",
        note: "Two stickers, for the men's and the women's bathroom.",
      },
    },
    pageLanguageLabel: "Page language",
    stickerLanguage: "Sticker language",
    languages: LANGUAGE_NAMES,
    closeUp: "Close-up",
    inPlace: { door: "On the door", mirror: "On the mirror" },
    size: "90 × 110 mm",
    scanHint: "Scan the code with your phone to try it yourself.",
    openLink: "Open the code's link",
    scanTitle: "What guests get when they scan the code",
    scanSteps: [
      "Tulum opens right away in the browser, nothing to install.",
      "They see all your events in one place.",
      "While an event is on, they join it and match with the people at your place.",
    ],
    free: "Tulum is completely free, for venues and guests alike.",
    contact: "Message us on Instagram",
  },
  ru: {
    title: "стикеры",
    eyebrow: "Бесплатные стикеры для вашего заведения",
    lead: "Так будут выглядеть ваши стикеры с QR-кодом. Мы делаем, печатаем и привозим их бесплатно.",
    placeLabel: "Куда клеим",
    places: {
      door: {
        label: "Входная дверь",
        note: "Один стикер на входной двери, чтобы гости видели его сразу.",
      },
      mirror: {
        label: "Зеркало в туалете",
        note: "Два стикера: для мужского и для женского туалета.",
      },
    },
    pageLanguageLabel: "Язык страницы",
    stickerLanguage: "Язык стикера",
    languages: LANGUAGE_NAMES,
    closeUp: "Крупно",
    inPlace: { door: "На двери", mirror: "На зеркале" },
    size: "90 × 110 мм",
    scanHint: "Отсканируйте код телефоном и попробуйте сами.",
    openLink: "Открыть ссылку из кода",
    scanTitle: "Что получает гость, когда сканирует код",
    scanSteps: [
      "Tulum сразу открывается в браузере, ничего не нужно устанавливать.",
      "Все ваши события в одном месте.",
      "Пока идёт событие, гость присоединяется к нему и может мэтчиться с теми, кто сейчас у вас.",
    ],
    free: "Tulum полностью бесплатный — и для заведений, и для гостей.",
    contact: "Напишите нам в Instagram",
  },
};
