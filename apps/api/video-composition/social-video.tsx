import {
  linearTiming,
  type TransitionPresentation,
  TransitionSeries,
} from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { wipe } from '@remotion/transitions/wipe';
import { Fragment } from 'react';
import { AbsoluteFill, Easing, useVideoConfig } from 'remotion';
import type {
  SocialVideoProps,
  VideoTemplate,
} from '../src/social-videos/video-props';
import { AnimatedBackground } from './components/animated-background';
import { Soundtrack } from './components/soundtrack';
import { FONT_FAMILY } from './fonts';
import { AskScene } from './scenes/ask-scene';
import { EventScene } from './scenes/event-scene';
import { IntroScene } from './scenes/intro-scene';
import { OutroScene } from './scenes/outro-scene';
import { BASE_WIDTH, WHITE } from './theme';

type Presentation = TransitionPresentation<Record<string, unknown>>;

/* The transitions a template takes turns with. */
const TRANSITIONS: Record<VideoTemplate, () => Presentation[]> = {
  night: () => [
    slide({ direction: 'from-right' }) as Presentation,
    fade() as Presentation,
    slide({ direction: 'from-bottom' }) as Presentation,
  ],
  pop: () => [
    wipe({ direction: 'from-left' }) as Presentation,
    slide({ direction: 'from-right' }) as Presentation,
    wipe({ direction: 'from-top-right' }) as Presentation,
  ],
};

/**
 * The whole video: intro, a scene per event, the card asking to send it on
 * and the outro over a moving background, with half-second (or one-beat)
 * transitions and the soundtrack. Drawn on a 1080-wide frame and scaled to
 * the composition's width.
 */
export const SocialVideo = (props: SocialVideoProps) => {
  const { width, height } = useVideoConfig();
  const scale = width / BASE_WIDTH;
  const { timeline } = props;
  const presentations = TRANSITIONS[props.template]();
  const transition = (i: number) => (
    <TransitionSeries.Transition
      presentation={presentations[i % presentations.length]}
      timing={linearTiming({
        durationInFrames: timeline.transitionFrames,
        easing: Easing.inOut(Easing.cubic),
      })}
    />
  );

  return (
    <AbsoluteFill style={{ fontFamily: FONT_FAMILY, color: WHITE }}>
      <AnimatedBackground template={props.template} />
      <AbsoluteFill
        style={{
          width: BASE_WIDTH,
          height: height / scale,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <TransitionSeries>
          <TransitionSeries.Sequence durationInFrames={timeline.introFrames}>
            <IntroScene
              template={props.template}
              title={props.title}
              subtitle={props.subtitle}
              picks={props.picks}
              mascot={props.introMascot}
            />
          </TransitionSeries.Sequence>
          {props.events.map((event, i) => (
            <Fragment key={event.id}>
              {transition(i)}
              <TransitionSeries.Sequence
                durationInFrames={timeline.sceneFrames[i]}
              >
                <EventScene
                  template={props.template}
                  event={event}
                  index={i}
                  count={props.events.length}
                />
              </TransitionSeries.Sequence>
            </Fragment>
          ))}
          {transition(props.events.length)}
          <TransitionSeries.Sequence durationInFrames={timeline.askFrames}>
            <AskScene template={props.template} ask={props.ask} />
          </TransitionSeries.Sequence>
          {transition(props.events.length + 1)}
          <TransitionSeries.Sequence durationInFrames={timeline.outroFrames}>
            <OutroScene
              template={props.template}
              cta={props.cta}
              link={props.link}
              mascot={props.outroMascot}
            />
          </TransitionSeries.Sequence>
        </TransitionSeries>
      </AbsoluteFill>
      {props.soundtrack ? <Soundtrack track={props.soundtrack} /> : null}
    </AbsoluteFill>
  );
};
