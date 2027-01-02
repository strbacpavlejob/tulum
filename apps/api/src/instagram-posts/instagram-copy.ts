import type { EventGroup, PostKind } from './instagram-post-rules';
import type { NewYearOccasion, NewYearTheme } from './instagram-new-year-rules';

/*
 * The words of Tulum's Instagram: the posts' slides and captions, the
 * stories and the New Year campaign, in English, Serbian (Latin, as the app
 * writes it) and Russian (as the app writes it, addressing the reader as
 * "вы"). The reels' own words are in social-videos/social-video-copy.ts.
 * Only types are imported, so the rules can import this file.
 */

/** A language Tulum's Instagram writes in. */
export type InstagramLanguage = 'en' | 'sr' | 'ru';

/** Most of Tulum's audience reads Serbian. */
export const DEFAULT_INSTAGRAM_LANGUAGE: InstagramLanguage = 'sr';

/**
 * Reads INSTAGRAM_LANGUAGE: EN, RS (or SR) or RU, as the app names them, in
 * any case. Serbian when unset or unknown.
 */
export function instagramLanguage(
  value: string | undefined = process.env.INSTAGRAM_LANGUAGE,
): InstagramLanguage {
  switch (value?.trim().toLowerCase()) {
    case 'en':
      return 'en';
    case 'ru':
      return 'ru';
    default:
      return DEFAULT_INSTAGRAM_LANGUAGE;
  }
}

/** The locale dates are written in. */
export const LOCALES: Record<InstagramLanguage, string> = {
  en: 'en-GB',
  sr: 'sr-Latn-RS',
  ru: 'ru-RU',
};

/** A value for each language, made with its locale: Intl's formats, say. */
export function byLanguage<T>(
  make: (locale: string) => T,
): Record<InstagramLanguage, T> {
  return { en: make(LOCALES.en), sr: make(LOCALES.sr), ru: make(LOCALES.ru) };
}

/** "petak" as "Petak": Serbian and Russian write days in lower case. */
export function capitalized(
  value: string,
  language: InstagramLanguage,
): string {
  return value.charAt(0).toLocaleUpperCase(LOCALES[language]) + value.slice(1);
}

export interface InstagramCopy {
  /** The groups' names, on chips and in headings. */
  groups: Record<EventGroup, string>;
  /** Shorter, for the week's cover, where five have to fit a row. */
  groupsShort: Record<EventGroup, string>;
  /** "8 picks", on a cover. */
  picks: (count: number) => string;
  /** The week's cover: "This week" over "in [Belgrade]". */
  weekTitle: string;
  weekIn: string;
  city: string;
  /** Over a group's cover. */
  weekKicker: string;
  /** The list slide's ask, "Save [the list]". */
  recap: [string, string];
  /** The closing slide: two lines, then "Find [your vibe.]". */
  closing: [string, string, string, string];
  /**
   * The weekly overview's closing slide, the same way: "Discover", "42 more
   * events", then "this week on [Tulum]".
   */
  overviewMore: (count: number) => [string, string, string, string];
  /** Under a venue on the overview, its events past the list: "+2 more". */
  moreAtVenue: (count: number) => string;
  /** A story's button, before the website: "Join on". */
  join: string;
  /** What a story calls its event's day, besides a weekday. */
  tonight: string;
  today: string;
  tomorrow: string;
  /** A range of days within a month: "26 – 29 Nov", "26–29. nov". */
  sameMonthRange: (firstDay: number, lastDay: string) => string;
  /** Between an event's title and its venue in a caption. */
  venueSeparator: string;
  /** The weekly posts' captions. The first line asks to send the post to
   * someone the reader can picture, or to save it; they take turns. */
  captionHooks: Record<PostKind, readonly string[]>;
  weekHeading: (range: string) => string;
  groupHeading: (group: EventGroup, emoji: string, range: string) => string;
  question: string;
  closingLine: string;
  newYear: NewYearCopy;
}

export interface NewYearCopy {
  /** Over the cover, without a theme. */
  eveKicker: string;
  dayKicker: string;
  /** "Ring in [2027]", "Hello [2027]". */
  ringIn: string;
  hello: string;
  daysToGo: (days: number) => string;
  tomorrow: string;
  tonight: string;
  /** What a story calls its event's night or day. */
  eve: string;
  day: string;
  closing: [string, string, string, string];
  themes: Record<NewYearTheme, string>;
  /** The captions. */
  eveHooks: readonly string[];
  dayHook: string;
  eveHeading: string;
  dayHeading: string;
  question: string;
  closingLine: string;
}

