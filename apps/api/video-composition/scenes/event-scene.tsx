import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  VideoEventScene,
  VideoTemplate,
} from '../../src/social-videos/video-props';
import { withAlpha } from '../components/animated-background';
import { Chip, Icon, type IconName } from '../components/brand-marks';
import { Mascot } from '../components/mascot';
import { PopText } from '../components/pop-text';
import { resolveSrc } from '../resolve-src';
import { GROUP_COLORS, LOOKS, SAFE, WHITE } from '../theme';

/* The poster's box: the whole picture fits in it, never cropped. With the
 * title and two info rows under it, the text ends above y 1300, where the
 * capybara's head starts: 510 px tall (mascot-library.ts) with its feet
 * EVENT_MASCOT_BOTTOM px above the frame's edge. */
const POSTER_BOX = { width: 900, height: 600 };
const EVENT_MASCOT_BOTTOM = 100;
const POSTER_TOP = 322;
const BORDER = 10;

/*
 * One event: its group and day, the whole poster on a card over a blur of
 * itself, the title, venue and time, and under them, bottom centre, the
 * venue type's capybara dancing. The card drifts closer slowly; the text
 * springs in after it.
 */
export const EventScene = ({
  template,
  event,
  index,
  count,
}: {
  template: VideoTemplate;
  event: VideoEventScene;
  index: number;
  count: number;
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const look = LOOKS[template];
  const colors = GROUP_COLORS[event.group];
  const poster = fitPoster(event.poster.width, event.poster.height);
  const posterSrc = resolveSrc(event.poster.src);

  const cardIn = spring({ frame, fps, config: { damping: 13, mass: 0.8 } });
  const drift = interpolate(frame, [0, durationInFrames], [0.97, 1.03]);
  const chipsIn = spring({ frame: frame - 4, fps, config: { damping: 14 } });
  const infoIn = spring({ frame: frame - 16, fps, config: { damping: 14 } });
  const titleTop = POSTER_TOP + poster.height + BORDER * 2 + 38;
  const titleSize =
    event.title.length > 44 ? 50 : event.title.length > 26 ? 58 : 66;

  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 22%, ${withAlpha(colors.background, 0.45)} 0%, transparent 55%)`,
        }}
      />
      <Backdrop src={posterSrc} />
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 4,
          left: SAFE.left,
          right: SAFE.left,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          opacity: chipsIn,
          transform: `translateY(${(1 - chipsIn) * -30}px)`,
        }}
      >
        <Chip
          icon={event.group}
          text={event.groupLabel}
          background={colors.background}
          color={colors.text}
          fontSize={36}
        />
        <Chip
          text={`${index + 1}/${count}`}
          background="rgba(255,255,255,0.18)"
          color={WHITE}
          fontSize={32}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          top: POSTER_TOP,
          left: (1080 - poster.width) / 2 - BORDER,
          width: poster.width + BORDER * 2,
          height: poster.height + BORDER * 2,
          border: `${BORDER}px solid ${WHITE}`,
          borderRadius: 40,
          overflow: 'hidden',
          boxShadow: '0 30px 80px rgba(10, 4, 30, 0.55)',
          opacity: Math.min(1, cardIn * 1.5),
          transform: `scale(${(0.82 + 0.18 * cardIn) * drift}) rotate(${(1 - cardIn) * -4}deg)`,
        }}
      >
        <Img
          src={posterSrc}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          top: titleTop,
          left: SAFE.left,
          width: 1080 - SAFE.left - SAFE.right,
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        <PopText
          text={event.title}
          delay={8}
          stagger={2}
          style={{
            fontSize: titleSize,
            fontWeight: 900,
            lineHeight: 1.06,
            color: WHITE,
          }}
        />
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            opacity: infoIn,
            transform: `translateY(${(1 - infoIn) * 30}px)`,
          }}
        >
          <InfoRow icon="pin" text={event.venue} color={look.soft} />
          <InfoRow
            icon="calendar"
            text={`${event.day} · ${event.time}`}
            color={look.soft}
          />
        </div>
      </div>
      <Mascot mascot={event.mascot} bottom={EVENT_MASCOT_BOTTOM} delay={10} />
    </AbsoluteFill>
  );
};

const InfoRow = ({
  icon,
  text,
  color,
}: {
  icon: IconName;
  text: string;
  color: string;
}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 16,
      fontSize: 42,
      fontWeight: 800,
      color,
      lineHeight: 1.15,
    }}
  >
    <Icon name={icon} color={color} size={44} />
    <span
      style={{
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 780,
      }}
    >
      {text}
    </span>
  </div>
);

/* The poster blurred over the whole frame, faint. A small picture scaled
 * up is blurred cheaply. */
const Backdrop = ({ src }: { src: string }) => (
  <AbsoluteFill style={{ opacity: 0.32, overflow: 'hidden' }}>
    <Img
      src={src}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 108,
        height: 192,
        objectFit: 'cover',
        filter: 'blur(4px)',
        transform: 'scale(10)',
        transformOrigin: 'top left',
      }}
    />
  </AbsoluteFill>
);

/* The poster's size inside POSTER_BOX, keeping its proportions. */
function fitPoster(width: number, height: number) {
  const ratio = width > 0 && height > 0 ? width / height : 4 / 3;
  const fitted =
    ratio >= POSTER_BOX.width / POSTER_BOX.height
      ? { width: POSTER_BOX.width, height: POSTER_BOX.width / ratio }
      : { width: POSTER_BOX.height * ratio, height: POSTER_BOX.height };
  return { width: Math.round(fitted.width), height: Math.round(fitted.height) };
}
