import { describe, expect, it } from '@jest/globals';
import {
  buildVenueFeatureCaption,
  featureCandidates,
  FeatureVenue,
  parseVenueFeatureSchedule,
  venueFeatureKey,
  venueFeatureMentions,
} from './instagram-venue-feature-rules';

function venue(
  overrides: Partial<FeatureVenue> & Pick<FeatureVenue, 'id'>,
): FeatureVenue {
  return {
    name: `Venue ${overrides.id}`,
    address: 'Žorža Klemensoa 29g',
    venueType: 'bar',
    group: 'bars',
    pictureUrl: `https://img.tulum-app.com/venues/${overrides.id}.webp`,
    instagramHandle: null,
    followers: 0,
    ...overrides,
  };
}

describe('venue feature rules', () => {
  it('goes out three days a week unless the schedule says otherwise', () => {
    expect([...parseVenueFeatureSchedule(undefined).weekdays].sort()).toEqual([
      0, 2, 4,
    ]);
    expect(parseVenueFeatureSchedule('mon, fri, someday')).toEqual({
      weekdays: new Set([1, 5]),
      invalid: ['someday'],
    });
    expect(parseVenueFeatureSchedule('off').weekdays.size).toBe(0);
  });

  it('knows a venue by its handle, else by its row', () => {
    expect(
      venueFeatureKey(venue({ id: 'v1', instagramHandle: 'KPTM.bar' })),
    ).toBe('venue:ig:kptm.bar');
    expect(venueFeatureKey(venue({ id: 'v1' }))).toBe('venue:id:v1');
  });

  it('puts the most followed first, and never a venue featured before', () => {
    const candidates = featureCandidates(
      [
        venue({ id: 'small', followers: 10 }),
        venue({ id: 'done', instagramHandle: 'done', followers: 9_000 }),
        venue({ id: 'big', instagramHandle: 'big', followers: 5_000 }),
        // A second row of a venue: the same handle counts once.
        venue({ id: 'big-again', instagramHandle: 'BIG', followers: 4_000 }),
        venue({ id: 'a', name: 'A bar' }),
      ],
      new Set(['venue:ig:done']),
    );

    expect(candidates.map((candidate) => candidate.id)).toEqual([
      'big',
      'small',
      'a',
    ]);
  });

  it('writes a caption without dates: the venue, its kind in the words people search for, one ask, four hashtags', () => {
    const kptm = venue({ id: 'v1', name: 'KPTM', instagramHandle: 'kptm.bar' });

    const plain = buildVenueFeatureCaption(
      kptm,
      'Bars',
      '2026-12-31',
      'en',
      false,
    );
    expect(plain.split('\n\n')).toEqual([
      // No emoji in front of the first line.
      'Meet KPTM',
      'Bars in Belgrade, Žorža Klemensoa 29g',
      "On Tulum you'll find every event here, see who's going and meet the people at the same party.",
      'Been here? Tell us what to order 👇',
      expect.stringMatching(/^#belgrade #tulumapp #belgradebars #\S+$/),
    ]);
    expect(plain).not.toContain('@');
    expect(plain).not.toMatch(
      /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b|\d{1,2}:\d{2}/,
    );
    // Typed, not typeset: a straight apostrophe.
    expect(plain).not.toMatch(/[\u2018\u2019]/);

    expect(
      buildVenueFeatureCaption(kptm, 'Barovi', '2026-12-31', 'sr', true),
    ).toMatch(/^Upoznaj KPTM \(@kptm\.bar\)\n\nBarovi u Beogradu, /);
    expect(venueFeatureMentions(undefined)).toBe(false);
    expect(venueFeatureMentions('on')).toBe(true);
  });
});
