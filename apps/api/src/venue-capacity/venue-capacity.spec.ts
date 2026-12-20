import { describe, expect, it } from '@jest/globals';
import {
  capacityRank,
  categoryForCapacity,
  categoryForRange,
  DEFAULT_VENUE_CAPACITY_FILTER,
  isCapacityVisible,
  parseVenueCapacityFilter,
  VENUE_CAPACITY_ORDER,
  VenueCapacityCategory,
  visibleCapacities,
} from './venue-capacity';

const on = (
  minimumCapacity: VenueCapacityCategory,
  includeUnknownCapacity = false,
) => ({ enabled: true, minimumCapacity, includeUnknownCapacity });

describe('venue capacity categories', () => {
  it('orders the categories explicitly, not alphabetically', () => {
    expect(VENUE_CAPACITY_ORDER).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL']);
    // Alphabetically L would come before M and S, and XL before XS.
    expect(capacityRank('L')).toBeGreaterThan(capacityRank('M')!);
    expect(capacityRank('XL')).toBeGreaterThan(capacityRank('L')!);
    expect(capacityRank('XS')).toBeLessThan(capacityRank('S')!);
    expect(capacityRank('XXL')).toBe(5);
  });

  it('gives UNKNOWN, null and other values no rank', () => {
    expect(capacityRank('UNKNOWN')).toBeNull();
    expect(capacityRank(null)).toBeNull();
    expect(capacityRank(undefined)).toBeNull();
    expect(capacityRank('xl')).toBeNull();
  });

  it.each([
    [1, 'XS'],
    [49, 'XS'],
    [50, 'S'],
    [149, 'S'],
    [150, 'M'],
    [299, 'M'],
    [300, 'L'],
    [599, 'L'],
    [600, 'XL'],
    [999, 'XL'],
    [1000, 'XXL'],
    [20000, 'XXL'],
  ])('puts a venue for %i people in %s', (people, category) => {
    expect(categoryForCapacity(people)).toBe(category);
  });

  it('classifies a range by its lowest supported category', () => {
    expect(categoryForRange(250, 450)).toBe('M');
    expect(categoryForRange(300, 450)).toBe('L');
    expect(categoryForRange(800, 1500)).toBe('XL');
  });

  it('needs a minimum for a range, unless the ceiling is under 50', () => {
    expect(categoryForRange(null, 400)).toBe('UNKNOWN');
    expect(categoryForRange(null, 40)).toBe('XS');
    expect(categoryForRange(null, null)).toBe('UNKNOWN');
    expect(categoryForRange(0, 0)).toBe('UNKNOWN');
  });
});

describe('the venue capacity filter', () => {
  it('shows every category while it is off', () => {
    const off = { ...on('XXL'), enabled: false };

    expect(visibleCapacities(off)).toBeNull();
    for (const category of [...VENUE_CAPACITY_ORDER, 'UNKNOWN', null]) {
      expect(isCapacityVisible(category, off)).toBe(true);
    }
  });

  it.each([
    ['XS', ['XS', 'S', 'M', 'L', 'XL', 'XXL']],
    ['S', ['S', 'M', 'L', 'XL', 'XXL']],
    ['M', ['M', 'L', 'XL', 'XXL']],
    ['L', ['L', 'XL', 'XXL']],
    ['XL', ['XL', 'XXL']],
    ['XXL', ['XXL']],
  ] as const)(
    'with the minimum at %s shows %j',
    (minimum: VenueCapacityCategory, shown: readonly string[]) => {
      const filter = on(minimum);

      expect(visibleCapacities(filter)).toEqual(shown);
      for (const category of VENUE_CAPACITY_ORDER) {
        expect(isCapacityVisible(category, filter)).toBe(
          shown.includes(category),
        );
      }
    },
  );

  it('shows a category equal to the minimum and hides the one below it', () => {
    expect(isCapacityVisible('L', on('L'))).toBe(true);
    expect(isCapacityVisible('M', on('L'))).toBe(false);
    expect(isCapacityVisible('XL', on('L'))).toBe(true);
  });

  it('leaves UNKNOWN and null out unless asked to include them', () => {
    expect(visibleCapacities(on('L'))).not.toContain('UNKNOWN');
    expect(isCapacityVisible('UNKNOWN', on('L'))).toBe(false);
    expect(isCapacityVisible(null, on('L'))).toBe(false);
    expect(isCapacityVisible('huge', on('L'))).toBe(false);

    expect(visibleCapacities(on('L', true))).toEqual([
      'L',
      'XL',
      'XXL',
      'UNKNOWN',
    ]);
    expect(isCapacityVisible('UNKNOWN', on('L', true))).toBe(true);
    expect(isCapacityVisible(null, on('L', true))).toBe(true);
    // Including unknown venues never lets a small known one through.
    expect(isCapacityVisible('M', on('L', true))).toBe(false);
  });

  it('is off by default, at L once turned on', () => {
    expect(DEFAULT_VENUE_CAPACITY_FILTER).toEqual({
      enabled: false,
      minimumCapacity: 'L',
      includeUnknownCapacity: false,
    });
  });

  it('reads a stored flag and refuses anything else', () => {
    expect(
      parseVenueCapacityFilter({
        enabled: true,
        minimumCapacity: 'XL',
        includeUnknownCapacity: true,
        note: 'ignored',
      }),
    ).toEqual({
      enabled: true,
      minimumCapacity: 'XL',
      includeUnknownCapacity: true,
    });
    expect(parseVenueCapacityFilter(null)).toBeNull();
    expect(parseVenueCapacityFilter('on')).toBeNull();
    expect(
      parseVenueCapacityFilter({
        enabled: true,
        minimumCapacity: 'UNKNOWN',
        includeUnknownCapacity: false,
      }),
    ).toBeNull();
    expect(
      parseVenueCapacityFilter({
        enabled: 'true',
        minimumCapacity: 'L',
        includeUnknownCapacity: false,
      }),
    ).toBeNull();
    expect(
      parseVenueCapacityFilter({ enabled: true, minimumCapacity: 'L' }),
    ).toBeNull();
  });
});
