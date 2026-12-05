import type {
  MascotFormat,
  SocialVideoProps,
  VideoEventScene,
  VideoMascot,
  VideoTemplate,
  VideoTheme,
} from '../src/social-videos/video-props';
import { videoTimeline } from '../src/social-videos/video-timeline';

/*
 * Made-up events and generated assets for Remotion Studio and the sample
 * render: posters, a 120 BPM beat and two looping capybaras made by
 * scripts/prepare-studio.ts into public/fixtures, plus the bundled dances
 * preparePublicDir copies into public/mascots/dances. No real event or venue.
 */

const STILL = (type: string): VideoMascot => ({
  src: `mascots/mascot-${type}.webp`,
  format: 'still',
  height: 510,
  placement: 'center',
});

const DANCE = (id: string): VideoMascot => ({
  src: `mascots/dances/${id}.webm`,
  format: 'webm',
  height: 510,
  placement: 'center',
});

/* A dance per fixture event's venue type. */
const VENUE_DANCES: Record<string, string> = {
  club: 'robot',
  tavern: 'chicken-dance',
  cafe: 'heart-hands',
  event_venue: 'headbang',
  bar: 'macarena',
};

const ANIMATED: Record<Exclude<MascotFormat, 'still'>, VideoMascot> = {
  webm: {
    src: 'fixtures/mascots/club-dance.webm',
    format: 'webm',
    height: 510,
    placement: 'center',
  },
  gif: {
    src: 'fixtures/mascots/intro-wave.gif',
    format: 'gif',
    height: 520,
    placement: 'right',
  },
};

const EVENTS: VideoEventScene[] = [
  {
    id: 'fixture-1',
    title: 'Warehouse Techno Night',
    venue: 'Hangar 011',
    venueType: 'club',
    group: 'clubs',
    groupLabel: 'Clubs & nightlife',
    day: 'Fri 4 Dec',
    time: '23:00',
    poster: { src: 'fixtures/poster-1.jpg', width: 1000, height: 750 },
    mascot: STILL('club'),
  },
  {
    id: 'fixture-2',
    title: 'Džez veče: Lada i kvartet',
    venue: 'Kafana Sloboda',
    venueType: 'tavern',
    group: 'taverns',
    groupLabel: 'Taverns',
    day: 'Thu 3 Dec',
    time: '21:00',
    poster: { src: 'fixtures/poster-2.jpg', width: 800, height: 1000 },
    mascot: STILL('tavern'),
  },
  {
    id: 'fixture-3',
    title: 'Брунч у башти',
    venue: 'Café Doručak',
    venueType: 'cafe',
    group: 'food',
    groupLabel: 'Restaurants & cafés',
    day: 'Sat 5 Dec',
    time: '11:00',
    poster: { src: 'fixtures/poster-3.jpg', width: 1080, height: 1080 },
    mascot: STILL('cafe'),
  },
  {
    id: 'fixture-4',
    title: 'Indie Rock Live: The Neon Owls and friends',
    venue: 'Dom Kulture Stage',
    venueType: 'event_venue',
    group: 'culture',
    groupLabel: 'Concerts & culture',
    day: 'Sat 5 Dec',
    time: '20:00',
    poster: { src: 'fixtures/poster-4.jpg', width: 1200, height: 675 },
    mascot: STILL('event-venue'),
  },
  {
    id: 'fixture-5',
    title: 'Friday Cocktails & Vinyl',
    venue: 'Bar Kod Žike',
    venueType: 'bar',
    group: 'bars',
    groupLabel: 'Bars',
    day: 'Fri 4 Dec',
    time: '20:00',
    poster: { src: 'fixtures/poster-5.jpg', width: 500, height: 375 },
    mascot: STILL('bar'),
  },
];

/** The fixture beat's tempo and its first beat. */
const BEAT = { bpm: 120, firstBeatSeconds: 0.25 };

