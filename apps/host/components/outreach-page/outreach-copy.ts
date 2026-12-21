import type { FeedEvent } from "@/lib/api-client";

export const OUTREACH_LANGUAGES = ["sr", "en", "ru"] as const;
export type OutreachLanguage = (typeof OUTREACH_LANGUAGES)[number];

/** The messages speak of the venue's events in the next month. */
export const OUTREACH_DAYS = 30;

/** What a message says about the venue and who writes it. */
export interface OutreachFacts {
  venue: string;
  sender: string;
  /** How many events the venue has on Tulum in the next month. */
  events: number;
  /** The public page with the venue's stickers (venueStickersUrl). */
  stickersUrl: string;
}

export interface OutreachMessages {
  dm: string;
  followUp: string;
  emailSubject: string;
  emailBody: string;
}

/** The sender's name while the field is empty, for the admin to fill in. */
export const SENDER_PLACEHOLDER: Record<OutreachLanguage, string> = {
  sr: "[ime]",
  en: "[name]",
  ru: "[имя]",
};

const DATE_LOCALES: Record<OutreachLanguage, string> = {
  sr: "sr-Latn-RS",
  en: "en-GB",
  ru: "ru-RU",
};

/* The feed sends events' times in UTC without an offset. */
function startMs(startUtc: string) {
  return Date.parse(
    /(?:Z|[+-]\d{2}:\d{2})$/i.test(startUtc) ? startUtc : `${startUtc}Z`,
  );
}

/** An event's start as a message says it, e.g. "petak, 19. decembar". */
export function eventDate(startUtc: string, language: OutreachLanguage) {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Belgrade",
  }).format(startMs(startUtc));
}

/** A venue's events in the next month: how many, and the next to start. */
export interface VenueEvents {
  count: number;
  next: FeedEvent;
}

/** The feed's events by venue. One that is on now counts, but the next
 * event is the first still to start, when there is one. */
export function eventsPerVenue(
  events: FeedEvent[],
  now: number,
): Map<string, VenueEvents> {
  const byVenue = new Map<string, FeedEvent[]>();
  for (const event of events) {
    byVenue.set(event.venue_id, [
      ...(byVenue.get(event.venue_id) ?? []),
      event,
    ]);
  }
  return new Map(
    [...byVenue].map(([venueId, list]) => {
      const sorted = [...list].sort(
        (a, b) => startMs(a.start_date_time) - startMs(b.start_date_time),
      );
      const next =
        sorted.find((event) => startMs(event.start_date_time) >= now) ??
        sorted[0];
      return [venueId, { count: sorted.length, next }];
    }),
  );
}

/** An event's title short enough for a message. */
export function shortTitle(title: string) {
  const clean = title.replace(/\s+/g, " ").trim();
  return clean.length > 60 ? `${clean.slice(0, 57).trimEnd()}…` : clean;
}

/* Serbian and Russian nouns after a number: one (1, 21), few (2-4, 22-24)
 * or many (0, 5-20, 25). */
function pluralForm(count: number): "one" | "few" | "many" {
  const [tens, units] = [count % 100, count % 10];
  if (units === 1 && tens !== 11) return "one";
  if (units >= 2 && units <= 4 && (tens < 12 || tens > 14)) return "few";
  return "many";
}

/**
 * Cold messages to a venue: what Tulum is, what the venue's guests can do on
 * it (find its events, see who's coming, match with the people there while
 * an event is on), that it is free for venues and guests, and the venue's
 * QR stickers with a link to see them. When the venue has events on Tulum
 * they say how many, which shows it isn't a mass message, and they end on
 * one easy question: may we bring the stickers.
 */
export function outreachMessages(
  language: OutreachLanguage,
  facts: OutreachFacts,
): OutreachMessages {
  return WRITERS[language](facts);
}

const WRITERS: Record<
  OutreachLanguage,
  (facts: OutreachFacts) => OutreachMessages
