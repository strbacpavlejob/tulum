import type { InstagramLanguage } from '../instagram-posts/instagram-copy';
import type { VideoTheme } from './video-props';

/*
 * The daily videos' words, in the languages of Tulum's Instagram
 * (instagram-posts/instagram-copy.ts has the posts' and stories'). Only
 * types are imported, so the rules can import this file.
 */

export interface ReelCopy {
  /** What a theme's caption calls it. */
  themes: Record<VideoTheme, string>;
  /** The intro's titles; a video never repeats the previous one's. */
  titles: Record<VideoTheme, readonly string[]>;
  /** The outro's calls to action. */
  ctas: readonly string[];
  /** The caption's first line, as the carousels' open: an ask in capitals
   * to send or save it. */
  hooks: readonly string[];
  question: string;
  /** The TikTok caption's line on what Tulum is for. */
  tiktokLine: string;
  /** Between an event's title and its venue on TikTok, which tags none. */
  tiktokSeparator: string;
}

export const REEL_COPY: Record<InstagramLanguage, ReelCopy> = {
  en: {
    themes: {
      week: 'This week in Belgrade',
      culture: 'Concerts & culture',
      food: 'Restaurants & cafés',
      bars: 'Bars & taverns',
      clubs: 'Clubs & nightlife',
      tonight: 'Where to go tonight',
    },
    titles: {
      week: [
        'This week in Belgrade',
        "Events you shouldn't miss this week",
        'Your week in Belgrade, sorted',
      ],
      culture: [
        'Concerts & culture this week',
        'Live music in Belgrade this week',
        "Belgrade's stages this week",
      ],
      food: [
        'Looking for your next date spot?',
        'Where to eat out this week',
        'Restaurants & cafés worth a visit',
      ],
      bars: [
        'Bars & taverns this week',
        'Where to drink in Belgrade',
        'Your next round is here',
      ],
      clubs: [
        'Belgrade nightlife this weekend',
        'Where to dance this weekend',
        'Clubs worth staying up for',
      ],
      tonight: [
        'Where to go tonight',
        'Your plans for tonight',
        'Tonight in Belgrade',
      ],
    },
    ctas: [
      'Find events. Meet new people.',
      'Join an event. Meet who is there.',
      'See who is going. Then go too.',
      'Find events. Meet new people. Discover Tulum.',
    ],
    hooks: [
      'SEND THIS TO YOUR CREW 👯',
      'SAVE THIS FOR LATER 📌',
      'SEND THIS TO YOUR GROUP CHAT 💬',
    ],
    question: 'Which one are you going to? 👇',
    tiktokLine:
      'Find events and meet the people going on Tulum 👉 tulum-app.com',
    tiktokSeparator: ' @ ',
  },
  sr: {
    themes: {
      week: 'Ove nedelje u Beogradu',
      culture: 'Koncerti i kultura',
      food: 'Restorani i kafići',
      bars: 'Barovi i kafane',
      clubs: 'Klubovi i noćni život',
      tonight: 'Gde večeras',
    },
    titles: {
      week: [
        'Ove nedelje u Beogradu',
        'Ne propusti ove nedelje',
        'Isplaniraj nedelju u Beogradu',
      ],
      culture: [
        'Koncerti i kultura ove nedelje',
        'Muzika uživo u Beogradu ove nedelje',
        'Beogradske scene ove nedelje',
      ],
      food: [
        'Tražiš mesto za sledeći dejt?',
        'Gde na večeru ove nedelje',
        'Restorani i kafići vredni posete',
      ],
      bars: [
        'Barovi i kafane ove nedelje',
        'Gde na piće u Beogradu',
        'Sledeća tura je ovde',
      ],
      clubs: [
        'Beogradski noćni život ovog vikenda',
        'Gde na žurku ovog vikenda',
        'Klubovi zbog kojih vredi ne spavati',
      ],
      tonight: [
        'Gde večeras',
        'Tvoji planovi za večeras',
        'Večeras u Beogradu',
      ],
    },
    ctas: [
      'Pronađi događaje. Upoznaj nove ljude.',
      'Pridruži se događaju. Upoznaj ko je tu.',
      'Vidi ko ide. Pa idi i ti.',
      'Pronađi događaje. Upoznaj nove ljude. Otkrij Tulum.',
    ],
    hooks: [
      'POŠALJI EKIPI 👯',
      'SAČUVAJ ZA KASNIJE 📌',
      'POŠALJI U GRUPNI ČET 💬',
    ],
    question: 'Na koji ideš? 👇',
    tiktokLine:
      'Pronađi događaje na Tulumu i upoznaj ljude koji idu 👉 tulum-app.com',
    tiktokSeparator: ' 📍 ',
  },
  ru: {
    themes: {
      week: 'На этой неделе в Белграде',
      culture: 'Концерты и культура',
      food: 'Рестораны и кафе',
      bars: 'Бары и таверны',
      clubs: 'Клубы и ночная жизнь',
      tonight: 'Куда пойти сегодня',
    },
    titles: {
      week: [
        'На этой неделе в Белграде',
        'Что не пропустить на этой неделе',
        'Ваша неделя в Белграде',
      ],
      culture: [
        'Концерты и культура на этой неделе',
        'Живая музыка в Белграде на этой неделе',
        'Сцены Белграда на этой неделе',
      ],
      food: [
        'Ищете место для свидания?',
        'Где поужинать на этой неделе',
        'Рестораны и кафе, которые стоит посетить',
      ],
      bars: [
        'Бары и таверны на этой неделе',
        'Где выпить в Белграде',
        'Следующий раунд здесь',
      ],
      clubs: [
        'Ночной Белград в эти выходные',
        'Где потанцевать в эти выходные',
        'Клубы, ради которых стоит не спать',
      ],
      tonight: [
        'Куда пойти сегодня',
        'Планы на сегодняшний вечер',
        'Сегодня вечером в Белграде',
      ],
    },
    ctas: [
      'Находите события. Знакомьтесь.',
      'Присоединяйтесь к событию. Знакомьтесь на месте.',
      'Узнайте, кто идёт. И присоединяйтесь.',
      'Находите события. Знакомьтесь. Откройте для себя Tulum.',
    ],
    hooks: [
      'ОТПРАВЬТЕ СВОЕЙ КОМПАНИИ 👯',
      'СОХРАНИТЕ НА ПОТОМ 📌',
      'ОТПРАВЬТЕ В ОБЩИЙ ЧАТ 💬',
    ],
    question: 'Куда пойдёте? 👇',
    tiktokLine:
      'Находите события в Tulum и знакомьтесь с теми, кто идёт 👉 tulum-app.com',
    tiktokSeparator: ' 📍 ',
  },
};
