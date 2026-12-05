import type { CSSProperties } from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';

/*
 * Text that springs in word by word. The last word can sit on a coloured
 * pill, like the slides' highlighted words.
 */
export const PopText = ({
  text,
  delay = 0,
  stagger = 3,
  style,
  highlight,
}: {
  text: string;
  /** Frames before the first word; below 0, the first words are already
   * in on the scene's first frame. */
  delay?: number;
  /** Frames between words. */
  stagger?: number;
  style?: CSSProperties;
  highlight?: { background: string; color: string };
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(/\s+/).filter(Boolean);
  const fontSize = Number(style?.fontSize ?? 64);

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: '0.28em',
        rowGap: '0.08em',
        ...style,
      }}
    >
      {words.map((word, i) => {
        const progress = spring({
          frame: frame - delay - i * stagger,
          fps,
          config: { damping: 13, mass: 0.6, stiffness: 140 },
        });
        const highlighted = highlight && i === words.length - 1;
        return (
          <span
            key={`${i}-${word}`}
            style={{
              display: 'inline-block',
              opacity: Math.min(1, progress * 1.4),
              transform: `translateY(${(1 - progress) * 0.6 * fontSize}px) scale(${0.7 + 0.3 * progress})`,
              transformOrigin: 'bottom left',
              ...(highlighted
                ? {
                    background: highlight.background,
                    color: highlight.color,
                    padding: '0.02em 0.24em 0.08em',
                    borderRadius: '0.36em',
                  }
                : null),
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};
