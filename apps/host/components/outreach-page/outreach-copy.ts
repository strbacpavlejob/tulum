import type { FeedEvent } from "@/lib/api-client";

export const OUTREACH_LANGUAGES = ["sr", "en", "ru"] as const;
export type OutreachLanguage = (typeof OUTREACH_LANGUAGES)[number];

/** The messages speak of the venue's events in the next month. */
export const OUTREACH_DAYS = 30;

/** What a message says about the venue and who writes it. */
export interface OutreachFacts {
  venue: string;
  sender: string;
  /** The venue's events on Tulum in the next month; null when it has none. */
  events: { count: number; next: string; date: string } | null;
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

/**
 * Cold messages to a venue: what Tulum is, that it costs the venue nothing,
 * and that guests see who's going and match. When the venue has events on
 * Tulum they open with those, which shows it isn't a mass message, and they
 * end on one easy question.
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
  sr: ({ venue, sender, events }) => {
    const listed = events
      ? `Vaši događaji su već na Tulumu: ${events.count} u narednih mesec dana, a sledeći je ${events.next} (${events.date}).`
      : "Rado bismo i vaše događaje stavili na Tulum.";
    return {
      dm: [
        `Ćao, ekipa iz ${venue}! 👋`,
        `Ja sam ${sender} iz Tuluma, besplatne aplikacije za izlaske u Beogradu. ${listed}`,
        "Gosti na Tulumu vide ko još dolazi i mečuju se pre žurke, pa lakše odluče da dođu.",
        `Za vas je sve besplatno: promovišemo vaše događaje na našem Instagramu, a možemo da napravimo i nalepnice „tulum × ${venue}” sa QR kodom za vaš lokal. Da vam pošaljem kako to izgleda?`,
      ].join("\n"),
      followUp:
        "Samo da podignem poruku 🙂 Ako vam odgovara, pošaljem vam nalepnice i link do besplatnog naloga na tulum-app.com/host, gde sami dodajete događaje i pratite njihovu statistiku.",
      emailSubject: `${venue} × Tulum: besplatna promocija vaših događaja`,
      emailBody: [
        `Zdravo, ekipa iz ${venue},`,
        `ja sam ${sender} iz Tuluma (tulum-app.com), besplatne aplikacije za izlaske u Beogradu. ${listed}`,
        [
          "Šta Tulum radi za vas, besplatno:",
          "- Gosti vide ko još dolazi na vaš događaj i mečuju se pre izlaska, pa dolaze sa planom, a ne sami.",
          "- Vaše događaje stavljamo u Tulumove objave i priče na Instagramu.",
          `- Nalepnice „tulum × ${venue}” sa QR kodom za vaš lokal, a svakog meseca vam javljamo koliko gostiju vas je našlo preko njih.`,
          "- Ako želite sami da dodajete i menjate događaje, imate besplatan nalog na tulum-app.com/host.",
        ].join("\n"),
        "Da li možemo ove nedelje da podesimo vaš lokal? Dovoljno je da odgovorite sa kontaktom osobe zadužene za događaje, ostalo radimo mi.",
        `Pozdrav,\n${sender}\nTulum · tulum-app.com`,
      ].join("\n\n"),
    };
  },
  en: ({ venue, sender, events }) => {
    const listed = events
      ? `Your events are already on it: ${events.count} in the next month, and the next one is ${events.next} on ${events.date}.`
      : "We'd love to have your events on it too.";
    return {
      dm: [
        `Hi ${venue} team! 👋`,
        `I'm ${sender} from Tulum, a free app for going out in Belgrade. ${listed}`,
        "On Tulum, guests see who else is going and match before the party, so they're more likely to come.",
        `It's all free for you: we feature your events on our Instagram, and we can make "tulum × ${venue}" QR stickers for your place. Want me to send you what it looks like?`,
      ].join("\n"),
      followUp:
        "Just bumping this up 🙂 If you're interested, I'll send the stickers and a link to a free account at tulum-app.com/host, where you can add your own events and see their stats.",
      emailSubject: `${venue} × Tulum: free promotion for your events`,
      emailBody: [
        `Hi ${venue} team,`,
        `I'm ${sender} from Tulum (tulum-app.com), a free app for going out in Belgrade. ${listed}`,
        [
          "What Tulum does for you, free of charge:",
          "- Guests see who else is going to your event and match before the night, so they come with plans instead of alone.",
          "- We feature your events in Tulum's Instagram posts and stories.",
          `- "tulum × ${venue}" stickers with a QR code for your place, and every month we tell you how many guests found you through them.`,
          "- If you'd like to add or edit events yourself, there's a free dashboard at tulum-app.com/host.",
        ].join("\n"),
        "Could we set your venue up this week? Just reply with the best contact for events and we'll do the rest.",
        `Best,\n${sender}\nTulum · tulum-app.com`,
      ].join("\n\n"),
    };
  },
  ru: ({ venue, sender, events }) => {
    const listed = events
      ? `Ваши события уже в Tulum: ${events.count} в ближайший месяц, следующее — ${events.next} (${events.date}).`
      : "Будем рады добавить и ваши события.";
    return {
      dm: [
        `Привет, команда ${venue}! 👋`,
        `Я ${sender} из Tulum — бесплатного приложения, где в Белграде ищут, куда сходить. ${listed}`,
        "В Tulum гости видят, кто ещё идёт, и знакомятся до вечеринки, поэтому им проще решиться прийти.",
        `Для вас всё бесплатно: продвигаем ваши события в нашем Instagram и можем сделать для вашего заведения стикеры «tulum × ${venue}» с QR-кодом. Прислать, как это выглядит?`,
      ].join("\n"),
      followUp:
        "Поднимаю сообщение 🙂 Если интересно, пришлю стикеры и ссылку на бесплатный аккаунт на tulum-app.com/host, где можно самим добавлять события и смотреть их статистику.",
      emailSubject: `${venue} × Tulum: бесплатное продвижение ваших событий`,
      emailBody: [
        `Здравствуйте, команда ${venue}!`,
        `Я ${sender} из Tulum (tulum-app.com) — бесплатного приложения, где в Белграде ищут, куда сходить. ${listed}`,
        [
          "Что Tulum бесплатно делает для вас:",
          "- Гости видят, кто ещё идёт на ваше событие, и знакомятся заранее, поэтому приходят с планами, а не в одиночку.",
          "- Мы добавляем ваши события в публикации и сторис Tulum в Instagram.",
          `- Стикеры «tulum × ${venue}» с QR-кодом для вашего заведения, и каждый месяц мы сообщаем, сколько гостей нашли вас через них.`,
          "- Если хотите сами добавлять и менять события, есть бесплатный кабинет на tulum-app.com/host.",
        ].join("\n"),
        "Можем ли мы настроить ваше заведение на этой неделе? Просто ответьте контактом человека, который отвечает за события, остальное сделаем мы.",
        `С уважением,\n${sender}\nTulum · tulum-app.com`,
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
