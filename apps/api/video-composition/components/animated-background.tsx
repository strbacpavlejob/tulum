import {
  AbsoluteFill,
  random,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { VideoTemplate } from '../../src/social-videos/video-props';
import { LOOKS } from '../theme';

/*
 * The frame's moving base: the template's gradient, three soft glows that
 * drift across it, light stripes for the pop template and twinkling dots.
 * Gradients only, no blur filters, so a frame stays cheap to draw.
 */

const SPARKS = 28;

export const AnimatedBackground = ({
  template,
}: {
  template: VideoTemplate;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const look = LOOKS[template];
  const t = frame / fps;

  const glows = look.glows
    .map((color, i) => {
      const x = 50 + 38 * Math.sin(t * (0.21 + i * 0.07) + i * 2.1);
      const y = 50 + 40 * Math.cos(t * (0.17 + i * 0.05) + i * 1.3);
      return `radial-gradient(circle at ${x}% ${y}%, ${withAlpha(color, 0.5)} 0%, transparent 42%)`;
    })
    .join(', ');

  return (
    <AbsoluteFill style={{ background: look.background }}>
      <AbsoluteFill style={{ background: glows }} />
      {look.stripes ? (
        <AbsoluteFill
          style={{
            background:
              'repeating-linear-gradient(120deg, rgba(255,255,255,0.08) 0 70px, transparent 70px 190px)',
            backgroundPosition: `${(t * 45) % 380}px 0`,
          }}
        />
      ) : null}
      {Array.from({ length: SPARKS }, (_, i) => {
        const size = 4 + random(`spark-size-${i}`) * 7;
        const twinkle = Math.max(
          0,
          Math.sin(t * (1.2 + random(`spark-speed-${i}`) * 2) + i * 1.7),
        );
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: `${random(`spark-x-${i}`) * 100}%`,
              top: `${random(`spark-y-${i}`) * 100}%`,
              width: size,
              height: size,
              borderRadius: size,
              background: 'white',
              opacity: 0.12 + 0.55 * twinkle,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/** "#rrggbb" with an alpha, as rgba(). */
export function withAlpha(hex: string, alpha: number): string {
  const value = parseInt(hex.replace('#', ''), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