/* The right form of a word after a number, by the language's plural rules. */
function counted(
  language: InstagramLanguage,
  count: number,
  forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string },
): string {
  const rule = new Intl.PluralRules(LOCALES[language]).select(count);
  return `${count} ${forms[rule] ?? forms.other}`;
}

const EN: InstagramCopy = {
  groups: {
    bars: 'Bars',
    taverns: 'Taverns',
    clubs: 'Clubs & nightlife',
    food: 'Restaurants & cafés',
    culture: 'Concerts & culture',
  },
  groupsShort: {
    bars: 'Bars',
    taverns: 'Taverns',
    clubs: 'Clubs',
    food: 'Food',
    culture: 'Culture',
  },
  picks: (count) => counted('en', count, { one: 'pick', other: 'picks' }),
  weekTitle: 'This week',
  weekIn: 'in',
  city: 'Belgrade',
  weekKicker: 'THIS WEEK IN BELGRADE',
  recap: ['Save', 'the list'],
  closing: ['Discover events.', 'Meet people.', 'Find', 'your vibe.'],
  overviewMore: (count) => [
    'Discover',
    counted('en', count, { one: 'more event', other: 'more events' }),
    'this week on',
    'Tulum',
  ],
  moreAtVenue: (count) => `+${count} more`,
  join: 'Join on',
  tonight: 'Tonight',
  today: 'Today',
  tomorrow: 'Tomorrow',
  sameMonthRange: (firstDay, lastDay) => `${firstDay} – ${lastDay}`,
  venueSeparator: ' at ',
  captionHooks: {
    week: [
      'SEND THIS TO WHOEVER PLANS YOUR WEEKEND 🗓️',
      'SAVE THIS FOR THE WEEK 📌',
      "SEND THIS TO THE FRIEND WHO SAYS THERE'S NOTHING ON 👀",
    ],
    bars: [
      'SEND THIS TO YOUR "JUST ONE DRINK" FRIEND 🍸',
      'SAVE THE LIST 📌',
      'SEND THIS TO WHOEVER PICKS THE BAR 🍸',
    ],
    taverns: [
      'SEND THIS TO THE FRIEND WHO KNOWS EVERY KAFANA SONG 🎻',
      'SAVE THE LIST 📌',
      'SEND THIS TO YOUR KAFANA CREW 🍺',
    ],
    clubs: [
      'SEND THIS TO THE FRIEND WHO NEVER LEAVES BEFORE 5 🪩',
      'SAVE THE LIST 📌',
      'SEND THIS TO YOUR WEEKEND CREW 🪩',
    ],
    food: [
      'SEND THIS TO WHOEVER ALWAYS PICKS THE RESTAURANT 🍽️',
      'SAVE THE LIST 📌',
      'SEND THIS TO YOUR NEXT DATE ❤️',
    ],
    culture: [
      'SEND THIS TO THE FRIEND YOU GO TO GIGS WITH 🎟️',
      'SAVE THE LIST 📌',
      'SEND THIS TO WHOEVER WANTS MORE LIVE MUSIC 🎶',
    ],
  },
  weekHeading: (range) => `This week in Belgrade ✨ ${range}`,
  groupHeading: (group, emoji, range) =>
    `${EN.groups[group]} in Belgrade this week ${emoji} ${range}`,
  question: "Made it to the last slide? Tell us which one you're going to 👇",
  closingLine:
    'Join an event on Tulum, check in when you get there and meet the people who are there too 👉 tulum-app.com',
  newYear: {
    eveKicker: "New Year's Eve in Belgrade",
    dayKicker: "New Year's Day in Belgrade",
    ringIn: 'Ring in',
    hello: 'Hello',
    daysToGo: (days) => `${days} days to go`,
    tomorrow: 'Tomorrow',
    tonight: 'Tonight',
    eve: "New Year's Eve",
    day: "New Year's Day",
    closing: ['New year.', 'New people.', 'Find', 'your vibe.'],
    themes: {
      club: "New Year's Eve: Club Edition",
      'dinner-drinks': "New Year's Dinner & Drinks",
      matinee: "New Year's Matinée",
      'live-music': 'Live Music & Concerts',
      'new-years-day': "New Year's Day & Afterparties",
      'last-minute': "Last-Minute New Year's Eve Plans",
    },
    eveHooks: [
      "SAVE THIS FOR NEW YEAR'S EVE 📌",
      'SEND THIS TO WHOEVER STILL HAS NO NYE PLANS 🥂',
      'WHERE ARE YOU RINGING IN {year}? 🎆',
    ],
    dayHook: "THE PARTY ISN'T OVER 🥂",
    eveHeading: "New Year's Eve in Belgrade 🎆",
    dayHeading: "New Year's Day in Belgrade 🥂",
    question:
      "Made it to the last slide? Tell us where you're ringing it in 👇",
    closingLine:
      "Going out for New Year's? Join your party on Tulum, check in when you get there and meet the people celebrating with you 👉 tulum-app.com",
  },
};

