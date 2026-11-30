import { Audio } from '@remotion/media';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { VideoSoundtrack } from '../../src/social-videos/video-props';
import { resolveSrc } from '../resolve-src';

/*
 * The video's music: from the point that lines its beats up with the cuts,
 * at the track's normalised volume, faded in and out.
 */
export const Soundtrack = ({ track }: { track: VideoSoundtrack }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const fadeIn = Math.max(1, Math.round(track.fadeInSeconds * fps));
  const fadeOut = Math.max(1, Math.round(track.fadeOutSeconds * fps));
  const volume =
    track.volume *
    Math.min(
      interpolate(frame, [0, fadeIn], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      }),
      interpolate(
        frame,
        [durationInFrames - fadeOut, durationInFrames - 1],
        [1, 0],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
      ),
    );

  return (
    <Audio
      src={resolveSrc(track.src)}
      trimBefore={Math.round(track.startAtSeconds * fps)}
      volume={volume}
      loop={track.loop}
    />
  );
};
