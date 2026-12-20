/*
 * Finds what a text says about how many people a venue holds: "kapacitet
 * 1.200 ljudi", "300 sedećih mesta", "capacity of up to 2,500 people",
 * "вместимость до 800 человек". Precision matters more than recall: a
 * number next to "ljudi" without a word that makes it a capacity is left
 * out, and a crowd on one night ("bilo je 500 ljudi") is kept apart as
 * attendance. The texts are Serbian (Latin and Cyrillic), English and
 * Russian, as the venues' sites, listings and posts are.
 */

export type MentionKind = 'capacity' | 'seated' | 'standing' | 'attendance';

export interface CapacityMention {
  /** People; a single number has min equal to max. */
  min: number;
  max: number;
  kind: MentionKind;
  /**
   * stated: a capacity word says it ("kapacitet", "holds", "up to").
   * implied: only "za"/"for"/"do" does ("proslave za 100 ljudi"), which
   * shows the venue holds at least that many, not how many.
   */
  strength: 'stated' | 'implied';
  /** The words around it, as written. */
  snippet: string;
}

/**
 * Smaller numbers after a weak word ("za 6 osoba") are a table or a
 * booking, not the venue; after a capacity word they can be a tiny bar.
 */
const MIN_PEOPLE_WEAK = 20;
const MIN_PEOPLE_STRONG = 5;
/** More than this is a typo or a festival, not a venue in the city. */
const MAX_PEOPLE = 100000;

const SNIPPET_CHARS = 70;

// 1.200, 1,200, 1 200 and 1200; a dot or comma only ever separates
// thousands here.
const NUMBER = String.raw`\d{1,3}(?:[.,\u00a0 ]\d{3})+|\d{1,6}`;
const RANGE_JOIN = String.raw`\s*(?:-|–|—|do|to|i|and|až|до|и)\s*`;
// A number followed by these is a time, a price, an age or a date.
const NOT_PEOPLE = String.raw`(?!\s*(?:h\b|č\b|sati?\b|din|rsd|eur|€|\$|%|:\d|[.,]\d|godin|year|min\b|km\b|m2|m²|kvadrat|teams?\b|tim\p{L}*|ekip\p{L}*|parking|parkir))`;
// The only words allowed between a number and its people word: "300
// sedećih mesta", "2,500 standing". Anything else ("250 poslaničkih
// mesta", "150 parking mesta") is about something else.
const QUALIFIER = String.raw`(?:sede[ćc]\p{L}*|sje[dđ]e[ćc]\p{L}*|staja[ćc]\p{L}*|stoje[ćc]\p{L}*|seated|standing|сидяч\p{L}*|стояч\p{L}*|седе[ћ]\p{L}*|стаја[ћ]\p{L}*)`;

const PEOPLE_WORDS = [
  // English
  'people',
  'persons',
  'guests',
  'visitors',
  'attendees',
  'pax',
  'seats',
  'places',
  'capacity',
  // Serbian, Latin
  'ljudi',
  'osoba',
  'osobe',
  'gostiju',
  'gosta',
  'posetilaca',
  'posjetilaca',
  'mesta',
  'mjesta',
  'sedišta',
  'sjedišta',
  'lica',
  // Serbian, Cyrillic
  'људи',
  'особа',
  'особе',
  'гостију',
  'госта',
  'посетилаца',
  'места',
  'седишта',
  // Russian
  'человек',
  'чел',
  'гостей',
  'гостя',
  'посетителей',
  'мест',
];

/** Words that make the number after them a capacity. */
const STRONG_CONTEXT =
  /capacity|kapacitet|капацитет|вместимост|вмещает|\bholds?\b|accommodat|\bfits?\b|room\s+for|space\s+for|up\s+to|\bmax(?:imum|\.)?\b|\bprim[ai]\p{L}*|sme[šs]t\p{L}*|\bsta(?:je|ne)\b|prihvata|\bприма\p{L}*/iu;
/**
 * Words that make it one only when nothing says it was a crowd. "od" and
 * "from" are left out: "više od 5.000 ljudi" counts people anywhere.
 */
const WEAK_CONTEXT =
  /(?:^|[^\p{L}])(?:za|for|do|до|за|between|između|између|для)(?:[^\p{L}]|$)/iu;
/** A part of the venue, not the venue: a booth, a table, a private room. */
const PART_OF_VENUE =
  /separe|\bsto(?:l|la|lu|lova|ova)?\b|\btables?\b|\bbooth|\blo[žz][ae]\b|ложа|\bстол|private\s+dining|boardroom|meeting\s+room|sala\s+za\s+sastanke|konferencij/iu;
/** A smallest group or order, not a capacity: "najmanje 20 osoba". */
const MINIMUM =
  /najmanj\p{L}*|minimum|minimaln\p{L}*|at\s+least|не\s+менее|минимум|најмањ\p{L}*/iu;
const SEATED =
  /sede[ćc]\p{L}*|sje[dđ]e[ćc]\p{L}*|sedi[šs]t\p{L}*|sjedi[šs]t\p{L}*|seated|\bseats?\b|seating|za\s+stol\p{L}*|сидяч\p{L}*|седе[ћ]\p{L}*|седишт\p{L}*|посадочн\p{L}*/iu;
