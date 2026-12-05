import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import { WELCOME_COLORS } from "./welcome-slides";

const DOT_SIZE = 8;
const ACTIVE_WIDTH = 28;

type WelcomeDotsProps = {
  count: number;
  activeIndex: number;
  scrollX: SharedValue<number>;
  pageWidth: SharedValue<number>;
  /** How far the shown slide's time has run, 0 to 1. */
  progress: SharedValue<number>;
  autoPlay: SharedValue<boolean>;
  onPressDot: (index: number) => void;
};

/**
 * One dot per slide. The shown slide's dot is long and, while the slides
 * move on by themselves, fills up like a story's bar.
 */
export default function WelcomeDots({
  count,
  activeIndex,
  scrollX,
  pageWidth,
  progress,
  autoPlay,
  onPressDot,
}: WelcomeDotsProps) {
  const { t } = useTranslation();

  return (
    <View style={styles.row} accessibilityRole="tablist">
      {Array.from({ length: count }, (_, index) => (
        <Pressable
          key={index}
          onPress={() => onPressDot(index)}
          hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
          accessibilityRole="tab"
          accessibilityLabel={t("welcomeSlideLabel", {
            number: index + 1,
            count,
          })}
          aria-selected={index === activeIndex}
        >
          <Dot
            index={index}
            scrollX={scrollX}
            pageWidth={pageWidth}
            progress={progress}
            autoPlay={autoPlay}
          />
        </Pressable>
      ))}
    </View>
  );
}

function Dot({
  index,
  scrollX,
  pageWidth,
  progress,
  autoPlay,
}: {
  index: number;
  scrollX: SharedValue<number>;
  pageWidth: SharedValue<number>;
  progress: SharedValue<number>;
  autoPlay: SharedValue<boolean>;
}) {
  // 0 on the shown slide, 1 a slide or more away: the dot grows as its
  // slide comes in.
  const trackStyle = useAnimatedStyle(() => {
    const pageSize = pageWidth.get();
    const distance =
      pageSize > 0
        ? Math.min(1, Math.abs(scrollX.get() / pageSize - index))
        : Math.min(1, index);
    return { width: interpolate(distance, [0, 1], [ACTIVE_WIDTH, DOT_SIZE]) };
  });

  const fillStyle = useAnimatedStyle(() => {
    const pageSize = pageWidth.get();
    const distance =
      pageSize > 0
        ? Math.min(1, Math.abs(scrollX.get() / pageSize - index))
        : Math.min(1, index);
    const filling = autoPlay.get() && distance < 0.5;
    return {
      opacity: 1 - distance,
      width: `${(filling ? progress.get() : 1) * 100}%`,
    };
  });

  return (
    <Animated.View style={[styles.track, trackStyle]}>
      <Animated.View style={[styles.fill, fillStyle]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  track: {
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: "rgba(255, 255, 255, 0.35)",
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: WELCOME_COLORS.white,
  },
});
