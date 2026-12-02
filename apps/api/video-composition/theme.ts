import {
  BRAND,
  GROUP_COLORS,
  LILAC,
  NIGHT,
  VIOLET,
  WHITE,
} from '../src/instagram-posts/brand';
import type { VideoTemplate } from '../src/social-videos/video-props';

/** The frame the layout is drawn for; other sizes scale it. */
export const BASE_WIDTH = 1080;

/*
 * What Instagram's and TikTok's buttons and captions cover on a 1080×1920
 * frame: the account row at the top, the caption and audio line at the
 * bottom, and the like, comment and share column on the right from about
 * halfway down. Text stays inside; backgrounds and capybaras may not.
 */
export const SAFE = { top: 220, bottom: 440, left: 64, right: 150 };

export interface Look {
  /** The frame's base. */
  background: string;
  /** Colours of the slow glows drifting over it. */
  glows: [string, string, string];
  /** Diagonal light stripes over the base. */
  stripes: boolean;
  /** The pill behind a title's highlighted word, and its text. */
  highlight: string;
  highlightText: string;
  /** Secondary text, such as the venue. */
  soft: string;
  /** The logo sits on a dark tile, as the base would swallow its purple. */
  logoTile: boolean;
}

export const LOOKS: Record<VideoTemplate, Look> = {
  // The Instagram slides' night sky.
  night: {
    background: `linear-gradient(160deg, ${NIGHT} 0%, #2a1170 52%, ${BRAND} 100%)`,
    glows: [BRAND, VIOLET, '#ec4899'],
    stripes: false,
    highlight: VIOLET,
    highlightText: WHITE,
    soft: LILAC,
    logoTile: false,
  },
  // Brighter, for daytime themes.
  pop: {
    background: `linear-gradient(165deg, ${BRAND} 0%, #9b4dff 48%, #ff5fa2 100%)`,
    glows: ['#ffb627', '#ff7a59', '#34d399'],
    stripes: true,
    highlight: WHITE,
    highlightText: BRAND,
    soft: '#f5f0ff',
    logoTile: true,
  },
};

export { BRAND, GROUP_COLORS, NIGHT, WHITE };
