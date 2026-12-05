import { fredoka } from "@/lib/fredoka";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import WelcomeChip from "./welcome-chip";
import {
  WELCOME_COLORS,
  WELCOME_PICTURE_ASPECT,
  type WelcomeSlideSpec,
} from "./welcome-slides";

const SIDE_PADDING = 24;
const VERTICAL_PADDING = 16;
const TITLE_LINE = 36;
const BODY_LINE = 24;
const TEXT_GAP = 8;
const PICTURE_GAP = 20;
// Room for a two-line title and a three-line text, until the texts have
// been measured.
const TEXT_ESTIMATE = 2 * TITLE_LINE + TEXT_GAP + 3 * BODY_LINE;
const MAX_FONT_SCALE = 1.3;
const MAX_PICTURE_HEIGHT = 340;
// On shorter screens the chips, then the picture, are left out.
const MIN_CHIPS_HEIGHT = 190;
const MIN_PICTURE_HEIGHT = 110;

type WelcomeSlideProps = {
  slide: WelcomeSlideSpec;
  index: number;
  width: number;
  height: number;
  /**
   * The tallest slide's text, once measured. Every slide keeps that much
   * room under its picture, so the titles line up from slide to slide.
   */
  textHeight: number | undefined;
  onTextHeight: (slideId: string, height: number) => void;
  scrollX: SharedValue<number>;
  pageWidth: SharedValue<number>;
  reducedMotion: boolean;
};

/** One page of the welcome carousel: the mascot, its chips and the text. */
export default function WelcomeSlide({
  slide,
  index,
  width,
  height,
  textHeight,
  onTextHeight,
  scrollX,
  pageWidth,
  reducedMotion,
}: WelcomeSlideProps) {
  const { t, i18n } = useTranslation();
  const { fontScale } = useWindowDimensions();

  // The text keeps its room; the picture gets what is left, up to a point.
  const textRoom =
    textHeight ?? TEXT_ESTIMATE * Math.min(fontScale, MAX_FONT_SCALE);
  const pictureRoom = Math.min(
    MAX_PICTURE_HEIGHT,
    height - 2 * VERTICAL_PADDING - textRoom - PICTURE_GAP,
  );
  const pictureWidth =
    pictureRoom >= MIN_PICTURE_HEIGHT
      ? Math.min(width - 2 * SIDE_PADDING, pictureRoom * WELCOME_PICTURE_ASPECT)
      : 0;
  const pictureHeight = pictureWidth / WELCOME_PICTURE_ASPECT;

  // While the slides are swiped, the mascot trails its page and shrinks a
  // little, and the text fades: the pages seem to have depth.
  const pictureStyle = useAnimatedStyle(() => {
    const pageSize = pageWidth.get();
    const offset = pageSize > 0 ? scrollX.get() / pageSize - index : 0;
    const distance = Math.min(1, Math.abs(offset));
    const opacity = interpolate(distance, [0, 1], [1, 0.4]);
    if (reducedMotion) return { opacity, transform: [] };
    return {
      opacity,
      transform: [
        { translateX: offset * pageSize * 0.25 },
        { scale: interpolate(distance, [0, 1], [1, 0.9]) },
      ],
    };
  });

  const textStyle = useAnimatedStyle(() => {
    const pageSize = pageWidth.get();
    const offset = pageSize > 0 ? scrollX.get() / pageSize - index : 0;
    return {
      opacity: interpolate(
        Math.abs(offset),
        [0, 0.6],
        [1, 0],
        Extrapolation.CLAMP,
      ),
    };
  });

  return (
    <View style={[styles.page, { width, height }]}>
      {pictureWidth > 0 && (
        <Animated.View
          aria-hidden
          style={[{ width: pictureWidth, height: pictureHeight }, pictureStyle]}
        >
          <Image
            source={slide.image}
            style={styles.picture}
            contentFit="contain"
            transition={250}
            // An empty alt on web: the text says it all.
            accessibilityLabel=""
          />
          {pictureHeight >= MIN_CHIPS_HEIGHT &&
            slide.chips.map((chip, order) => (
              <WelcomeChip
                key={order}
                chip={chip}
                order={order}
                slideIndex={index}
                scrollX={scrollX}
                pageWidth={pageWidth}
                reducedMotion={reducedMotion}
              />
            ))}
        </Animated.View>
      )}

      <Animated.View
        style={[
          styles.text,
          {
            minHeight: textRoom,
            marginTop: pictureWidth > 0 ? PICTURE_GAP : 0,
          },
          textStyle,
        ]}
      >
        <View
          onLayout={(event) =>
            onTextHeight(slide.id, event.nativeEvent.layout.height)
          }
        >
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.title, fredoka("bold", i18n.language)]}
          >
            {t(slide.titleKey)}
          </Text>
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.body, fredoka("medium", i18n.language)]}
          >
            {t(slide.bodyKey)}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    // A mascot trailing its page stays inside it.
    overflow: "hidden",
    paddingHorizontal: SIDE_PADDING,
    paddingVertical: VERTICAL_PADDING,
    alignItems: "center",
    justifyContent: "center",
  },
  picture: { width: "100%", height: "100%" },
  // About the phone width, so lines break the same on wide screens.
  text: { width: "100%", maxWidth: 340 },
  title: {
    fontSize: 30,
    lineHeight: TITLE_LINE,
    letterSpacing: -0.5,
    color: WELCOME_COLORS.white,
    textAlign: "center",
  },
  body: {
    marginTop: TEXT_GAP,
    fontSize: 17,
    lineHeight: BODY_LINE,
    color: WELCOME_COLORS.softWhite,
    textAlign: "center",
  },
});
