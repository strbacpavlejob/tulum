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
  /**
   * The one ask a caption makes: to send the post to someone the reader
   * can picture, or to save it; they take turns by day. A carousel's
   * caption ends with it, a reel's opens with it (the reel has hooked the
   * viewer already). In sentence case: capitals read as shouting.
   */
  captionHooks: Record<PostKind, readonly string[]>;
  /**
   * A weekly post's first line, the one the feed shows: what it lists, how
   * many and when, in the words people search Instagram with ("things to
   * do in Belgrade"). The date range is written with a hyphen.
   */
  weekHook: (count: number, range: string) => string;
  groupHook: (group: EventGroup, count: number, range: string) => string;
  /** The covers' and lists' headings. */
  weekHeading: (range: string) => string;
  groupHeading: (group: EventGroup, emoji: string, range: string) => string;
  /** How Tulum works, in a caption: what it does, not another ask, and no
   * link (a caption's links can't be tapped; the profile has it). */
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
  /** The captions: the one ask or hook they open with, and the heading. */
  eveHooks: readonly string[];
  dayHook: string;
  eveHeading: string;
  dayHeading: string;
  /** How Tulum works on the night: no ask, no link. */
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
      'Send this to whoever plans your weekend 🗓️',
      'Save this for the week 📌',
      "Send this to the friend who says there's nothing on 👀",
    ],
    bars: [
      'Send this to your "just one drink" friend 🍸',
      'Save the list 📌',
      'Send this to whoever picks the bar 🍸',
    ],
    taverns: [
      'Send this to the friend who knows every kafana song 🎻',
      'Save the list 📌',
      'Send this to your kafana crew 🍺',
    ],
    clubs: [
      'Send this to the friend who never leaves before 5 🪩',
      'Save the list 📌',
      'Send this to your weekend crew 🪩',
    ],
    food: [
      'Send this to whoever always picks the restaurant 🍽️',
      'Save the list 📌',
      'Send this to your next date ❤️',
    ],
    culture: [
      'Send this to the friend you go to gigs with 🎟️',
      'Save the list 📌',
      'Send this to whoever wants more live music 🎶',
    ],
  },
  weekHook: (count, range) =>
    `${counted('en', count, { one: 'thing', other: 'things' })} to do in Belgrade this week (${range})`,
  groupHook: (group, count, range) =>
    `${EN.groups[group]} in Belgrade this week: ${EN.picks(count)} (${range})`,
  weekHeading: (range) => `This week in Belgrade ✨ ${range}`,
  groupHeading: (group, emoji, range) =>
    `${EN.groups[group]} in Belgrade this week ${emoji} ${range}`,
  closingLine:
    "On Tulum you can see who's going, check in when you get there and meet the people at the same party.",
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
      "Save this for New Year's Eve 📌",
      'Send this to whoever still has no NYE plans 🥂',
      'Where are you ringing in {year}? 🎆',
    ],
    dayHook: "The party isn't over 🥂",
    eveHeading: "New Year's Eve in Belgrade 🎆",
    dayHeading: "New Year's Day in Belgrade 🥂",
    closingLine:
      "On Tulum you can see who's at your New Year's party, check in when you get there and meet the people celebrating with you.",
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
      'Pošalji onom ko planira vikend 🗓️',
      'Sačuvaj za ovu nedelju 📌',
      'Pošalji onom ko kaže da nema ništa da se radi 👀',
    ],
    bars: [
      'Pošalji onom ko uvek ide "samo na jedno piće" 🍸',
      'Sačuvaj listu 📌',
      'Pošalji onom ko bira bar 🍸',
    ],
    taverns: [
      'Pošalji onom ko zna sve kafanske pesme 🎻',
      'Sačuvaj listu 📌',
      'Pošalji ekipi za kafanu 🍺',
    ],
    clubs: [
      'Pošalji onom ko ne ide kući pre pet 🪩',
      'Sačuvaj listu 📌',
      'Pošalji ekipi za vikend 🪩',
    ],
    food: [
      'Pošalji onom ko uvek bira restoran 🍽️',
      'Sačuvaj listu 📌',
      'Pošalji osobi s kojom ideš na dejt ❤️',
    ],
    culture: [
      'Pošalji onom s kim ideš na koncerte 🎟️',
      'Sačuvaj listu 📌',
      'Pošalji onom ko hoće više muzike uživo 🎶',
    ],
  },
  weekHook: (count, range) =>
    `Gde izaći u Beogradu ove nedelje: ${SR.picks(count)} (${range})`,
  groupHook: (group, count, range) =>
    `${SR.groups[group]} u Beogradu ove nedelje: ${SR.picks(count)} (${range})`,
  weekHeading: (range) => `Ove nedelje u Beogradu ✨ ${range}`,
  groupHeading: (group, emoji, range) =>
    `${SR.groups[group]} u Beogradu ove nedelje ${emoji} ${range}`,
  closingLine:
    'Na Tulumu vidiš ko ide, potvrdiš dolazak kad stigneš i upoznaš ljude sa iste žurke.',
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
      'Sačuvaj za doček 📌',
      'Pošalji onom ko još nema plan za doček 🥂',
      'Gde dočekuješ {year}? 🎆',
    ],
    dayHook: 'Žurka se nastavlja 🥂',
    eveHeading: 'Doček Nove godine u Beogradu 🎆',
    dayHeading: 'Prvi januar u Beogradu 🥂',
    closingLine:
      'Na Tulumu vidiš ko je na tvojoj žurci za doček, potvrdiš dolazak kad stigneš i upoznaš ljude koji slave s tobom.',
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
      'Отправьте тому, кто планирует ваши выходные 🗓️',
      'Сохраните на эту неделю 📌',
      'Отправьте тому, кто говорит, что пойти некуда 👀',
    ],
    bars: [
      'Отправьте тому, кто всегда "только на один бокал" 🍸',
      'Сохраните список 📌',
      'Отправьте тому, кто выбирает бар 🍸',
    ],
    taverns: [
      'Отправьте тому, кто знает все песни в кафане 🎻',
      'Сохраните список 📌',
      'Отправьте своей компании для кафаны 🍺',
    ],
    clubs: [
      'Отправьте тому, кто не уходит домой раньше пяти 🪩',
      'Сохраните список 📌',
      'Отправьте своей компании на выходные 🪩',
    ],
    food: [
      'Отправьте тому, кто всегда выбирает ресторан 🍽️',
      'Сохраните список 📌',
      'Отправьте тому, с кем идёте на свидание ❤️',
    ],
    culture: [
      'Отправьте тому, с кем ходите на концерты 🎟️',
      'Сохраните список 📌',
      'Отправьте тому, кто хочет больше живой музыки 🎶',
    ],
  },
  weekHook: (count, range) =>
    `Куда сходить в Белграде на этой неделе: ${RU.picks(count)} (${range})`,
  groupHook: (group, count, range) =>
    `${RU.groups[group]} в Белграде на этой неделе: ${RU.picks(count)} (${range})`,
  weekHeading: (range) => `На этой неделе в Белграде ✨ ${range}`,
  groupHeading: (group, emoji, range) =>
    `${RU.groups[group]} в Белграде на этой неделе ${emoji} ${range}`,
  closingLine:
    'В Tulum видно, кто идёт, можно отметиться на месте и познакомиться с теми, кто тоже пришёл.',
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
      'Сохраните на Новый год 📌',
      'Отправьте тому, у кого ещё нет планов на Новый год 🥂',
      'Где встречаете {year}? 🎆',
    ],
    dayHook: 'Праздник продолжается 🥂',
    eveHeading: 'Новый год в Белграде 🎆',
    dayHeading: '1 января в Белграде 🥂',
    closingLine:
      'В Tulum видно, кто будет на вашей новогодней вечеринке, можно отметиться на месте и познакомиться с теми, кто празднует рядом.',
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
      'Save this for Serbian New Year 📌',
      'Send this to whoever wants to celebrate twice 🥂',
      'Ready to ring in {year} one more time? 🎆',
    ],
    eveHeading: 'Serbian New Year in Belgrade 🎆',
    dayHeading: '14 January in Belgrade 🥂',
    closingLine:
      "On Tulum you can see who's at your Serbian New Year party, check in when you get there and meet the people celebrating with you.",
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
      'Sačuvaj za Srpsku Novu godinu 📌',
      'Pošalji onom ko hoće da slavi još jednom 🥂',
      'Gde dočekuješ Srpsku Novu godinu? 🎆',
    ],
    eveHeading: 'Srpska Nova godina u Beogradu 🎆',
    dayHeading: '14. januar u Beogradu 🥂',
    closingLine:
      'Na Tulumu vidiš ko je na tvojoj žurci za Srpsku Novu godinu, potvrdiš dolazak kad stigneš i upoznaš ljude koji slave s tobom.',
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
      'Сохраните на Старый Новый год 📌',
      'Отправьте тому, кто хочет отметить ещё раз 🥂',
      'Где встречаете Старый Новый год? 🎆',
    ],
    eveHeading: 'Старый Новый год в Белграде 🎆',
    dayHeading: '14 января в Белграде 🥂',
    closingLine:
      'В Tulum видно, кто будет на вашей вечеринке в Старый Новый год, можно отметиться на месте и познакомиться с теми, кто празднует рядом.',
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
