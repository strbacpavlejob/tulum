import type { VenueType } from "@/lib/types/database";

/**
 * Where every sticker's QR code goes: the web app in production, whichever
 * server the dashboard runs on, since a printed sticker can't be changed.
 */
const WEB_APP_URL = "https://mobile.tulum-app.com";

/**
 * A sticker's code. The app sends s-<code> as the guest's first source,
 * which the API keeps up to 32 characters.
 */
export const STICKER_CODE = /^[a-z0-9][a-z0-9-]{0,29}$/;

/** In the order stickers print side by side. */
export const STICKER_LANGUAGES = ["sr", "ru", "en"] as const;
export type StickerLanguage = (typeof STICKER_LANGUAGES)[number];

export interface StickerHook {
  /** The line that makes someone scan. */
  headline: string;
  /** What scanning gets them. */
  subline: string;
}

/**
 * The capybara's lines, four per language: one for anywhere, one for cards
 * handed out before a night out, one for a venue's bathroom mirror and one
 * for its entrance door.
 */
export const STICKER_HOOKS: Record<StickerLanguage, StickerHook[]> = {
  sr: [
    { headline: "Znam ko ide večeras.", subline: "Skeniraj i saznaj." },
    {
      headline: "Ne izlazi naslepo.",
      subline: "Skeniraj i vidi ko ide večeras.",
    },
    { headline: "Izgledaš spremno.", subline: "Vidi ko još dolazi večeras." },
    {
      headline: "Šta ako je baš večeras?",
      subline: "Skeniraj i upoznaj ljude oko sebe.",
    },
  ],
  en: [
    { headline: "I know who's going tonight.", subline: "Scan to find out." },
    {
      headline: "Don't go out blind.",
      subline: "Scan to see who's going tonight.",
    },
    { headline: "You look ready.", subline: "See who else is going tonight." },
    {
      headline: "What if tonight's the night?",
      subline: "Scan and meet the people around you.",
    },
  ],
  ru: [
    { headline: "Я знаю, кто сегодня идёт.", subline: "Сканируй и узнай." },
    {
      headline: "Не иди на тусовку вслепую.",
      subline: "Сканируй и посмотри, кто сегодня идёт.",
    },
    {
      headline: "Выглядишь отлично.",
      subline: "Посмотри, кто ещё сегодня идёт.",
    },
    {
      headline: "А что, если именно сегодня?",
      subline: "Сканируй и знакомься с теми, кто рядом.",
    },
  ],
};

/** Where each hook fits, in STICKER_HOOKS order (the page's hookUses copy). */
export const STICKER_HOOK_USES = [
  "anywhere",
  "handout",
  "mirror",
  "door",
] as const;

/**
 * How many of each sticker print per language: the mirror's goes in both
 * the men's and the women's bathroom.
 */
export const STICKER_HOOK_COPIES: Record<
  (typeof STICKER_HOOK_USES)[number],
  number
> = { anywhere: 1, handout: 1, mirror: 2, door: 1 };

/**
 * The poster's lines, three per language: one for a faculty's notice board,
 * the door sticker's, and a cheeky one for exam season. A no-break space
 * (\u00a0) keeps words that belong together on one line.
 */
export const POSTER_HOOKS: Record<StickerLanguage, StickerHook[]> = {
  sr: [
    {
      headline: "Možda vas deli samo jedan izlazak",
      subline: "Otkrij najbolje žurke, izađi i upoznaj nekog novog.",
    },
    {
      headline: "Šta ako je baš večeras?",
      subline: "Skeniraj i upoznaj ljude oko sebe.",
    },
    {
      headline: "Ispiti mogu da čekaju. Žurka ne može.",
      subline: "Vidi šta ima večeras i ko sve ide.",
    },
  ],
  en: [
    {
      headline: "Maybe you're just one night\u00a0out away",
      subline: "Find the best parties, go\u00a0out and meet someone new.",
    },
    {
      headline: "What if tonight's the night?",
      subline: "Scan and meet the people around you.",
    },
    {
      headline: "Exams can wait. Tonight can't.",
      subline: "See what's on tonight and who's going.",
    },
  ],
  ru: [
    {
      headline: "Возможно, вас разделяет всего один вечер",
      subline: "Найди лучшие тусовки, выходи и знакомься с новыми людьми.",
    },
    {
      headline: "А что, если именно сегодня?",
      subline: "Сканируй и знакомься с теми, кто рядом.",
    },
    {
      headline: "Сессия подождёт. Тусовка\u00a0— нет.",
      subline: "Смотри, что сегодня в городе и кто идёт.",
    },
  ],
};

