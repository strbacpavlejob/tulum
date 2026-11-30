import { type CalculateMetadataFunction, Composition, Folder } from 'remotion';
import {
  SOCIAL_VIDEO_COMPOSITION,
  type SocialVideoProps,
} from '../src/social-videos/video-props';
import { previewProps, STUDIO_PRESETS } from './fixtures';
import './fonts';
import { MascotLoop } from './mascot-loop';
import { SocialVideo } from './social-video';

/* A video's length and size come from its props: the API sets them. */
const calculateMetadata: CalculateMetadataFunction<SocialVideoProps> = ({
  props,
}) => ({
  durationInFrames: props.timeline.totalFrames,
  fps: props.timeline.fps,
  width: props.width,
  height: props.height,
});

const DEFAULT_PROPS = previewProps({
  theme: 'week',
  template: 'night',
  events: 4,
  music: true,
  title: 'This week in Belgrade',
  subtitle: '30 Nov – 6 Dec',
});

export const RemotionRoot = () => (
  <>
    <Composition
      id={SOCIAL_VIDEO_COMPOSITION}
      component={SocialVideo}
      defaultProps={DEFAULT_PROPS}
      calculateMetadata={calculateMetadata}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={DEFAULT_PROPS.timeline.totalFrames}
    />
    <Folder name="Presets">
      {STUDIO_PRESETS.map((preset) => (
        <Composition
          key={preset.id}
          id={preset.id}
          component={SocialVideo}
          defaultProps={preset.props}
          calculateMetadata={calculateMetadata}
          width={1080}
          height={1920}
          fps={30}
          durationInFrames={preset.props.timeline.totalFrames}
        />
      ))}
    </Folder>
    <Folder name="Fixtures">
      <Composition
        id="MascotLoop"
        component={MascotLoop}
        defaultProps={{ mascot: 'mascot-club.webp' }}
        width={512}
        height={512}
        fps={30}
        durationInFrames={60}
      />
    </Folder>
  </>
);
