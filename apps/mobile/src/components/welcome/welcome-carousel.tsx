import Logo from "@/components/illustrations/logo";
import LanguageSelector from "@/components/language-selector";
import { Button } from "@/components/ui/button";
import { FREDOKA, fredoka } from "@/lib/fredoka";
import { useCallback, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import WelcomeDots from "./welcome-dots";
import WelcomeSlide from "./welcome-slide";
import {
  WELCOME_COLORS,
  WELCOME_SLIDE_MS,
  WELCOME_SLIDES,
} from "./welcome-slides";

// Set here because ui/button's sm: height would win over a class on wide
// web screens.
const PILL_STYLE = { height: 54, borderRadius: 999 };
// The third choice, smaller: it leaves the slides their room.
const GUEST_LINK_STYLE = { height: 40, borderRadius: 999 };

const SLIDE_COUNT = WELCOME_SLIDES.length;

type WelcomeCarouselProps = {
  /** Opens the ways to create an account. */
  onGetStarted: () => void;
  /** Opens the ways to sign in. */
  onSignIn: () => void;
  /** Opens the map without an account (lib/guest-mode). */
  onTryAsGuest: () => void;
};

/**
 * The first screen a signed-out guest sees: what Tulum is, in three
 * slides, with "Get started", "I already have an account" and "Try Tulum
 * without an account" under them. The slides move on by themselves until
 * the guest swipes or taps.
 */
export default function WelcomeCarousel({
  onGetStarted,
  onSignIn,
  onTryAsGuest,
}: WelcomeCarouselProps) {
  const { t, i18n } = useTranslation();
  const reducedMotion = useReducedMotion();
  const windowSize = useWindowDimensions();
  // Gradient ids are page-wide on web, where a screen left behind stays
  // mounted; useId's punctuation is dropped for url().
  const glowId = `welcome-glow-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  const [pager, setPager] = useState<{ width: number; height: number }>();
  const [activeIndex, setActiveIndex] = useState(0);
  // Each slide's text height, measured; they change with the language.
  const [textHeights, setTextHeights] = useState<Record<string, number>>({});
  const onTextHeight = useCallback((slideId: string, height: number) => {
    setTextHeights((old) =>
      old[slideId] === height ? old : { ...old, [slideId]: height },
    );
  }, []);
  const measuredHeights = WELCOME_SLIDES.map((slide) => textHeights[slide.id]);
  const textHeight = measuredHeights.every((height) => height !== undefined)
    ? Math.max(...measuredHeights)
    : undefined;

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const pageWidth = useSharedValue(0);
  // How far the shown slide's time has run, 0 to 1.
  const progress = useSharedValue(0);
  const autoPlay = useSharedValue(!reducedMotion);
  // Where a scroll the carousel started itself is headed; -1 when none.
  const autoTarget = useSharedValue(-1);

  const stopAutoPlay = useCallback(() => {
    "worklet";
    if (!autoPlay.get()) return;
    autoPlay.set(false);
    cancelAnimation(progress);
    progress.set(1);
  }, [autoPlay, progress]);

  // Fills the slide's dot, then scrolls to the next slide.
  const playSlide = useCallback(
    (slide: number) => {
      "worklet";
      progress.set(0);
      progress.set(
        withTiming(
          1,
          { duration: WELCOME_SLIDE_MS, easing: Easing.linear },
          (finished) => {
            if (!finished || !autoPlay.get() || slide + 1 >= SLIDE_COUNT) {
              return;
            }
            const x = (slide + 1) * pageWidth.get();
            autoTarget.set(x);
            scrollTo(scrollRef, x, 0, true);
          },
        ),
      );
    },
    [autoPlay, autoTarget, pageWidth, progress, scrollRef],
  );

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const x = event.contentOffset.x;
      scrollX.set(x);
      const target = autoTarget.get();
      if (target >= 0) {
        if (Math.abs(x - target) < 2) autoTarget.set(-1);
        return;
      }
      // A scroll the carousel didn't start, between two pages: the guest
      // is swiping. The web has no drag events, so this is how it knows.
      const size = pageWidth.get();
      if (size > 0 && Math.abs(x - Math.round(x / size) * size) > 2) {
        stopAutoPlay();
      }
    },
    onBeginDrag: () => {
      autoTarget.set(-1);
      stopAutoPlay();
    },
  });

  // The shown slide, for the dots' labels; each new one restarts the timer.
  useAnimatedReaction(
    () => {
      const size = pageWidth.get();
      if (size <= 0) return 0;
      const slide = Math.round(scrollX.get() / size);
      return Math.min(SLIDE_COUNT - 1, Math.max(0, slide));
    },
    (current, previous) => {
      if (previous === null || current === previous) return;
      scheduleOnRN(setActiveIndex, current);
      if (autoPlay.get()) playSlide(current);
    },
  );

  // The first slide's timer starts once the slides have their size.
  const measured = pager !== undefined;
  useEffect(() => {
    if (!measured) return;
    if (autoPlay.get()) playSlide(0);
    return () => cancelAnimation(progress);
  }, [measured, autoPlay, playSlide, progress]);

  // Moving slides would talk over a screen reader. (The web always reports
  // one, so it isn't asked there.)
  useEffect(() => {
    if (Platform.OS === "web") return;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (enabled) stopAutoPlay();
    });
  }, [stopAutoPlay]);

  const onPagerLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    pageWidth.set(width);
    setPager((old) =>
      old?.width === width && old.height === height ? old : { width, height },
    );
  };

  const goToSlide = (slide: number) => {
    stopAutoPlay();
    scrollRef.current?.scrollTo({
      x: slide * (pager?.width ?? 0),
      animated: !reducedMotion,
    });
  };

  const getStarted = () => {
    stopAutoPlay();
    onGetStarted();
  };

  const signIn = () => {
    stopAutoPlay();
    onSignIn();
  };

  const tryAsGuest = () => {
    stopAutoPlay();
    onTryAsGuest();
  };

  const buttonLabel = [styles.buttonLabel, fredoka("semiBold", i18n.language)];

  return (
    <View style={styles.screen}>
      {/* A soft light where the mascots stand */}
      <Svg
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        width={windowSize.width}
        height={windowSize.height}
      >
        <Defs>
          <RadialGradient
            id={glowId}
            cx={windowSize.width / 2}
            cy={windowSize.height * 0.4}
            r={Math.max(windowSize.width, 360) * 0.7}
            gradientUnits="userSpaceOnUse"
          >
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.24} />
            <Stop offset="0.45" stopColor="#FF8AD8" stopOpacity={0.1} />
            <Stop offset="1" stopColor="#FF8AD8" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect
          x={0}
          y={0}
          width={windowSize.width}
          height={windowSize.height}
          fill={`url(#${glowId})`}
        />
      </Svg>

      <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
        <View style={styles.topBar}>
          <View style={styles.brand}>
            <Logo
              color={WELCOME_COLORS.white}
              variant="knockout"
              width={34}
              height={28}
            />
            {/* Fredoka in every language: the name is in Latin letters. */}
            <Text style={[styles.wordmark, { fontFamily: FREDOKA.bold }]}>
              Tulum
            </Text>
          </View>
          <LanguageSelector />
        </View>

        <View style={styles.pager} onLayout={onPagerLayout}>
          {pager && (
            <Animated.ScrollView
              ref={scrollRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={onScroll}
            >
              {WELCOME_SLIDES.map((slide, index) => (
                <WelcomeSlide
                  key={slide.id}
                  slide={slide}
                  index={index}
                  width={pager.width}
                  height={pager.height}
                  textHeight={textHeight}
                  onTextHeight={onTextHeight}
                  scrollX={scrollX}
                  pageWidth={pageWidth}
                  reducedMotion={reducedMotion}
                />
              ))}
            </Animated.ScrollView>
          )}
        </View>

        <View style={styles.bottom}>
          <WelcomeDots
            count={SLIDE_COUNT}
            activeIndex={activeIndex}
            scrollX={scrollX}
            pageWidth={pageWidth}
            progress={progress}
            autoPlay={autoPlay}
            onPressDot={goToSlide}
          />

          <Button
            onPress={getStarted}
            className="mt-6 bg-white active:opacity-80"
            style={PILL_STYLE}
          >
            <Text style={[buttonLabel, { color: WELCOME_COLORS.ink }]}>
              {t("welcomeGetStarted")}
            </Text>
          </Button>

          <Button
            onPress={signIn}
            className="mt-2 bg-transparent shadow-none active:opacity-80"
            style={PILL_STYLE}
          >
            <Text style={[buttonLabel, { color: WELCOME_COLORS.white }]}>
              {t("welcomeHaveAccount")}
            </Text>
          </Button>

          <Button
            onPress={tryAsGuest}
            className="bg-transparent shadow-none active:opacity-80"
            style={GUEST_LINK_STYLE}
          >
            <Text
              style={[
                styles.guestLabel,
                fredoka("medium", i18n.language),
                { color: WELCOME_COLORS.softWhite },
              ]}
            >
              {t("welcomeTryAsGuest")}
            </Text>
          </Button>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: WELCOME_COLORS.purple },
  safeArea: { flex: 1 },
  topBar: {
    // Over the slides, so the language list opens on top of them.
    zIndex: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  wordmark: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.8,
    color: WELCOME_COLORS.white,
  },
  pager: { flex: 1 },
  bottom: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 16,
  },
  buttonLabel: { fontSize: 17 },
  guestLabel: { fontSize: 15, textDecorationLine: "underline" },
});