/** Where each poster line fits, in POSTER_HOOKS order. */
export const POSTER_HOOK_USES = ["campus", "tonight", "exams"] as const;

export interface PosterStep {
  title: string;
  body: string;
}

/** What a poster says besides its lines, in the poster's language. */
export interface PosterCopy {
  /** Find, swipe, match: the app's welcome screens, said to one person. */
  steps: [PosterStep, PosterStep, PosterStep];
  /** Beside the QR code. */
  scan: string;
  /** The badge over the call to scan. */
  free: string;
  /** Under the web app's address. */
  noInstall: string;
}

export const POSTER_COPY: Record<StickerLanguage, PosterCopy> = {
  sr: {
    steps: [
      {
        title: "Pronađi žurku",
        body: "Klubovi, barovi i svirke u blizini, sve na jednoj mapi.",
      },
      {
        title: "Svajpuj one koji su tu",
        body: "Na događaju si? Svajpuj ljude koji su takođe tu.",
      },
      {
        title: "Meč",
        body: "Imaš meč? Razmenite par poruka i nastavite priču uživo.",
      },
    ],
    scan: "Skeniraj i pridruži se",
    free: "Besplatno",
    noInstall: "Radi u browseru, bez instaliranja.",
  },
  en: {
    steps: [
      {
        title: "Find the party",
        body: "Clubs, bars, gigs and parties near you, all on one map.",
      },
      {
        title: "Swipe on who's there",
        body: "At the event? Swipe on the people who are there too.",
      },
      {
        title: "Match",
        body: "Matched? Swap a few messages and pick it up in person.",
      },
    ],
    scan: "Scan to join",
    free: "Free",
    noInstall: "Works in your browser, nothing to install.",
  },
  ru: {
    steps: [
      {
        title: "Найди тусовку",
        body: "Клубы, бары и концерты рядом — всё на одной карте.",
      },
      {
        title: "Свайпай тех, кто здесь",
        body: "Ты на событии? Свайпай тех, кто тоже здесь.",
      },
      {
        title: "Матч",
        body: "Есть матч? Обменяйтесь парой сообщений и продолжите вживую.",
      },
    ],
    scan: "Сканируй и присоединяйся",
    free: "Бесплатно",
    noInstall: "Работает в браузере, ничего не нужно устанавливать.",
  },
};

/**
 * The banner's lines, three per language, for the night itself, in front of
 * the venue: the door sticker's, one about who's inside, and one about
 * matching there.
 */
export const BANNER_HOOKS: Record<StickerLanguage, StickerHook[]> = {
  sr: [
    {
      headline: "Šta ako je baš večeras?",
      subline: "Skeniraj i upoznaj ljude oko sebe.",
    },
    {
      headline: "Vidi ko je već unutra.",
      subline: "Vidi ko je tu i svajpuj pre nego što ode.",
    },
    {
      headline: "Tvoj meč je možda unutra.",
      subline: "Saznaj za par sekundi, dok je još tu.",
    },
  ],
  en: [
    {
      headline: "What if tonight's the night?",
      subline: "Scan and meet the people around you.",
    },
    {
      headline: "See who's already inside.",
      subline: "See who's here and swipe before they leave.",
    },
    {
      headline: "Your match might be inside.",
      subline: "Find out in seconds, while they're still here.",
    },
  ],
  ru: [
    {
      headline: "А что, если именно сегодня?",
      subline: "Сканируй и знакомься с теми, кто рядом.",
    },
    {
      headline: "Посмотри, кто уже внутри.",
      subline: "Смотри, кто здесь, и свайпай, пока не ушли.",
    },
    {
      headline: "Твой матч, возможно, внутри.",
      subline: "Узнай за пару секунд, пока все ещё здесь.",
    },
  ],
};