export interface PreviewOptions {
  theme: VideoTheme;
  template: VideoTemplate;
  events: number;
  /** Which capybaras move by themselves ("dance": the bundled dances). */
  animated?: {
    events?: 'webm' | 'gif' | 'dance';
    intro?: 'webm' | 'gif' | 'dance';
  };
  music?: boolean;
  title: string;
  subtitle: string;
  /** The ask card's words, as reelAsk gives them without the emoji. */
  ask?: string;
  cta?: string;
}

/** Props for a preview: fixture events, assets and timeline. */
export function previewProps(options: PreviewOptions): SocialVideoProps {
  const animated = options.animated?.events;
  const events = EVENTS.slice(0, options.events).map((event, i) =>
    animated === 'dance'
      ? { ...event, mascot: DANCE(VENUE_DANCES[event.venueType]) }
      : animated && i % 2 === 0
        ? { ...event, mascot: ANIMATED[animated] }
        : event,
  );
  const { timeline, musicStartSeconds } = videoTimeline(
    events.length,
    30,
    options.music ? BEAT : null,
  );
  return {
    width: 1080,
    height: 1920,
    template: options.template,
    theme: options.theme,
    title: options.title,
    subtitle: options.subtitle,
    picks: `${events.length} picks`,
    ask: options.ask ?? 'SEND THIS TO WHOEVER PLANS YOUR WEEKEND',
    cta: options.cta ?? 'Find events. Meet new people.',
    link: 'tulum-app.com',
    introMascot:
      options.animated?.intro === 'dance'
        ? { ...DANCE('hand-wave'), height: 560, placement: 'right' }
        : options.animated?.intro
          ? {
              ...ANIMATED[options.animated.intro],
              height: 560,
              placement: 'right',
            }
          : { ...STILL('week'), height: 560, placement: 'right' },
    outroMascot:
      options.animated?.intro === 'dance'
        ? { ...DANCE('heart-hands'), height: 520, placement: 'center' }
        : { ...STILL('app'), height: 520, placement: 'center' },
    events,
    soundtrack: options.music
      ? {
          src: 'fixtures/beat-120.wav',
          startAtSeconds: musicStartSeconds ?? 0,
          volume: 0.8,
          fadeInSeconds: 0.4,
          fadeOutSeconds: 1,
          loop: true,
        }
      : null,
    timeline,
  };
}

/** The compositions Studio lists under "Presets". */
export const STUDIO_PRESETS: { id: string; props: SocialVideoProps }[] = [
  {
    id: 'week-5-dances-music',
    props: previewProps({
      theme: 'week',
      template: 'night',
      events: 5,
      animated: { events: 'dance', intro: 'dance' },
      music: true,
      title: 'This week in Belgrade',
      subtitle: '30 Nov – 6 Dec',
    }),
  },
  {
    id: 'week-5-still-music',
    props: previewProps({
      theme: 'week',
      template: 'night',
      events: 5,
      music: true,
      title: 'This week in Belgrade',
      subtitle: '30 Nov – 6 Dec',
    }),
  },
  {
    id: 'clubs-4-webm',
    props: previewProps({
      theme: 'clubs',
      template: 'night',
      events: 4,
      animated: { events: 'webm', intro: 'webm' },
      music: true,
      title: 'Where to dance this weekend',
      subtitle: '4 – 6 Dec',
      ask: 'SEND THIS TO THE FRIEND WHO NEVER LEAVES BEFORE 5',
    }),
  },
  {
    id: 'food-3-gif-silent',
    props: previewProps({
      theme: 'food',
      template: 'pop',
      events: 3,
      animated: { events: 'gif', intro: 'gif' },
      title: 'Looking for your next date spot?',
      subtitle: '2 – 6 Dec',
      ask: 'SEND THIS TO YOUR NEXT DATE',
      cta: 'Join an event. Meet who is there.',
    }),
  },
  {
    id: 'tonight-5-pop',
    props: previewProps({
      theme: 'tonight',
      template: 'pop',
      events: 5,
      music: true,
      title: 'Where to go tonight',
      subtitle: 'Saturday 5 Dec',
      ask: "SEND THIS TO WHOEVER YOU'RE GOING OUT WITH TONIGHT",
    }),
  },
];
