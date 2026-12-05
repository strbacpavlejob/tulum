import {
  AbsoluteFill,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { VideoTemplate } from '../../src/social-videos/video-props';
import { Icon } from '../components/brand-marks';
import { PopText } from '../components/pop-text';
import { BRAND, SAFE, WHITE } from '../theme';

/* The card before the outro: the caption's first line, which asks to send
 * the video to someone the viewer can picture (or to save it), under the
 * paper plane of Instagram's share button flying in. Sends bring a reel to
 * people who don't follow the account, and the skills put this ask at the
 * end, on screen, with a beat of its own. */
export const AskScene = ({
  template,
  ask,
}: {
  template: VideoTemplate;
  ask: string;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const planeIn = spring({ frame: frame - 2, fps, config: { damping: 12 } });
  const drift = Math.sin((frame / fps) * Math.PI * 1.6) * 10;
  const disc = template === 'pop' ? WHITE : BRAND;

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 140,
          left: SAFE.left,
          right: SAFE.left,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 64,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 200,
            height: 200,
            borderRadius: 100,
            backgroundColor: disc,
            boxShadow: `0 0 90px ${disc}aa`,
            opacity: Math.min(1, planeIn * 1.5),
            transform: `translate(${(1 - planeIn) * -280}px, ${(1 - planeIn) * 280 + drift}px) rotate(${(1 - planeIn) * -35}deg) scale(${0.6 + 0.4 * planeIn})`,
          }}
        >
          <Icon
            name="send"
            color={template === 'pop' ? BRAND : WHITE}
            size={108}
          />
        </div>
        <PopText
          text={ask}
          delay={6}
          stagger={1}
          style={{
            fontSize: ask.length > 40 ? 84 : 96,
            fontWeight: 900,
            lineHeight: 1.05,
            color: WHITE,
            justifyContent: 'center',
            textAlign: 'center',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
