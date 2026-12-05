import { fredoka } from "@/lib/fredoka";
import { Heart, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, {
  css,
  cubicBezier,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type CSSStyle,
  type SharedValue,
} from "react-native-reanimated";

import { WELCOME_COLORS, type WelcomeChipSpec } from "./welcome-slides";

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

// Each chip pops in once, a moment after the screen opens…
const POP_IN = css.keyframes({
  from: { opacity: 0, transform: [{ scale: 0.9 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] },
});

// …then bobs gently, as if it floated over the picture.
const FLOAT = css.keyframes({
  from: { transform: [{ translateY: 0 }] },
  to: { transform: [{ translateY: -6 }] },
});
const FLOAT_MS = 2600;

// The Matches deck's like button.
const LIKE_COLOR = "#a77aff";
const LIKE_ICON_COLOR = "#1b122a";

type WelcomeChipProps = {
  chip: WelcomeChipSpec;
  /** Its place on the slide: a later chip pops in later and bobs out of step. */
  order: number;
  slideIndex: number;
  scrollX: SharedValue<number>;
  pageWidth: SharedValue<number>;
  reducedMotion: boolean;
};

/** A white tag floating over a slide's mascot, like a bit of the app. */
export default function WelcomeChip({
  chip,
  order,
  slideIndex,
  scrollX,
  pageWidth,
  reducedMotion,
}: WelcomeChipProps) {
  const { t, i18n } = useTranslation();

  // A chip runs ahead of its mascot while the slides are swiped, so it
  // seems to float in front of it.
  const parallaxStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { transform: [{ translateX: 0 }] };
    const width = pageWidth.get();
    const offset = width > 0 ? scrollX.get() / width - slideIndex : 0;
    return {
      transform: [
        {
          translateX: interpolate(
            offset,
            [-1, 1],
            [48, -48],
            Extrapolation.CLAMP,
          ),
        },
      ],
    };
  });

  const popInStyle: CSSStyle<ViewStyle> | null = reducedMotion
    ? null
    : {
        animationName: POP_IN,
        animationDuration: "450ms",
        animationDelay: `${350 + order * 150}ms`,
        animationTimingFunction: EASE_OUT,
        animationFillMode: "both",
      };
  const floatStyle: CSSStyle<ViewStyle> | null = reducedMotion
    ? null
    : {
        animationName: FLOAT,
        animationDuration: FLOAT_MS,
        animationDelay: order * (FLOAT_MS / 2),
        animationIterationCount: "infinite",
        animationDirection: "alternate",
        animationTimingFunction: "ease-in-out",
      };

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.anchor,
        {
          top: chip.top,
          bottom: chip.bottom,
          left: chip.left,
          right: chip.right,
        },
        parallaxStyle,
      ]}
    >
      <Animated.View style={popInStyle}>
        <Animated.View style={floatStyle}>
          {chip.kind === "label" ? (
            <View
              style={[styles.chip, { transform: [{ rotate: chip.rotate }] }]}
            >
              <chip.icon
                size={16}
                color={WELCOME_COLORS.purple}
                strokeWidth={2.5}
              />
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                style={[styles.label, fredoka("semiBold", i18n.language)]}
              >
                {t(chip.labelKey)}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.chip,
                styles.swipeChip,
                { transform: [{ rotate: chip.rotate }] },
              ]}
            >
              <View style={[styles.round, styles.nope]}>
                <X size={18} color="#6B5B95" strokeWidth={3} />
              </View>
              <View style={[styles.round, styles.like]}>
                <Heart
                  size={18}
                  color={LIKE_ICON_COLOR}
                  fill={LIKE_ICON_COLOR}
                />
              </View>
            </View>
          )}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: "absolute" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: WELCOME_COLORS.white,
    boxShadow: "0px 8px 20px rgba(26, 11, 74, 0.28)",
  },
  label: {
    fontSize: 15,
    color: WELCOME_COLORS.ink,
  },
  swipeChip: {
    height: 52,
    paddingHorizontal: 7,
    gap: 8,
  },
  round: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  nope: { backgroundColor: "#F1ECFF" },
  like: { backgroundColor: LIKE_COLOR },
});
