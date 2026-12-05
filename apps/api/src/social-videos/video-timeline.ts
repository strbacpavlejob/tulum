import type { VideoTimeline } from './video-props';

/*
 * How long each part of a video lasts. Without a beat: a 2 s intro, 4 s per
 * event, a 2.5 s card asking to send the video on, a 3 s outro and
 * half-second transitions, which overlap the scenes on both sides, so 3
 * events make 17 s, 4 make 20.5 s and 5 make 24 s. With the soundtrack's
 * tempo, the cuts (the middle of each transition) land on beats and the
 * track starts so that the first cut does too.
 */

export const DEFAULT_FPS = 30;

const INTRO_SECONDS = 2;
const SCENE_SECONDS = 4;
const ASK_SECONDS = 2.5;
const OUTRO_SECONDS = 3;
const TRANSITION_SECONDS = 0.5;

/* From one cut to the next, a scene is on its own for about this long; a
 * beat-matched scene takes the nearest whole number of beats. */
const STRIDE_SECONDS = 3.6;
const STRIDE_LIMITS = { min: 2.6, max: 4.6 };

/* The ask card is on its own for about this long: time to read it. */
const ASK_STRIDE_SECONDS = 2;
const ASK_STRIDE_LIMITS = { min: 1.6, max: 2.6 };

/* What a beat-matched video aims to last, as the plain one does. */
const VIDEO_SECONDS = { min: 15, max: 27 };

/* A transition takes one beat when a beat is about this long. */
const BEAT_TRANSITION_LIMITS = { min: 0.33, max: 0.7 };

export interface Beat {
  bpm: number;
  /** When the track's first beat falls, in seconds. */
  firstBeatSeconds: number;
}

export interface TimedVideo {
  timeline: VideoTimeline;
  /**
   * Where in the soundtrack the video starts so that the cuts land on
   * beats, at or after `preferredStartSeconds`; null without a beat.
   */
  musicStartSeconds: number | null;
}

/** The timeline for eventCount events, beat-matched when beat is given. */
export function videoTimeline(
  eventCount: number,
  fps: number = DEFAULT_FPS,
  beat: Beat | null = null,
  preferredStartSeconds = 0,
): TimedVideo {
  if (!Number.isInteger(eventCount) || eventCount < 1) {
    throw new Error(`A video needs at least one event, not ${eventCount}`);
  }
  const frames = (seconds: number) => Math.round(seconds * fps);
  const introFrames = frames(INTRO_SECONDS);
  const outroFrames = frames(OUTRO_SECONDS);

  const beatSeconds = beat && isUsableBeat(beat) ? 60 / beat.bpm : null;
  if (!beatSeconds || !beat) {
    const transitionFrames = frames(TRANSITION_SECONDS);
    const sceneFrames = Array<number>(eventCount).fill(frames(SCENE_SECONDS));
    return {
      timeline: withTotal({
        fps,
        introFrames,
        sceneFrames,
        askFrames: frames(ASK_SECONDS),
        outroFrames,
        transitionFrames,
      }),
      musicStartSeconds: null,
    };
  }

  const transitionSeconds =
    beatSeconds >= BEAT_TRANSITION_LIMITS.min &&
    beatSeconds <= BEAT_TRANSITION_LIMITS.max
      ? beatSeconds
      : TRANSITION_SECONDS;
  // An even number of frames, so that a transition's middle, the cut, is a
  // whole frame.
  const transitionFrames = 2 * Math.round((transitionSeconds * fps) / 2);
  const askStrideSeconds = askBeats(beatSeconds) * beatSeconds;
  const strideSeconds =
    strideBeats(beatSeconds, eventCount, transitionSeconds, askStrideSeconds) *
    beatSeconds;

  // Cut i (0 = intro to the first event) is at the middle of transition i;
  // the last is from the ask card to the outro. Each lands on the frame
  // nearest its beat, so rounding doesn't add up.
  const firstCut = introFrames - transitionFrames / 2;
  const cuts = Array.from({ length: eventCount + 1 }, (_, i) =>
    Math.round(firstCut + i * strideSeconds * fps),
  );
  const outroCut = Math.round(
    firstCut + (eventCount * strideSeconds + askStrideSeconds) * fps,
  );
  // A scene starts when the transition before it starts and ends when the
  // one after it ends: from cut i - T/2 to cut i+1 + T/2.
  const sceneFrames = Array.from(
    { length: eventCount },
    (_, i) => cuts[i + 1] - cuts[i] + transitionFrames,
  );

  return {
    timeline: withTotal({
      fps,
      introFrames,
      sceneFrames,
      askFrames: outroCut - cuts[eventCount] + transitionFrames,
      outroFrames,
      transitionFrames,
    }),
    musicStartSeconds: musicStart(
      beat,
      beatSeconds,
      firstCut / fps,
      preferredStartSeconds,
    ),
  };
}

