import {
  AbsoluteFill,
  random,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  VideoMascot,
  VideoTemplate,
} from '../../src/social-videos/video-props';
import { Chip, Logo } from '../components/brand-marks';
import { Mascot } from '../components/mascot';
import { PopText } from '../components/pop-text';
import { BRAND, LOOKS, SAFE, WHITE } from '../theme';

const HEARTS = 9;

/* The last seconds: the logo, the call to action, the address on a pill,
 * a capybara and hearts floating up. */
export const OutroScene = ({
  template,
  cta,
  link,
  mascot,
}: {
  template: VideoTemplate;
  cta: string;
  link: string;
  mascot: VideoMascot;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const logoIn = spring({ frame, fps, config: { damping: 10, mass: 0.8 } });
  const pulse = 1 + Math.sin((frame / fps) * Math.PI * 2.2) * 0.04;
  const linkIn = spring({ frame: frame - 18, fps, config: { damping: 9 } });

  return (
    <AbsoluteFill>
      {Array.from({ length: HEARTS }, (_, i) => (
        <Heart key={i} index={i} frame={frame} fps={fps} />
      ))}
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 60,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          transform: `scale(${logoIn * pulse})`,
        }}
      >
        <Logo height={230} tile={LOOKS[template].logoTile} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 380,
          left: SAFE.left,
          right: SAFE.left,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 54,
        }}
      >
        <PopText
          text={cta}
          delay={6}
          stagger={3}
          style={{
            fontSize: cta.length > 34 ? 84 : 96,
            fontWeight: 900,
            lineHeight: 1.05,
            color: WHITE,
            justifyContent: 'center',
            textAlign: 'center',
          }}
        />
        <div
          style={{
            transform: `scale(${linkIn}) translateY(${Math.sin((frame / fps) * Math.PI * 2) * 6}px)`,
          }}
        >
          <Chip
            icon="arrow"
            text={link}
            background={template === 'pop' ? WHITE : BRAND}
            color={template === 'pop' ? BRAND : WHITE}
            fontSize={56}
          />
        </div>
      </div>
      <Mascot mascot={mascot} bottom={300} delay={12} />
    </AbsoluteFill>
  );
};

/* A heart drifting up from below, at a place and pace of its own. */
const Heart = ({
  index,
  frame,
  fps,
}: {
  index: number;
  frame: number;
  fps: number;
}) => {
  const speed = 140 + random(`heart-speed-${index}`) * 160;
  const start = random(`heart-start-${index}`) * 1.2;
  const t = frame / fps - start;
  if (t < 0) return null;
  const size = 40 + random(`heart-size-${index}`) * 50;
  const x = 60 + random(`heart-x-${index}`) * 960;
  const y = 1700 - t * speed;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={{
        position: 'absolute',
        left: x + Math.sin(t * 3 + index) * 24,
        top: y,
        opacity: Math.max(0, Math.min(0.85, 1.6 - t * 0.55)),
      }}
    >
      <path
        d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 2.8 4.5 6.5 4.5c2.1 0 3.6 1.2 4.5 2.6.9-1.4 2.4-2.6 4.5-2.6 3.7 0 5.6 3.8 4.1 7.2C19.5 16.4 12 21 12 21Z"
        fill={index % 3 === 0 ? '#ff5fa2' : index % 3 === 1 ? WHITE : '#c4b5fd'}
      />
    </svg>
  );
};
