import {
  Heart,
  MapPin,
  MapPinCheckInside,
  MessageCircle,
  PartyPopper,
  type LucideIcon,
} from "lucide-react-native";
import type { ImageSource } from "expo-image";
import type { DimensionValue } from "react-native";

/** The welcome screen's colours: the same in both themes. */
export const WELCOME_COLORS = {
  // The theme's brand purple, which the root view also shows under the
  // system bars.
  purple: "#6747f7",
  white: "#FFFFFF",
  softWhite: "rgba(255, 255, 255, 0.85)",
  // Text on white.
  ink: "#1A0B4A",
};

/** Width over height of every slide picture (840×700). */
export const WELCOME_PICTURE_ASPECT = 1.2;

/** How long a slide stays before the next one comes in by itself. */
export const WELCOME_SLIDE_MS = 5000;

type ChipPlacement = {
  // In the picture's box, so the chips stay on the same spot of the mascot
  // at every size.
  top?: DimensionValue;
  bottom?: DimensionValue;
  left?: DimensionValue;
  right?: DimensionValue;
  rotate: `${number}deg`;
};

export type WelcomeChipSpec = ChipPlacement &
  (
    | { kind: "label"; icon: LucideIcon; labelKey: string }
    // The Matches deck's two buttons, no words.
    | { kind: "swipe" }
  );

export type WelcomeSlideSpec = {
  id: string;
  // require() gives an asset number on native and { uri, width, height } on
  // web.
  image: number | ImageSource;
  titleKey: string;
  bodyKey: string;
  chips: WelcomeChipSpec[];
};

// Find events, swipe on the people there, match and meet: the app in
// three steps, like the guest page's "How it works".
export const WELCOME_SLIDES: WelcomeSlideSpec[] = [
  {
    id: "find",
    image: require("@/assets/images/welcome/find.webp"),
    titleKey: "welcomeFindTitle",
    bodyKey: "welcomeFindBody",
    chips: [
      {
        kind: "label",
        icon: PartyPopper,
        labelKey: "welcomeFindChipTonight",
        top: "6%",
        right: "-2%",
        rotate: "6deg",
      },
      {
        kind: "label",
        icon: MapPin,
        labelKey: "welcomeFindChipNearYou",
        bottom: "12%",
        left: "-4%",
        rotate: "-5deg",
      },
    ],
  },
  {
    id: "swipe",
    image: require("@/assets/images/welcome/swipe.webp"),
    titleKey: "welcomeSwipeTitle",
    bodyKey: "welcomeSwipeBody",
    chips: [
      {
        kind: "label",
        icon: MapPinCheckInside,
        labelKey: "welcomeSwipeChipHere",
        top: "8%",
        left: "-3%",
        rotate: "-6deg",
      },
      { kind: "swipe", bottom: "8%", right: "-2%", rotate: "5deg" },
    ],
  },
  {
    id: "match",
    image: require("@/assets/images/welcome/match.webp"),
    titleKey: "welcomeMatchTitle",
    bodyKey: "welcomeMatchBody",
    chips: [
      {
        kind: "label",
        icon: Heart,
        labelKey: "itsAMatch",
        top: "6%",
        left: "-3%",
        rotate: "-6deg",
      },
      {
        kind: "label",
        icon: MessageCircle,
        labelKey: "welcomeMatchChipSayHi",
        bottom: "8%",
        right: "-3%",
        rotate: "5deg",
      },
    ],
  },
];