const SR: InstagramCopy = {
  groups: {
    bars: 'Barovi',
    taverns: 'Kafane',
    clubs: 'Klubovi i noćni život',
    food: 'Restorani i kafići',
    culture: 'Koncerti i kultura',
  },
  groupsShort: {
    bars: 'Barovi',
    taverns: 'Kafane',
    clubs: 'Klubovi',
    food: 'Hrana',
    culture: 'Kultura',
  },
  picks: (count) => counted('sr', count, { one: 'događaj', other: 'događaja' }),
  weekTitle: 'Ove nedelje',
  weekIn: 'u',
  city: 'Beogradu',
  weekKicker: 'OVE NEDELJE U BEOGRADU',
  recap: ['Sačuvaj', 'listu'],
  closing: ['Otkrij događaje.', 'Upoznaj ljude.', 'Pronađi', 'svoj vajb.'],
  overviewMore: (count) => [
    'Otkrij još',
    counted('sr', count, { one: 'događaj', other: 'događaja' }),
    'ove nedelje na',
    'Tulumu',
  ],
  moreAtVenue: (count) => `+ još ${count}`,
  join: 'Pridruži se na',
  tonight: 'Večeras',
  today: 'Danas',
  tomorrow: 'Sutra',
  sameMonthRange: (firstDay, lastDay) => `${firstDay}–${lastDay}`,
  venueSeparator: ' 📍 ',
  captionHooks: {
    week: [
      'POŠALJI ONOM KO PLANIRA VIKEND 🗓️',
      'SAČUVAJ ZA OVU NEDELJU 📌',
      'POŠALJI ONOM KO KAŽE DA NEMA NIŠTA DA SE RADI 👀',
    ],
    bars: [
      'POŠALJI ONOM KO UVEK IDE „SAMO NA JEDNO PIĆE“ 🍸',
      'SAČUVAJ LISTU 📌',
      'POŠALJI ONOM KO BIRA BAR 🍸',
    ],
    taverns: [
      'POŠALJI ONOM KO ZNA SVE KAFANSKE PESME 🎻',
      'SAČUVAJ LISTU 📌',
      'POŠALJI EKIPI ZA KAFANU 🍺',
    ],
    clubs: [
      'POŠALJI ONOM KO NE IDE KUĆI PRE PET 🪩',
      'SAČUVAJ LISTU 📌',
      'POŠALJI EKIPI ZA VIKEND 🪩',
    ],
    food: [
      'POŠALJI ONOM KO UVEK BIRA RESTORAN 🍽️',
      'SAČUVAJ LISTU 📌',
      'POŠALJI OSOBI S KOJOM IDEŠ NA DEJT ❤️',
    ],
    culture: [
      'POŠALJI ONOM S KIM IDEŠ NA KONCERTE 🎟️',
      'SAČUVAJ LISTU 📌',
      'POŠALJI ONOM KO HOĆE VIŠE MUZIKE UŽIVO 🎶',
    ],
  },
  weekHeading: (range) => `Ove nedelje u Beogradu ✨ ${range}`,
  groupHeading: (group, emoji, range) =>
    `${SR.groups[group]} u Beogradu ove nedelje ${emoji} ${range}`,
  question: 'Kraj liste! Napiši u komentaru gde ideš 👇',
  closingLine:
    'Pridruži se događaju na Tulumu, potvrdi dolazak kad stigneš i upoznaj ljude koji su tu 👉 tulum-app.com',
  newYear: {
    eveKicker: 'Doček Nove godine u Beogradu',
    dayKicker: 'Prvi januar u Beogradu',
    ringIn: 'Dočekaj',
    hello: 'Zdravo',
    daysToGo: (days) =>
      `Još ${counted('sr', days, { one: 'dan', other: 'dana' })}`,
    tomorrow: 'Sutra',
    tonight: 'Večeras',
    eve: 'Doček Nove godine',
    day: 'Prvi januar',
    closing: ['Nova godina.', 'Novi ljudi.', 'Pronađi', 'svoj vajb.'],
    themes: {
      club: 'Doček u klubu',
      'dinner-drinks': 'Novogodišnja večera i piće',
      matinee: 'Novogodišnji matine',
      'live-music': 'Muzika uživo i koncerti',
      'new-years-day': 'Prvi januar i afterparty',
      'last-minute': 'Doček u poslednji čas',
    },
    eveHooks: [
      'SAČUVAJ ZA DOČEK 📌',
      'POŠALJI ONOM KO JOŠ NEMA PLAN ZA DOČEK 🥂',
      'GDE DOČEKUJEŠ {year}? 🎆',
    ],
    dayHook: 'ŽURKA SE NASTAVLJA 🥂',
    eveHeading: 'Doček Nove godine u Beogradu 🎆',
    dayHeading: 'Prvi januar u Beogradu 🥂',
    question: 'Kraj liste! Napiši u komentaru gde dočekuješ 👇',
    closingLine:
      'Izlaziš za doček? Pridruži se svojoj žurci na Tulumu, potvrdi dolazak kad stigneš i upoznaj ljude koji slave s tobom 👉 tulum-app.com',
  },
};