/** Where scene i (0 = intro, then the events, the ask card and the outro)
 * starts, in frames. */
export function sceneStarts(timeline: VideoTimeline): number[] {
  const lengths = [
    timeline.introFrames,
    ...timeline.sceneFrames,
    timeline.askFrames,
    timeline.outroFrames,
  ];
  const starts: number[] = [];
  let at = 0;
  for (const length of lengths) {
    starts.push(at);
    at += length - timeline.transitionFrames;
  }
  return starts;
}

function withTotal(parts: Omit<VideoTimeline, 'totalFrames'>): VideoTimeline {
  const scenes = parts.sceneFrames.reduce((sum, n) => sum + n, 0);
  const transitions = (parts.sceneFrames.length + 2) * parts.transitionFrames;
  return {
    ...parts,
    totalFrames:
      parts.introFrames +
      scenes +
      parts.askFrames +
      parts.outroFrames -
      transitions,
  };
}

function isUsableBeat(beat: Beat): boolean {
  return (
    Number.isFinite(beat.bpm) &&
    beat.bpm >= 50 &&
    beat.bpm <= 200 &&
    Number.isFinite(beat.firstBeatSeconds) &&
    beat.firstBeatSeconds >= 0
  );
}

/* The beats the ask card is on its own: the whole number nearest
 * ASK_STRIDE_SECONDS within ASK_STRIDE_LIMITS, else the nearest. */
function askBeats(beatSeconds: number): number {
  const nearest = Math.max(1, Math.round(ASK_STRIDE_SECONDS / beatSeconds));
  const fits = (beats: number) =>
    beats * beatSeconds >= ASK_STRIDE_LIMITS.min - 1e-9 &&
    beats * beatSeconds <= ASK_STRIDE_LIMITS.max + 1e-9;
  return [nearest, nearest + 1, nearest - 1].find(fits) ?? nearest;
}

/* The beats from one cut to the next: an even number (half bars) nearest
 * STRIDE_SECONDS, else any number, within STRIDE_LIMITS and, when it can,
 * within what keeps the video between 15 and 27 seconds. On a tie, the
 * shorter. */
function strideBeats(
  beatSeconds: number,
  eventCount: number,
  transitionSeconds: number,
  askStrideSeconds: number,
): number {
  // A video lasts intro + outro - one transition + the ask card's stride +
  // eventCount strides.
  const fixedSeconds =
    INTRO_SECONDS + OUTRO_SECONDS - transitionSeconds + askStrideSeconds;
  const forLength = {
    min: (VIDEO_SECONDS.min - fixedSeconds) / eventCount,
    max: (VIDEO_SECONDS.max - fixedSeconds) / eventCount,
  };
  const within = (limits: { min: number; max: number }) => (beats: number) =>
    beats * beatSeconds >= limits.min - 1e-9 &&
    beats * beatSeconds <= limits.max + 1e-9;
  const nearest = (candidates: number[]) =>
    [...candidates].sort(
      (a, b) =>
        Math.abs(a * beatSeconds - STRIDE_SECONDS) -
          Math.abs(b * beatSeconds - STRIDE_SECONDS) || a - b,
    )[0] as number | undefined;

  const counts = Array.from({ length: 16 }, (_, i) => i + 1);
  const evens = counts.filter((n) => n % 2 === 0);
  const strict = within({
    min: Math.max(STRIDE_LIMITS.min, forLength.min),
    max: Math.min(STRIDE_LIMITS.max, forLength.max),
  });
  const loose = within(STRIDE_LIMITS);
  return (
    nearest(evens.filter(strict)) ??
    nearest(counts.filter(strict)) ??
    nearest(evens.filter(loose)) ??
    nearest(counts.filter(loose)) ??
    Math.max(1, Math.round(STRIDE_SECONDS / beatSeconds))
  );
}

/* The track position at the video's start that puts a beat on the first
 * cut, the earliest at or after preferredStartSeconds. */
function musicStart(
  beat: Beat,
  beatSeconds: number,
  firstCutSeconds: number,
  preferredStartSeconds: number,
): number {
  const preferred = Math.max(0, preferredStartSeconds);
  const beatsToCut = Math.ceil(
    (preferred + firstCutSeconds - beat.firstBeatSeconds) / beatSeconds - 1e-9,
  );
  let start =
    beat.firstBeatSeconds + beatsToCut * beatSeconds - firstCutSeconds;
  while (start < 0) start += beatSeconds;
  return Math.round(start * 1000) / 1000;
}
