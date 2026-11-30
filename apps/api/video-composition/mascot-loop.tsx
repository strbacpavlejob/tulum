import {
  AbsoluteFill,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

/*
 * A two-second loop of a still capybara dancing on a transparent
 * background. scripts/prepare-studio.ts renders it as a WebM with alpha and
 * as a GIF, so Studio and the sample show both animated formats without
 * real animations; the real ones are made outside the pipeline.
 */
export type MascotLoopProps = { mascot: string };

export const MascotLoop = ({ mascot }: MascotLoopProps) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const phase = (frame / durationInFrames) * Math.PI * 2;
  const hop = Math.abs(Math.sin(phase * 2)) * 40;
  const squash = 1 - Math.abs(Math.cos(phase * 2)) * 0.06;
  return (
    <AbsoluteFill style={{ backgroundColor: 'transparent' }}>
      <Img
        src={staticFile(`mascots/${mascot}`)}
        style={{
          position: 'absolute',
          left: '8%',
          bottom: 0,
          width: '84%',
          height: '84%',
          objectFit: 'contain',
          transformOrigin: 'bottom center',
          transform: `translateY(${-hop}px) rotate(${Math.sin(phase) * 8}deg) scale(${2 - squash}, ${squash})`,
        }}
      />
    </AbsoluteFill>
  );
};
