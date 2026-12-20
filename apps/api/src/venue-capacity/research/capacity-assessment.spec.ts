import { describe, expect, it } from '@jest/globals';
import { assessCapacity, CapacityEvidence } from './capacity-assessment';

let ids = 0;
const item = (
  source: CapacityEvidence['source'],
  min: number,
  max = min,
  more: Partial<CapacityEvidence> = {},
): CapacityEvidence => ({
  id: `e${++ids}`,
  source,
  kind: source === 'visual' ? 'estimate' : 'capacity',
  strength: 'stated',
  min,
  max,
  url: `https://${source}.example/${ids}`,
  summary: `${source} says ${min}-${max}`,
  origin: source === 'visual' ? 'curated' : 'automatic',
  ...more,
});

const withEvents = { hasUpcomingEvents: true };

describe('assessCapacity', () => {
  it('takes an official capacity as verified, HIGH', () => {
    const result = assessCapacity([item('official', 1200)], withEvents);

    expect(result).toMatchObject({
      category: 'XXL',
      verified: 1200,
      estimateMin: 1200,
      estimateMax: 1200,
      confidence: 'HIGH',
      status: 'estimated',
    });
  });

  it('takes the largest hall a venue documents, without calling it a conflict', () => {
    const result = assessCapacity(
      [item('official', 4000), item('official', 300)],
      withEvents,
    );

    expect(result).toMatchObject({ verified: 4000, category: 'XXL' });
    expect(result.reviewReasons).toEqual([]);
  });

  it('makes two agreeing indirect sources MEDIUM', () => {
    const result = assessCapacity(
      [item('visual', 300, 450), item('article', 350, 400)],
      withEvents,
    );

    expect(result).toMatchObject({
      category: 'L',
      estimateMin: 300,
      estimateMax: 450,
      confidence: 'MEDIUM',
      verified: null,
    });
  });

  it('counts two reviews on one listing as one source', () => {
    const listing = 'https://maps.google.com/?cid=1';
    const result = assessCapacity(
      [
        item('review', 700, 700, { url: listing }),
        item('review', 800, 800, { url: listing }),
      ],
      withEvents,
    );

    expect(result.confidence).toBe('LOW');
  });

  it('classifies a range across categories by its lowest supported one', () => {
    const result = assessCapacity([item('visual', 250, 450)], withEvents);

    expect(result).toMatchObject({ category: 'M', confidence: 'LOW' });
  });

  it('sends a LOW classification next to the L threshold to review', () => {
    const result = assessCapacity([item('visual', 250, 450)], withEvents);

    expect(result.status).toBe('needs_review');
    expect(result.reviewReasons).toEqual([
      'LOW confidence next to the L threshold',
    ]);
  });

  it('leaves a LOW classification far from the threshold as estimated', () => {
    const result = assessCapacity([item('visual', 20, 40)], withEvents);

    expect(result).toMatchObject({ category: 'XS', status: 'estimated' });
  });

  it('sends disagreeing sources to review, keeping the lowest supported range', () => {
    const result = assessCapacity(
      [item('review', 100), item('article', 1000)],
      withEvents,
    );

    expect(result.status).toBe('needs_review');
    expect(result.reviewReasons[0]).toMatch(/^sources disagree/);
    expect(result).toMatchObject({ category: 'S', confidence: 'LOW' });
  });

  it("doesn't call seated and standing figures a disagreement", () => {
    const result = assessCapacity(
      [
        item('review', 150, 150, { kind: 'seated' }),
        item('article', 900, 900, { kind: 'standing' }),
      ],
      { hasUpcomingEvents: false },
    );

    expect(result.reviewReasons).toEqual([]);
  });

  it('reads lower bounds as "at least", LOW', () => {
    const result = assessCapacity(
      [item('official', 100, 100, { strength: 'implied' })],
      withEvents,
    );

    expect(result).toMatchObject({
      category: 'S',
      estimateMin: 100,
      estimateMax: null,
      verified: null,
      confidence: 'LOW',
    });
  });

  it("lets a stated lower bound raise a range's floor, but not a crowd", () => {
    const raised = assessCapacity(
      [
        item('visual', 200, 500),
        item('official', 320, 320, { strength: 'implied' }),
      ],
      { hasUpcomingEvents: false },
    );
    const crowd = assessCapacity(
      [
        item('visual', 200, 500),
        item('listing', 3000, 3000, {
          kind: 'attendance',
          strength: 'implied',
        }),
      ],
      { hasUpcomingEvents: false },
    );

    expect(raised).toMatchObject({ estimateMin: 320, category: 'L' });
    expect(crowd).toMatchObject({ estimateMin: 200, category: 'M' });
  });

  it('flags a lower bound above the estimate instead of squeezing the range', () => {
    const result = assessCapacity(
      [
        item('visual', 150, 250),
        item('official', 300, 300, { strength: 'implied' }),
      ],
      { hasUpcomingEvents: false },
    );

    expect(result).toMatchObject({
      estimateMin: 150,
      estimateMax: 250,
      category: 'M',
      status: 'needs_review',
    });
    expect(result.reviewReasons).toEqual([
      'a lower bound (300) is above the estimate (150-250)',
    ]);
  });

  it('says UNKNOWN without evidence, and asks for research when events are on', () => {
    const quiet = assessCapacity([], { hasUpcomingEvents: false });
    const busy = assessCapacity([], withEvents);

    expect(quiet).toMatchObject({
      category: 'UNKNOWN',
      confidence: 'UNKNOWN',
      status: 'estimated',
      notes: 'No capacity evidence found.',
    });
    expect(busy.status).toBe('needs_review');
  });

  it("keeps reasons found before, and a researcher's notes", () => {
    const result = assessCapacity([item('official', 500)], {
      hasUpcomingEvents: true,
      reviewReasons: ['shares a Google place with Hype'],
      notes: 'Official site: 500 standing.',
    });

    expect(result.status).toBe('needs_review');
    expect(result.reviewReasons).toEqual(['shares a Google place with Hype']);
    expect(result.notes).toBe('Official site: 500 standing.');
  });
});
