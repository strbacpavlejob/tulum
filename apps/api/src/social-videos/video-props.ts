import type {
  EventGroup,
  VenueType,
} from '../instagram-posts/instagram-post-rules';

/*
 * The input props of the video composition (apps/api/video-composition).
 * The API builds them and the Remotion bundle draws them, so this file is
 * bundled for the browser too: it imports nothing but types.
 */

/** The composition's id in apps/api/video-composition/root.tsx. */
export const SOCIAL_VIDEO_COMPOSITION = 'SocialVideo';

/** A day's video, see DEFAULT_VIDEO_SCHEDULE in social-video-rules.ts. */
export type VideoTheme =
  | 'week'
  | 'culture'
  | 'food'
  | 'bars'
  | 'clubs'
  | 'tonight';

/** The video's look: colours, background and transitions. */
export type VideoTemplate = 'night' | 'pop';

export type MascotFormat = 'webm' | 'gif' | 'still';

/** Where along the frame's bottom a capybara stands. */
export type MascotPlacement = 'left' | 'right' | 'center';

/*
 * Every src is either a path in the bundle's public folder ("media/…",
 * "mascots/…", "fixtures/…"), which the composition passes to staticFile(),
 * or an absolute URL.
 */

export type VideoMascot = {
  src: string;
  format: MascotFormat;
  /** Its height on a 1080-wide frame, in pixels. */
  height: number;
  placement: MascotPlacement;
};

export type VideoPoster = {
  src: string;
  width: number;
  height: number;
};

export type VideoEventScene = {
  id: string;
  title: string;
  venue: string;
  venueType: VenueType;
  group: EventGroup;
  groupLabel: string;
  /** "Fri 4 Dec", or "Tonight" in the tonight video. */
  day: string;
  /** "22:00" */
  time: string;
  poster: VideoPoster;
  mascot: VideoMascot;
};

export type VideoSoundtrack = {
  src: string;
  /** Where in the track the video starts, in seconds. */
  startAtSeconds: number;
  /** 0 to 1, from the track's loudness. */
  volume: number;
  fadeInSeconds: number;
  fadeOutSeconds: number;
  /** The track is shorter than the video from startAtSeconds. */
  loop: boolean;
};

/** Frame counts; a transition overlaps the end of one scene and the start of the next. */
export type VideoTimeline = {
  fps: number;
  introFrames: number;
  /** One per event, so that each cut can land on a beat. */
  sceneFrames: number[];
  /** The card asking to send the video on, before the outro. */
  askFrames: number;
  outroFrames: number;
  transitionFrames: number;
  totalFrames: number;
};

export type SocialVideoProps = {
  width: number;
  height: number;
  template: VideoTemplate;
  theme: VideoTheme;
  /** The intro's title, e.g. "Where to go tonight". */
  title: string;
  /** Under the title: the days the video covers, e.g. "30 Nov – 6 Dec". */
  subtitle: string;
  /** How many events it shows, on the intro's pill: "5 picks". */
  picks: string;
  /** The card before the outro: the caption's first line, which asks to
   * send the video to someone or save it ("SEND THIS TO …"). */
  ask: string;
  /** The outro's call to action. */
  cta: string;
  /** The outro's address, "tulum-app.com". */
  link: string;
  introMascot: VideoMascot;
  outroMascot: VideoMascot;
  events: VideoEventScene[];
  soundtrack: VideoSoundtrack | null;
  timeline: VideoTimeline;
};
