import { describe, expect, it } from '@jest/globals';
import { capitalized, COPY, instagramLanguage } from './instagram-copy';

describe('instagramLanguage', () => {
  it('writes Serbian unless INSTAGRAM_LANGUAGE says otherwise', () => {
    expect(instagramLanguage(undefined)).toBe('sr');
    expect(instagramLanguage('')).toBe('sr');
    expect(instagramLanguage('de')).toBe('sr');
  });

  it('reads EN, RS and RU as the app names them, in any case', () => {
    expect(instagramLanguage('EN')).toBe('en');
    expect(instagramLanguage(' ru ')).toBe('ru');
    expect(instagramLanguage('RS')).toBe('sr');
    expect(instagramLanguage('sr')).toBe('sr');
  });
});

describe('the copy', () => {
  it('counts events with the right form of the word', () => {
    expect([1, 2, 5, 21].map(COPY.en.picks)).toEqual([
      '1 pick',
      '2 picks',
      '5 picks',
      '21 picks',
    ]);
    expect([1, 2, 5, 21].map(COPY.sr.picks)).toEqual([
      '1 događaj',
      '2 događaja',
      '5 događaja',
      '21 događaj',
    ]);
    expect([1, 3, 5, 11, 21].map(COPY.ru.picks)).toEqual([
      '1 событие',
      '3 события',
      '5 событий',
      '11 событий',
      '21 событие',
    ]);
  });

  it('counts the days to New Year', () => {
    expect(COPY.en.newYear.daysToGo(28)).toBe('28 days to go');
    expect([2, 21, 28].map(COPY.sr.newYear.daysToGo)).toEqual([
      'Još 2 dana',
      'Još 21 dan',
      'Još 28 dana',
    ]);
    expect([2, 21, 28].map(COPY.ru.newYear.daysToGo)).toEqual([
      'Ещё 2 дня',
      'Ещё 21 день',
      'Ещё 28 дней',
    ]);
  });

  it('starts a day with a capital in every alphabet', () => {
    expect(capitalized('petak', 'sr')).toBe('Petak');
    expect(capitalized('пятница', 'ru')).toBe('Пятница');
  });
});