const RU: InstagramCopy = {
  groups: {
    bars: 'Бары',
    taverns: 'Таверны',
    clubs: 'Клубы и ночная жизнь',
    food: 'Рестораны и кафе',
    culture: 'Концерты и культура',
  },
  groupsShort: {
    bars: 'Бары',
    taverns: 'Таверны',
    clubs: 'Клубы',
    food: 'Еда',
    culture: 'Культура',
  },
  picks: (count) =>
    counted('ru', count, { one: 'событие', few: 'события', other: 'событий' }),
  weekTitle: 'На этой неделе',
  weekIn: 'в',
  city: 'Белграде',
  weekKicker: 'НА ЭТОЙ НЕДЕЛЕ В БЕЛГРАДЕ',
  recap: ['Сохраните', 'список'],
  closing: ['Находите события.', 'Знакомьтесь.', 'Найдите', 'свой вайб.'],
  overviewMore: (count) => [
    'Ещё',
    counted('ru', count, {
      one: 'событие',
      few: 'события',
      many: 'событий',
      other: 'события',
    }),
    'на этой неделе в',
    'Tulum',
  ],
  moreAtVenue: (count) => `ещё ${count}`,
  join: 'Присоединяйтесь на',
  tonight: 'Сегодня вечером',
  today: 'Сегодня',
  tomorrow: 'Завтра',
  sameMonthRange: (firstDay, lastDay) => `${firstDay}–${lastDay}`,
  venueSeparator: ' 📍 ',
  captionHooks: {
    week: [
      'ОТПРАВЬТЕ ТОМУ, КТО ПЛАНИРУЕТ ВАШИ ВЫХОДНЫЕ 🗓️',
      'СОХРАНИТЕ НА ЭТУ НЕДЕЛЮ 📌',
      'ОТПРАВЬТЕ ТОМУ, КТО ГОВОРИТ, ЧТО ПОЙТИ НЕКУДА 👀',
    ],
    bars: [
      'ОТПРАВЬТЕ ТОМУ, КТО ВСЕГДА «ТОЛЬКО НА ОДИН БОКАЛ» 🍸',
      'СОХРАНИТЕ СПИСОК 📌',
      'ОТПРАВЬТЕ ТОМУ, КТО ВЫБИРАЕТ БАР 🍸',
    ],
    taverns: [
      'ОТПРАВЬТЕ ТОМУ, КТО ЗНАЕТ ВСЕ ПЕСНИ В КАФАНЕ 🎻',
      'СОХРАНИТЕ СПИСОК 📌',
      'ОТПРАВЬТЕ СВОЕЙ КОМПАНИИ ДЛЯ КАФАНЫ 🍺',
    ],
    clubs: [
      'ОТПРАВЬТЕ ТОМУ, КТО НЕ УХОДИТ ДОМОЙ РАНЬШЕ ПЯТИ 🪩',
      'СОХРАНИТЕ СПИСОК 📌',
      'ОТПРАВЬТЕ СВОЕЙ КОМПАНИИ НА ВЫХОДНЫЕ 🪩',
    ],
    food: [
      'ОТПРАВЬТЕ ТОМУ, КТО ВСЕГДА ВЫБИРАЕТ РЕСТОРАН 🍽️',
      'СОХРАНИТЕ СПИСОК 📌',
      'ОТПРАВЬТЕ ТОМУ, С КЕМ ИДЁТЕ НА СВИДАНИЕ ❤️',
    ],
    culture: [
      'ОТПРАВЬТЕ ТОМУ, С КЕМ ХОДИТЕ НА КОНЦЕРТЫ 🎟️',
      'СОХРАНИТЕ СПИСОК 📌',
      'ОТПРАВЬТЕ ТОМУ, КТО ХОЧЕТ БОЛЬШЕ ЖИВОЙ МУЗЫКИ 🎶',
    ],
  },
  weekHeading: (range) => `На этой неделе в Белграде ✨ ${range}`,
  groupHeading: (group, emoji, range) =>
    `${RU.groups[group]} в Белграде на этой неделе ${emoji} ${range}`,
  question: 'Долистали до конца? Напишите в комментариях, куда пойдёте 👇',
  closingLine:
    'Присоединяйтесь к событию в Tulum, отметьтесь на месте и знакомьтесь с теми, кто тоже пришёл 👉 tulum-app.com',
  newYear: {
    eveKicker: 'Новый год в Белграде',
    dayKicker: '1 января в Белграде',
    ringIn: 'Встречайте',
    hello: 'Привет,',
    daysToGo: (days) =>
      `Ещё ${counted('ru', days, { one: 'день', few: 'дня', other: 'дней' })}`,
    tomorrow: 'Завтра',
    tonight: 'Сегодня',
    eve: 'Новогодняя ночь',
    day: '1 января',
    closing: ['Новый год.', 'Новые люди.', 'Найдите', 'свой вайб.'],
    themes: {
      club: 'Новый год в клубе',
      'dinner-drinks': 'Новогодний ужин и напитки',
      matinee: 'Новогодние дневные вечеринки',
      'live-music': 'Живая музыка и концерты',
      'new-years-day': '1 января и афтепати',
      'last-minute': 'Новый год: в последний момент',
    },
    eveHooks: [
      'СОХРАНИТЕ НА НОВЫЙ ГОД 📌',
      'ОТПРАВЬТЕ ТОМУ, У КОГО ЕЩЁ НЕТ ПЛАНОВ НА НОВЫЙ ГОД 🥂',
      'ГДЕ ВСТРЕЧАЕТЕ {year}? 🎆',
    ],
    dayHook: 'ПРАЗДНИК ПРОДОЛЖАЕТСЯ 🥂',
    eveHeading: 'Новый год в Белграде 🎆',
    dayHeading: '1 января в Белграде 🥂',
    question:
      'Долистали до конца? Напишите в комментариях, где встречаете Новый год 👇',
    closingLine:
      'Идёте встречать Новый год? Присоединяйтесь к своей вечеринке в Tulum, отметьтесь на месте и знакомьтесь с теми, кто празднует рядом 👉 tulum-app.com',
  },
};

