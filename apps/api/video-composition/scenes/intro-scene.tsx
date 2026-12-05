import {
  AbsoluteFill,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  VideoMascot,
  VideoTemplate,
} from '../../src/social-videos/video-props';
import { Brand, Chip } from '../components/brand-marks';
import { Mascot } from '../components/mascot';
import { PopText } from '../components/pop-text';
import { BRAND, LOOKS, SAFE, WHITE } from '../theme';

/* The first two seconds: the brand, the day's title with its last word on
 * a pill, the days it covers and how many events, and a capybara springing
 * up. The title is already on the first frame, its last words still
 * springing in: a reel's first frame is its hook, read before anyone
 * unmutes. */
export const IntroScene = ({
  template,
  title,
  subtitle,
  picks,
  mascot,
}: {
  template: VideoTemplate;
  title: string;
  subtitle: string;
  picks: string;
  mascot: VideoMascot;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const look = LOOKS[template];
  const brandIn = spring({ frame, fps, config: { damping: 14 } });
  const chipIn = spring({ frame: frame - 14, fps, config: { damping: 12 } });
  const fontSize = title.length > 30 ? 100 : title.length > 20 ? 112 : 128;

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 10,
          left: SAFE.left,
          opacity: brandIn,
          transform: `translateY(${(1 - brandIn) * -40}px)`,
        }}
      >
        <Brand size={54} tile={look.logoTile} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 470,
          left: SAFE.left,
          width: 1080 - SAFE.left * 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 44,
        }}
      >
        <PopText
          text={title}
          delay={-10}
          stagger={2}
          style={{
            fontSize,
            fontWeight: 900,
            lineHeight: 1.02,
            letterSpacing: -1,
            color: WHITE,
          }}
          highlight={{ background: look.highlight, color: look.highlightText }}
        />
        <div
          style={{
            display: 'flex',
            gap: 18,
            flexWrap: 'wrap',
            opacity: chipIn,
            transform: `translateY(${(1 - chipIn) * 50}px)`,
          }}
        >
          <Chip
            icon="calendar"
            text={subtitle}
            background="rgba(255,255,255,0.16)"
            color={WHITE}
            fontSize={40}
          />
          <Chip
            icon="arrow"
            text={picks}
            background={template === 'pop' ? WHITE : BRAND}
            color={template === 'pop' ? BRAND : WHITE}
            fontSize={40}
          />
        </div>
      </div>
      <Mascot mascot={mascot} bottom={300} delay={8} />
    </AbsoluteFill>
  );
};