const STANDING =
  /staja[ćc]\p{L}*|stoje[ćc]\p{L}*|standing|стояч\p{L}*|стаја[ћ]\p{L}*|стоје[ћ]\p{L}*/iu;
const ATTENDANCE =
  /do[šs]l\p{L}*|bilo\s+je|bilo\s+preko|bilo\s+vi[šs]e|prisustv\p{L}*|okupil\p{L}*|posetil\p{L}*|attended|\bcame\b|showed\s+up|were\s+there|sold[\s-]?out|rasprodat\p{L}*|пришл\p{L}*|собрал\p{L}*|посетил\p{L}*|дошл\p{L}*|било\s+је/iu;

const peopleAlternation = PEOPLE_WORDS.join('|');

// A number or range followed by a people word: "300 ljudi", "150-200
// gostiju", "1.200 sedećih mesta", "2,500 standing".
const NUMBER_THEN_PEOPLE = new RegExp(
  String.raw`(?<![\d.,])(${NUMBER})(?:${RANGE_JOIN}(${NUMBER}))?(\+)?${NOT_PEOPLE}\s*(?:${QUALIFIER}\s+)?(?:${peopleAlternation})(?!\p{L})`,
  'giu',
);

// A capacity word followed by a number in the same sentence: "kapacitet:
// 500", "capacity of up to 2,500", "вместимость до 800".
const CAPACITY_THEN_NUMBER = new RegExp(
  String.raw`(?:capacity|kapacitet\p{L}*|капацитет\p{L}*|вместимост\p{L}*)[^\d\n.!?]{0,25}?(?<![\d.,])(${NUMBER})(?:${RANGE_JOIN}(${NUMBER}))?(\+)?${NOT_PEOPLE}`,
  'giu',
);

function toPeople(value: string): number {
  return Number(value.replace(/[.,\u00a0 ]/g, ''));
}

function snippetAround(text: string, start: number, end: number): string {
  const from = Math.max(0, start - SNIPPET_CHARS);
  const to = Math.min(text.length, end + SNIPPET_CHARS);
  const body = text.slice(from, to).replace(/\s+/g, ' ').trim();
  return `${from > 0 ? '…' : ''}${body}${to < text.length ? '…' : ''}`;
}

/** Every statement in a text of how many people a venue holds. */
export function findCapacityMentions(text: string): CapacityMention[] {
  if (!text) return [];
  const found: (CapacityMention & { start: number; end: number })[] = [];
  const overlaps = (start: number, end: number) =>
    found.some((m) => start < m.end && end > m.start);

  const consider = (match: RegExpExecArray, afterCapacityWord: boolean) => {
    const start = match.index;
    const end = start + match[0].length;
    if (overlaps(start, end)) return;

    const first = toPeople(match[1]);
    const second = match[2] !== undefined ? toPeople(match[2]) : first;
    const [min, max] = first <= second ? [first, second] : [second, first];
    // A range whose ends are years or pieces of a phone number isn't one.
    if (max > min * 20) return;
    const isYear = (value: number) => value >= 1900 && value <= 2100;
    if (match[2] !== undefined && isYear(min) && isYear(max)) return;
    // "18+" and "23+" are age limits.
    if (match[3] === '+' && max < 30) return;

    const before = text.slice(Math.max(0, start - 30), start);
    // Just past the people word ("450 стајаћих места", "2,500 people
    // (standing)"), not the next sentence. After a capacity word the match
    // ends at the number, before its people word.
    const after = text.slice(start, end + (afterCapacityWord ? 25 : 15));
    const around = text.slice(Math.max(0, start - 40), end + 40);
    if (PART_OF_VENUE.test(text.slice(Math.max(0, start - 40), start))) {
      return;
    }
    if (MINIMUM.test(text.slice(Math.max(0, start - 20), start))) return;
    const strong =
      afterCapacityWord ||
      STRONG_CONTEXT.test(before) ||
      /capacity|kapacitet/i.test(match[0]);

    let kind: MentionKind | null;
    if (SEATED.test(after)) kind = 'seated';
    else if (STANDING.test(after)) kind = 'standing';
    else if (!strong && ATTENDANCE.test(around)) kind = 'attendance';
    else if (strong || WEAK_CONTEXT.test(before)) kind = 'capacity';
    else kind = null;
    if (!kind) return;

    const minimum =
      strong || kind === 'attendance' ? MIN_PEOPLE_STRONG : MIN_PEOPLE_WEAK;
    if (min < minimum || max > MAX_PEOPLE) return;

    found.push({
      min,
      max,
      kind,
      strength: strong ? 'stated' : 'implied',
      snippet: snippetAround(text, start, end),
      start,
      end,
    });
  };

  for (const match of text.matchAll(CAPACITY_THEN_NUMBER)) {
    consider(match, true);
  }
  for (const match of text.matchAll(NUMBER_THEN_PEOPLE)) {
    consider(match, false);
  }
  return found
    .sort((a, b) => a.start - b.start)
    .map(({ min, max, kind, strength, snippet }) => ({
      min,
      max,
      kind,
      strength,
      snippet,
    }));
}