export const COPY: Record<InstagramLanguage, InstagramCopy> = {
  en: EN,
  sr: SR,
  ru: RU,
};

/* Serbian New Year's words, 13 and 14 January: New Year's, but for what
 * names the night. */
const SERBIAN_NEW_YEAR: Record<InstagramLanguage, NewYearCopy> = {
  en: {
    ...EN.newYear,
    eveKicker: 'Serbian New Year in Belgrade',
    dayKicker: '14 January in Belgrade',
    eve: 'Serbian New Year',
    day: '14 January',
    themes: {
      club: 'Serbian New Year: Clubs',
      'dinner-drinks': 'Serbian New Year Dinner',
      matinee: 'Serbian New Year Matinée',
      'live-music': 'Live Music & Concerts',
      'new-years-day': '14 January & Afterparties',
      'last-minute': 'Last-Minute Serbian New Year',
    },
    eveHooks: [
      'SAVE THIS FOR SERBIAN NEW YEAR 📌',
      'SEND THIS TO WHOEVER WANTS TO CELEBRATE TWICE 🥂',
      'READY TO RING IN {year} ONE MORE TIME? 🎆',
    ],
    eveHeading: 'Serbian New Year in Belgrade 🎆',
    dayHeading: '14 January in Belgrade 🥂',
    question:
      "Made it to the last slide? Tell us where you're celebrating Serbian New Year 👇",
    closingLine:
      'Going out for Serbian New Year? Join your party on Tulum, check in when you get there and meet the people celebrating with you 👉 tulum-app.com',
  },
  sr: {
    ...SR.newYear,
    eveKicker: 'Srpska Nova godina u Beogradu',
    dayKicker: '14. januar u Beogradu',
    eve: 'Srpska Nova godina',
    day: '14. januar',
    themes: {
      club: 'Srpska Nova u klubu',
      'dinner-drinks': 'Srpska Nova uz večeru i piće',
      matinee: 'Matine za Srpsku Novu',
      'live-music': 'Muzika uživo i koncerti',
      'new-years-day': '14. januar i afterparty',
      'last-minute': 'Srpska Nova u poslednji čas',
    },
    eveHooks: [
      'SAČUVAJ ZA SRPSKU NOVU GODINU 📌',
      'POŠALJI ONOM KO HOĆE DA SLAVI JOŠ JEDNOM 🥂',
      'GDE DOČEKUJEŠ SRPSKU NOVU GODINU? 🎆',
    ],
    eveHeading: 'Srpska Nova godina u Beogradu 🎆',
    dayHeading: '14. januar u Beogradu 🥂',
    question:
      'Kraj liste! Napiši u komentaru gde dočekuješ Srpsku Novu godinu 👇',
    closingLine:
      'Izlaziš za Srpsku Novu godinu? Pridruži se svojoj žurci na Tulumu, potvrdi dolazak kad stigneš i upoznaj ljude koji slave s tobom 👉 tulum-app.com',
  },
  ru: {
    ...RU.newYear,
    eveKicker: 'Старый Новый год в Белграде',
    dayKicker: '14 января в Белграде',
    eve: 'Старый Новый год',
    day: '14 января',
    themes: {
      club: 'Старый Новый год в клубе',
      'dinner-drinks': 'Старый Новый год: ужин',
      matinee: 'Старый Новый год днём',
      'live-music': 'Живая музыка и концерты',
      'new-years-day': '14 января и афтепати',
      'last-minute': 'Старый Новый год: в последний момент',
    },
    eveHooks: [
      'СОХРАНИТЕ НА СТАРЫЙ НОВЫЙ ГОД 📌',
      'ОТПРАВЬТЕ ТОМУ, КТО ХОЧЕТ ОТМЕТИТЬ ЕЩЁ РАЗ 🥂',
      'ГДЕ ВСТРЕЧАЕТЕ СТАРЫЙ НОВЫЙ ГОД? 🎆',
    ],
    eveHeading: 'Старый Новый год в Белграде 🎆',
    dayHeading: '14 января в Белграде 🥂',
    question:
      'Долистали до конца? Напишите в комментариях, где встречаете Старый Новый год 👇',
    closingLine:
      'Идёте встречать Старый Новый год? Присоединяйтесь к своей вечеринке в Tulum, отметьтесь на месте и знакомьтесь с теми, кто празднует рядом 👉 tulum-app.com',
  },
};

/** The campaign's words for the night it celebrates. */
export function newYearCopy(
  language: InstagramLanguage,
  occasion: NewYearOccasion = 'new-year',
): NewYearCopy {
  return occasion === 'serbian-new-year'
    ? SERBIAN_NEW_YEAR[language]
    : COPY[language].newYear;
}
