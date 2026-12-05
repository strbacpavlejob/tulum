import { describe, expect, it } from '@jest/globals';
import { sceneStarts, videoTimeline } from './video-timeline';

const seconds = (frames: number) => frames / 30;

/* The middle of each transition: where the eye sees the cut. */
function cuts(timeline: ReturnType<typeof videoTimeline>['timeline']) {
  return sceneStarts(timeline)
    .slice(1)
    .map((start) => start + timeline.transitionFrames / 2);
}

describe('videoTimeline', () => {
  it.each([
    [3, 17],
    [4, 20.5],
    [5, 24],
  ])('makes %i events last %f s without a beat', (events, total) => {
    const { timeline, musicStartSeconds } = videoTimeline(events);

    expect(seconds(timeline.totalFrames)).toBe(total);
    expect(timeline).toMatchObject({
      fps: 30,
      introFrames: 60,
      askFrames: 75,
      outroFrames: 90,
      transitionFrames: 15,
    });
    expect(timeline.sceneFrames).toEqual(Array(events).fill(120));
    expect(musicStartSeconds).toBeNull();
  });

  it('adds the scenes up, less the overlapping transitions', () => {
    const { timeline } = videoTimeline(4);
    const starts = sceneStarts(timeline);

    // The intro, four events, the ask card and the outro.
    expect(starts).toEqual([0, 45, 150, 255, 360, 465, 525]);
    expect(starts[6] + timeline.outroFrames).toBe(timeline.totalFrames);
  });

  it.each([
    [120, 4],
    [65, 2],
    [174, 6],
  ])(
    'leaves the ask card on its own for whole beats, about 2 s, at %i BPM',
    (bpm, beats) => {
      const { timeline } = videoTimeline(3, 30, { bpm, firstBeatSeconds: 0 });
      const alone = timeline.askFrames - timeline.transitionFrames;

      // Within a frame: each cut is rounded to its own nearest frame.
      expect(Math.abs(alone - (beats * 60 * 30) / bpm)).toBeLessThanOrEqual(1);
    },
  );

  it.each([
    [120, 3],
    [120, 5],
    [128, 4],
    [140, 5],
    [96, 3],
    [65, 5],
    [174, 4],
  ])('puts every cut on a beat at %i BPM with %i events', (bpm, events) => {
    const beat = { bpm, firstBeatSeconds: 0.25 };
    const { timeline, musicStartSeconds } = videoTimeline(events, 30, beat);
    const beatSeconds = 60 / bpm;

    for (const cut of cuts(timeline)) {
      const trackTime = (musicStartSeconds ?? 0) + cut / 30;
      const beatsIn = (trackTime - beat.firstBeatSeconds) / beatSeconds;
      // Within half a frame of a beat, whatever the rounding to frames.
      expect(
        Math.abs(beatsIn - Math.round(beatsIn)) * beatSeconds,
      ).toBeLessThanOrEqual(1 / 60 + 1e-6);
    }
  });

  it.each([
    [3, 65],
    [3, 120],
    [5, 86],
    [5, 120],
    [5, 145],
  ])('keeps %i events at %i BPM between 15 and 27 seconds', (events, bpm) => {
    const { timeline } = videoTimeline(events, 30, {
      bpm,
      firstBeatSeconds: 0,
    });

    expect(seconds(timeline.totalFrames)).toBeGreaterThanOrEqual(15);
    expect(seconds(timeline.totalFrames)).toBeLessThanOrEqual(27);
  });

  it('takes one beat per transition when a beat is about half a second', () => {
    const { timeline } = videoTimeline(3, 30, {
      bpm: 100,
      firstBeatSeconds: 0,
    });

    expect(timeline.transitionFrames).toBe(18);
  });

  it('starts the music at or after the track part asked for', () => {
    const { musicStartSeconds } = videoTimeline(
      4,
      30,
      { bpm: 120, firstBeatSeconds: 0.1 },
      45,
    );

    expect(musicStartSeconds).toBeGreaterThanOrEqual(45);
    expect(musicStartSeconds).toBeLessThan(45.5);
  });

  it('ignores a tempo it cannot use', () => {
    const { timeline, musicStartSeconds } = videoTimeline(3, 30, {
      bpm: 900,
      firstBeatSeconds: 0,
    });

    expect(seconds(timeline.totalFrames)).toBe(17);
    expect(musicStartSeconds).toBeNull();
  });

  it('refuses a video without events', () => {
    expect(() => videoTimeline(0)).toThrow('at least one event');
  });
});
