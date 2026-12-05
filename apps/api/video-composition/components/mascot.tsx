import { Gif } from '@remotion/gif';
import { Video } from '@remotion/media';
import { Img, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { VideoMascot } from '../../src/social-videos/video-props';
import { resolveSrc } from '../resolve-src';

/*
 * A capybara: a transparent WebM or a GIF that loops, or a still picture
 * that the code makes bounce, breathe and tilt. It springs up from below
 * when its scene starts. Its feet sit `bottom` pixels above the frame's
 * edge, `inset` pixels from its side, or centred.
 */
export const Mascot = ({
  mascot,
  bottom,
  inset = 40,
  delay = 4,
}: {
  mascot: VideoMascot;
  bottom: number;
  inset?: number;
  delay?: number;
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const enter = spring({
    frame: frame - delay,
    fps,
    config: { damping: 11, mass: 0.7, stiffness: 120 },
  });
  const t = Math.max(0, frame - delay) / fps;
  const still = mascot.format === 'still';
  const bob = Math.sin(t * Math.PI * 1.8) * (still ? 14 : 6);
  const tilt = still ? Math.sin(t * Math.PI * 0.9) * 3.5 : 0;
  const breathe = still ? Math.sin(t * Math.PI * 2.8) * 0.025 : 0;
  const rise = (1 - enter) * mascot.height * 1.05;

  const src = resolveSrc(mascot.src);
  const size = { height: mascot.height, width: mascot.height };
  const side =
    mascot.placement === 'center'
      ? { left: (width - mascot.height) / 2 }
      : { [mascot.placement]: inset };
  return (
    <div
      style={{
        position: 'absolute',
        bottom,
        ...side,
        ...size,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        transformOrigin: 'bottom center',
        transform: `translateY(${rise - bob}px) rotate(${tilt}deg) scale(${1 - breathe}, ${1 + breathe})`,
      }}
    >
      {mascot.format === 'webm' ? (
        <Video
          src={src}
          loop
          muted
          objectFit="contain"
          style={size}
          fallbackOffthreadVideoProps={{ transparent: true }}
        />
      ) : mascot.format === 'gif' ? (
        <Gif src={src} {...size} fit="contain" loopBehavior="loop" />
      ) : (
        <Img
          src={src}
          style={{ height: '100%', width: '100%', objectFit: 'contain' }}
        />
      )}
    </div>
  );
};
