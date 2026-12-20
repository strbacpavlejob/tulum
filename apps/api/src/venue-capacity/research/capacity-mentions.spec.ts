import { describe, expect, it } from '@jest/globals';
import { findCapacityMentions } from './capacity-mentions';

const found = (text: string) =>
  findCapacityMentions(text).map(({ min, max, kind }) => [min, max, kind]);

describe('findCapacityMentions', () => {
  it.each([
    ['Kapacitet kluba je 1.200 ljudi.', [[1200, 1200, 'capacity']]],
    ['Sala kapaciteta 300 sedećih mesta', [[300, 300, 'seated']]],
    ['Capacity of up to 2,500 people (standing).', [[2500, 2500, 'standing']]],
    ['Prostor za 150–200 gostiju', [[150, 200, 'capacity']]],
    ['The venue holds 800 guests', [[800, 800, 'capacity']]],
    ['Klub prima do 1 500 ljudi', [[1500, 1500, 'capacity']]],
    ['вместимость до 800 человек', [[800, 800, 'capacity']]],
    ['Капацитет: 450 стајаћих места', [[450, 450, 'standing']]],
    ['Kapacitet: 350', [[350, 350, 'capacity']]],
    ['Prima do 1\u00a0200 ljudi', [[1200, 1200, 'capacity']]],
    ['between 200 and 300 people', [[200, 300, 'capacity']]],
  ])('reads "%s"', (text, expected) => {
    expect(found(text)).toEqual(expected);
  });

  it('keeps a crowd on one night apart, as attendance', () => {
    expect(found('Više od 3000 ljudi je došlo na žurku!')).toEqual([
      [3000, 3000, 'attendance'],
    ]);
    expect(found('Sold out: 1,000 people came last Friday')).toEqual([
      [1000, 1000, 'attendance'],
    ]);
  });

  it('keeps "kapacitet" statements apart from "za" ones, which are lower bounds', () => {
    const [stated] = findCapacityMentions('Kapacitet do 350 gostiju');
    const [implied] = findCapacityMentions('proslave za firme do 100 mesta');

    expect(stated).toMatchObject({ max: 350, strength: 'stated' });
    expect(implied).toMatchObject({ max: 100, strength: 'implied' });
  });

  it('reads the capacity beside the parking spaces', () => {
    expect(found('Kapacitet do 350 gostiju, 150 parking mesta')).toEqual([
      [350, 350, 'capacity'],
    ]);
  });

  it('says what a statement of capacity says, even beside a crowd', () => {
    expect(found('Kapacitet 600 ljudi, a bilo je i više')).toEqual([
      [600, 600, 'capacity'],
    ]);
  });

  it.each([
    ['a number of people with nothing saying what it is', '500 ljudi'],
    ['a table booking', 'Rezervacije za 6 osoba'],
    ['a booth', 'VIP separe za 25 osoba'],
    ['an age limit', 'Kapacitet ograničen, ulaz 18+'],
    ['a time after a full stop', 'Kapacitet je ograničen. Ulaz od 22h'],
    ['a price', 'Ulaz za 300 din po osobi'],
    ['a phone number', 'Rezervacije: 060 30 60 131'],
    ['a date', 'Capacity event on 20.12.'],
    ['a year range', 'od 1999 do 2024 ljudi'],
    ['a count of people anywhere', 'više od 5.000 ljudi u Rusiji'],
    ['parking spaces', 'Ima 150 parking mesta'],
    ['seats of something else', 'za 250 poslaničkih mesta'],
    ['teams', 'Bracket capacity is limited to 16 teams'],
    ['a private room', 'Private dining for groups of up to 15 guests'],
    ['a minimum group', 'Set meniji važe za grupe od najmanje 20 osoba'],
  ])('leaves out %s', (_case, text) => {
    expect(findCapacityMentions(text)).toEqual([]);
  });

  it('finds every statement, in order, with its words around it', () => {
    const mentions = findCapacityMentions(
      'Velika sala: kapacitet 1.000 ljudi. Mala sala prima 120 gostiju.',
    );

    expect(mentions.map((m) => [m.min, m.kind])).toEqual([
      [1000, 'capacity'],
      [120, 'capacity'],
    ]);
    expect(mentions[0].snippet).toContain('kapacitet 1.000 ljudi');
  });
});