> = {
  sr: ({ venue, sender, events, stickersUrl }) => {
    const upcoming =
      events === 1
        ? "trenutno je jedan najavljen"
        : `trenutno ih imamo ${events} ${{ one: "najavljen", few: "najavljena", many: "najavljenih" }[pluralForm(events)]}`;
    const listed = events
      ? `Vaše događaje već objavljujemo na Tulumu, a ${upcoming} za narednih mesec dana. 🔥`
      : "Rado bismo i vaše događaje objavljivali na Tulumu.";
    const stickers = `Pripremili smo vam i nalepnice „Tulum × ${venue}“ sa QR kodom. Kad ga skeniraju, gosti vide šta se kod vas dešava i mogu da se povežu sa ljudima koji su trenutno u lokalu. Pogledajte kako izgledaju: ${stickersUrl}`;
    const guests = [
      "pronađu sve vaše događaje na jednom mestu",
      "vide ko još planira da dođe",
      "mečuju se sa ljudima koji su takođe u lokalu tokom događaja",
    ];
    const free =
      "Tulum je potpuno besplatan, i za lokale i za goste, a vaše događaje promovišemo i na našem Instagram profilu.";
    const ask = "Da li bi vam odgovaralo da ovih dana svratimo i donesemo ih?";
    const ideas =
      "Ako imate predloge ili ideje za saradnju, rado ćemo ih čuti!";
    return {
      dm: [
        `Pozdrav, ${venue}! 👋`,
        `Ja sam ${sender} iz Tuluma, aplikacije za izlaske i upoznavanje novih ljudi u Beogradu.`,
        listed,
        [
          "Preko Tuluma vaši gosti mogu da:",
          `📍 ${guests[0]}`,
          `👀 ${guests[1]}`,
          `🫂 ${guests[2]}`,
        ].join("\n"),
        free,
        stickers,
        `${ask} 😊`,
        ideas,
        `Veliki pozdrav,\n${sender} iz Tuluma 💜\nhttps://tulum-app.com`,
      ].join("\n\n"),
      followUp: `Samo da podignem poruku 🙂 Ako vam odgovara, ovih dana svratimo i donesemo vam nalepnice „Tulum × ${venue}“. Ovde možete da vidite kako izgledaju:\n${stickersUrl}`,
      emailSubject: `${venue} × Tulum: besplatna promocija i nalepnice za vaš lokal`,
      emailBody: [
        `Pozdrav, ${venue}!`,
        `Ja sam ${sender} iz Tuluma (tulum-app.com), aplikacije za izlaske i upoznavanje novih ljudi u Beogradu. ${listed}`,
        [
          "Preko Tuluma vaši gosti mogu da:",
          ...guests.map((line) => `- ${line}`),
        ].join("\n"),
        free,
        stickers,
        `${ask} Ako želite sami da dodajete i menjate događaje, imate besplatan nalog na tulum-app.com/host.`,
        ideas,
        `Veliki pozdrav,\n${sender}\nTulum · tulum-app.com`,
      ].join("\n\n"),
    };
  },
  en: ({ venue, sender, events, stickersUrl }) => {
    const listed = events
      ? `We already list your events on Tulum, and right now ${events === 1 ? "there's 1" : `there are ${events}`} coming up in the next month. 🔥`
      : "We'd love to list your events on Tulum too.";
    const stickers = `We've also made you “Tulum × ${venue}” stickers with a QR code. When guests scan it, they see what's on at your place and can connect with the people who are there right now. Here's how they look: ${stickersUrl}`;
    const guests = [
      "find all your events in one place",
      "see who else is planning to come",
      "match with people who are also at your place during the event",
    ];
    const free =
      "Tulum is completely free, for venues and guests alike, and we also promote your events on our Instagram.";
    const ask =
      "Would it suit you if we stopped by in the next few days to bring them?";
    const ideas =
      "If you have any suggestions or ideas for working together, we'd love to hear them!";
    return {
      dm: [
        `Hi ${venue}! 👋`,
        `I'm ${sender} from Tulum, an app for going out and meeting new people in Belgrade.`,
        listed,
        [
          "With Tulum, your guests can:",
          `📍 ${guests[0]}`,
          `👀 ${guests[1]}`,
          `🫂 ${guests[2]}`,
        ].join("\n"),
        free,
        stickers,
        `${ask} 😊`,
        ideas,
        `Best,\n${sender} from Tulum 💜\nhttps://tulum-app.com`,
      ].join("\n\n"),
      followUp: `Just bumping this up 🙂 If it suits you, we'll stop by in the next few days with your “Tulum × ${venue}” stickers. Here's how they look:\n${stickersUrl}`,
      emailSubject: `${venue} × Tulum: free promotion and stickers for your venue`,
      emailBody: [
        `Hi ${venue},`,
        `I'm ${sender} from Tulum (tulum-app.com), an app for going out and meeting new people in Belgrade. ${listed}`,
        [
          "With Tulum, your guests can:",
          ...guests.map((line) => `- ${line}`),
        ].join("\n"),
        free,
        stickers,
        `${ask} If you'd like to add or edit events yourself, there's a free dashboard at tulum-app.com/host.`,
        ideas,
        `Best,\n${sender}\nTulum · tulum-app.com`,
      ].join("\n\n"),
    };
  },
  ru: ({ venue, sender, events, stickersUrl }) => {
    const listed = events
      ? `Мы уже публикуем ваши события в Tulum: на ближайший месяц анонсировано ${events} ${{ one: "событие", few: "события", many: "событий" }[pluralForm(events)]}. 🔥`
      : "Будем рады публиковать в Tulum и ваши события.";
    const stickers = `Мы подготовили для вас стикеры «Tulum × ${venue}» с QR-кодом. Отсканировав его, гости видят, что у вас происходит, и могут познакомиться с теми, кто сейчас в заведении. Вот как они выглядят: ${stickersUrl}`;
    const guests = [
      "найти все ваши события в одном месте",
      "увидеть, кто ещё собирается прийти",
      "мэтчиться с теми, кто тоже у вас во время события",
    ];
    const free =
      "Tulum полностью бесплатный — и для заведений, и для гостей, а ваши события мы ещё и продвигаем в нашем Instagram.";
    const ask = "Вам будет удобно, если мы на днях заглянем и принесём их?";
    const ideas =
      "Если у вас есть предложения или идеи для сотрудничества, будем рады их услышать!";
    return {
      dm: [
        `Здравствуйте, ${venue}! 👋`,
        `Я ${sender} из Tulum — приложения для выходов в город и новых знакомств в Белграде.`,
        listed,
        [
          "С Tulum ваши гости могут:",
          `📍 ${guests[0]}`,
          `👀 ${guests[1]}`,
          `🫂 ${guests[2]}`,
        ].join("\n"),
        free,
        stickers,
        `${ask} 😊`,
        ideas,
        `С наилучшими пожеланиями,\n${sender} из Tulum 💜\nhttps://tulum-app.com`,
      ].join("\n\n"),
      followUp: `Поднимаю сообщение 🙂 Если вам удобно, на днях заглянем и принесём ваши стикеры «Tulum × ${venue}». Вот как они выглядят:\n${stickersUrl}`,
      emailSubject: `${venue} × Tulum: бесплатное продвижение и стикеры для вашего заведения`,
      emailBody: [
        `Здравствуйте, ${venue}!`,
        `Я ${sender} из Tulum (tulum-app.com) — приложения для выходов в город и новых знакомств в Белграде. ${listed}`,
        [
          "С Tulum ваши гости могут:",
          ...guests.map((line) => `- ${line}`),
        ].join("\n"),
        free,
        stickers,
        `${ask} Если хотите сами добавлять и менять события, есть бесплатный кабинет на tulum-app.com/host.`,
        ideas,
        `С наилучшими пожеланиями,\n${sender}\nTulum · tulum-app.com`,
      ].join("\n\n"),
    };
  },
};

/** A venue's Instagram username from what its contact holds: a handle, an
 * @handle or a profile link. Null when it isn't one. */
export function instagramUsername(saved: unknown): string | null {
  if (typeof saved !== "string") return null;
  const username = saved
    .trim()
    .replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(username) ? username : null;
}