/** Where each banner line fits, in BANNER_HOOKS order. */
export const BANNER_HOOK_USES = ["tonight", "inside", "match"] as const;

/**
 * What a banner says besides its lines, in the banner's language. It never
 * says to scan to get in or join: the door checks tickets with QR codes of
 * its own.
 */
export interface BannerCopy {
  /** See who's here, swipe, match: what the QR code leads to. */
  steps: [string, string, string];
  /** Under the QR code. */
  scan: string;
  /** Under the steps. */
  noInstall: string;
}

export const BANNER_COPY: Record<StickerLanguage, BannerCopy> = {
  sr: {
    steps: ["Vidi ko je tu", "Svajpuj", "Nađi meč"],
    scan: "Saznaj ko je još tu",
    noInstall: "Besplatno, radi u browseru, bez instaliranja.",
  },
  en: {
    steps: ["See who's here", "Swipe", "Match"],
    scan: "See who else is here",
    noInstall: "Free, works in your browser, nothing to install.",
  },
  ru: {
    steps: ["Смотри, кто здесь", "Свайпай", "Найди матч"],
    scan: "Узнай, кто ещё здесь",
    noInstall: "Бесплатно, в браузере, ничего не нужно устанавливать.",
  },
};

/** The capybaras from the Instagram posts, one per venue type. */
export const STICKER_MASCOTS: Record<VenueType, string> = {
  bar: "/images/stickers/mascot-bar.webp",
  tavern: "/images/stickers/mascot-tavern.webp",
  club: "/images/stickers/mascot-club.webp",
  restaurant: "/images/stickers/mascot-restaurant.webp",
  cafe: "/images/stickers/mascot-cafe.webp",
  event_venue: "/images/stickers/mascot-event-venue.webp",
};

/**
 * The link in a sticker's QR code, tagged src=s-<code>. A venue's sticker
 * opens /v/<venue id>: the web app joins the guest to the venue's event that
 * is on, or else shows the venue's events on the map (apps/mobile
 * app/v/[id]). A spot's sticker opens the web app's start, to sign up.
 */
export function stickerUrl(
  code: string,
  venueId?: string | null,
  source = `s-${code}`,
): URL {
  const url = new URL(venueId ? `/v/${venueId}` : "/", WEB_APP_URL);
  url.searchParams.set("src", source);
  return url;
}

/* Cyrillic letters in the Serbian Latin alphabet (and a few Russian ones),
 * for venue names written in Cyrillic. */
const CYRILLIC: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  ђ: "dj",
  е: "e",
  ё: "e",
  ж: "z",
  з: "z",
  и: "i",
  й: "j",
  ј: "j",
  к: "k",
  л: "l",
  љ: "lj",
  м: "m",
  н: "n",
  њ: "nj",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  ћ: "c",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "c",
  џ: "dz",
  ш: "s",
  щ: "sc",
  ы: "y",
  э: "e",
  ю: "ju",
  я: "ja",
};

/**
 * A venue's name as a sticker prints it: Instagram-style bold or italic
 * letters (𝗞𝗜𝗦𝗦𝗔𝟭𝟬) as plain ones, which the sticker's font has.
 */
export function displayName(name: string): string {
  return name.normalize("NFKC").trim();
}

/**
 * A venue's code from its name: v-kafana-sesir-moj for Kafana Šešir moj.
 * The city and a second name after " / " are left out, to keep it short:
 * v-komitet for Komitet Beograd, v-bar44 for Bar44 / 20_44.nightclub.
 */
export function venueCode(name: string): string {
  const slug = displayName(name)
    .split(" / ")[0]
    .toLowerCase()
    .replace(/[Ѐ-ӿ]/g, (letter) => CYRILLIC[letter] ?? "")
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-(belgrade|beograd)$/, "")
    .slice(0, 28)
    .replace(/-+$/, "");
  return slug ? `v-${slug}` : "v-venue";
}
