import type { Profile } from "@/types/profile";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ellipsis, Heart, HeartOff, X } from "lucide-react-native";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { interestLabel } from "./matches-model";

export type SwipeDirection = "left" | "right";

export type SwipeCardHandle = {
  /** Sends the card off as a swipe would: the deck's pass and like buttons. */
  swipe: (direction: SwipeDirection) => void;
};

/** How far a card is dragged, as a share of its width, for letting go to swipe it. */
export const SWIPE_THRESHOLD = 0.3;
/** The card under the top one, before the top one moves. */
const NEXT_CARD_SCALE = 0.94;
/** The top card's tilt at one card width of drag, in degrees. */
const MAX_TILT = 12;
const FLY_OFF_MS = 240;
const FADE_OUT_MS = 160;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** A guest has up to three photos. */
const MAX_PHOTOS = 3;
/** Interests on a card, so the bio keeps its room. */
const MAX_INTERESTS = 4;
const LIKE_COLOR = "#6747f7";

// Where a flick was headed, at the fast deceleration rate: a quick short
// swipe counts, and a drag let go while moving back doesn't.
function project(velocity: number) {
  "worklet";
  const decelerationRate = 0.99;
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

// Past where the card may go, it follows the finger less and less.
function rubberband(distance: number, dimension: number) {
  "worklet";
  const constant = 0.55;
  return (
    (distance * dimension * constant) /
    (dimension + constant * Math.abs(distance))
  );
}

function commitHaptic() {
  if (Platform.OS !== "web") {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }
}

type SwipeCardProps = {
  profile: Profile;
  /** The top card takes swipes; the one under it waits, a little smaller. */
  isTop: boolean;
  width: number;
  height: number;
  /** How far a swiped card flies: off the screen, whatever its tilt. */
  flyDistance: number;
  /**
   * The top card's horizontal drag, shared with the deck: the card under it
   * and the pass and like buttons follow it.
   */
  dragX: SharedValue<number>;
  /** False when no likes are left: a swipe right springs back. */
  canLike: boolean;
  /** Once the card has left the screen. */
  onSwiped: (profile: Profile, direction: SwipeDirection) => void;
  onLikeBlocked: () => void;
  onOpenSafety: (profile: Profile) => void;
};

/**
 * A guest on the Matches deck: their photos, with a bar for each, then name,
 * age, interests and bio. Swiped right it likes them, left it passes; a tap
 * on the left or right half shows the previous or next photo.
 */
const SwipeCard = forwardRef<SwipeCardHandle, SwipeCardProps>(
  function SwipeCard(
    {
      profile,
      isTop,
      width,
      height,
      flyDistance,
      dragX,
      canLike,
      onSwiped,
      onLikeBlocked,
      onOpenSafety,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const reducedMotion = useReducedMotion();
    const photos = profile.images.slice(0, MAX_PHOTOS);
    const interests = profile.hobbies
      .slice(0, MAX_INTERESTS)
      .map((interest) => interestLabel(interest, t));
    const [photoIndex, setPhotoIndex] = useState(0);
    const threshold = width * SWIPE_THRESHOLD;

    const translateX = useSharedValue(0);
    const translateY = useSharedValue(0);
    const dragStartX = useSharedValue(0);
    const dragStartY = useSharedValue(0);
    // With reduced motion a swiped card fades where it is instead of flying.
    const opacity = useSharedValue(1);
    // Set once the card is on its way out: it takes no more swipes.
    const leaving = useSharedValue(false);
    const likeAllowed = useSharedValue(canLike);

    useEffect(() => {
      likeAllowed.set(canLike);
    }, [canLike, likeAllowed]);

    // The card underneath only shows its first photo; the others load
    // meanwhile, so they show at once when it comes on top.
    useEffect(() => {
      if (isTop || photos.length < 2) return;
      void Image.prefetch(photos.slice(1)).catch(() => undefined);
      // The photos only change with the profile.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isTop, profile.id]);

    // The deck follows this card's drag while it is on top. (The deck eases
    // its value back to 0 when a new card comes on top.)
    useAnimatedReaction(
      () => translateX.get(),
      (x, previous) => {
        if (isTop && previous !== null && x !== previous) dragX.set(x);
      },
    );

    const finishSwipe = useCallback(
      (direction: SwipeDirection) => onSwiped(profile, direction),
      [onSwiped, profile],
    );

    const flyOff = (direction: SwipeDirection) => {
      "worklet";
      leaving.set(true);
      const done = (finished?: boolean) => {
        "worklet";
        if (finished) scheduleOnRN(finishSwipe, direction);
      };
      if (reducedMotion) {
        opacity.set(withTiming(0, { duration: FADE_OUT_MS }, done));
        return;
      }
      translateX.set(
        withTiming(
          direction === "right" ? flyDistance : -flyDistance,
          { duration: FLY_OFF_MS, easing: EASE_OUT },
          done,
        ),
      );
    };

    const springBack = (velocityX: number, velocityY: number) => {
      "worklet";
      translateX.set(
        withSpring(0, {
          duration: 400,
          dampingRatio: 0.8,
          velocity: velocityX,
        }),
      );
      translateY.set(
        withSpring(0, {
          duration: 400,
          dampingRatio: 0.8,
          velocity: velocityY,
        }),
      );
    };

    const requestSwipe = (direction: SwipeDirection) => {
      if (leaving.get()) return;
      if (direction === "right" && !canLike) {
        onLikeBlocked();
        return;
      }
      commitHaptic();
      flyOff(direction);
    };

    useImperativeHandle(ref, () => ({ swipe: requestSwipe }));

    const pan = usePanGesture({
      enabled: isTop,
      minDistance: 8,
      onActivate: () => {
        "worklet";
        // A card caught while springing back moves on from where it is.
        dragStartX.set(translateX.get());
        dragStartY.set(translateY.get());
      },
      onUpdate: (event) => {
        "worklet";
        if (leaving.get()) return;
        const x = dragStartX.get() + event.translationX;
        translateX.set(x > 0 && !likeAllowed.get() ? rubberband(x, width) : x);
        translateY.set(dragStartY.get() + event.translationY);
      },
      onDeactivate: (event) => {
        "worklet";
        if (leaving.get()) return;
        if (event.canceled) {
          springBack(0, 0);
          return;
        }
        // Where the finger was headed, not the card: with no likes left the
        // card is held back, and a swipe right should still say why.
        const projected =
          dragStartX.get() + event.translationX + project(event.velocityX);
        if (projected < -threshold) {
          scheduleOnRN(commitHaptic);
          flyOff("left");
          return;
        }
        if (projected > threshold && likeAllowed.get()) {
          scheduleOnRN(commitHaptic);
          flyOff("right");
          return;
        }
        if (projected > threshold) scheduleOnRN(onLikeBlocked);
        springBack(event.velocityX, event.velocityY);
      },
    });

    const showPhoto = (step: number) => {
      if (photos.length < 2) return;
      setPhotoIndex((index) => (index + step + photos.length) % photos.length);
    };

    const tap = useTapGesture({
      enabled: isTop,
      onActivate: (event) => {
        "worklet";
        scheduleOnRN(showPhoto, event.x < width / 2 ? -1 : 1);
      },
    });

    const gesture = useCompetingGestures(pan, tap);

    const cardStyle = useAnimatedStyle(() => {
      if (!isTop) {
        const progress = Math.min(Math.abs(dragX.get()) / threshold, 1);
        return {
          opacity: 1,
          transform: [
            { translateX: 0 },
            { translateY: 0 },
            { rotate: "0deg" },
            { scale: interpolate(progress, [0, 1], [NEXT_CARD_SCALE, 1]) },
          ],
        };
      }
      const x = translateX.get();
      const tilt = reducedMotion
        ? 0
        : interpolate(
            x,
            [-width, 0, width],
            [-MAX_TILT, 0, MAX_TILT],
            Extrapolation.CLAMP,
          );
      return {
        opacity: opacity.get(),
        transform: [
          { translateX: x },
          { translateY: translateY.get() },
          { rotate: `${tilt}deg` },
          { scale: 1 },
        ],
      };
    });

    const likeVerdictStyle = useAnimatedStyle(() => {
      const progress = interpolate(
        translateX.get(),
        [0, threshold],
        [0, 1],
        Extrapolation.CLAMP,
      );
      return {
        opacity: progress,
        transform: [{ scale: 0.8 + progress * 0.2 }],
      };
    });

    const passVerdictStyle = useAnimatedStyle(() => {
      const progress = interpolate(
        translateX.get(),
        [-threshold, 0],
        [1, 0],
        Extrapolation.CLAMP,
      );
      return {
        opacity: progress,
        transform: [{ scale: 0.8 + progress * 0.2 }],
      };
    });

    const verdictPosition = {
      top: height * 0.36 - VERDICT_SIZE / 2,
      left: width / 2 - VERDICT_SIZE / 2,
    };
    const accessibilityLabel = [
      `${profile.name}, ${profile.age}`,
      interests.join(", "),
      profile.bio,
    ]
      .filter(Boolean)
      .join(". ");

    return (
      <Animated.View
        pointerEvents={isTop ? "auto" : "none"}
        style={[styles.card, { width, height }, cardStyle]}
      >
        <GestureDetector gesture={gesture}>
          <View
            style={styles.content}
            accessible={isTop}
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={t("matchesCardHint")}
            accessibilityActions={[
              { name: "like", label: t("matchesLike") },
              { name: "pass", label: t("matchesPass") },
            ]}
            onAccessibilityAction={(event) =>
              requestSwipe(
                event.nativeEvent.actionName === "like" ? "right" : "left",
              )
            }
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {(isTop ? photos : photos.slice(0, 1)).map((uri, index) => (
                <Image
                  key={`${uri}-${index}`}
                  source={{ uri }}
                  style={[
                    StyleSheet.absoluteFill,
                    { opacity: index === photoIndex ? 1 : 0 },
                  ]}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={0}
                  accessible={false}
                />
              ))}
            </View>
            <LinearGradient
              pointerEvents="none"
              colors={["rgba(0,0,0,0.32)", "rgba(0,0,0,0)"]}
              style={styles.topShade}
            />
            {photos.length > 1 ? (
              <View pointerEvents="none" style={styles.photoBars}>
                {photos.map((uri, index) => (
                  <View
                    key={`${uri}-${index}`}
                    style={[
                      styles.photoBar,
                      index === photoIndex && styles.photoBarActive,
                    ]}
                  />
                ))}
              </View>
            ) : null}
            <LinearGradient
              pointerEvents="none"
              colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.45)", "rgba(0,0,0,0.88)"]}
              locations={[0, 0.4, 1]}
              style={styles.bottomShade}
            />
            <View pointerEvents="none" style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {profile.name}
                <Text style={styles.age}>, {profile.age}</Text>
              </Text>
              {interests.length > 0 ? (
                <View style={styles.interests}>
                  {interests.map((interest, index) => (
                    <View key={`${interest}-${index}`} style={styles.interest}>
                      <Text style={styles.interestText}>{interest}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {profile.bio ? (
                <Text style={styles.bio} numberOfLines={3}>
                  {profile.bio}
                </Text>
              ) : null}
            </View>
            <Animated.View
              pointerEvents="none"
              style={[styles.verdict, verdictPosition, likeVerdictStyle]}
            >
              {canLike ? (
                <Heart size={44} color={LIKE_COLOR} fill={LIKE_COLOR} />
              ) : (
                <HeartOff size={44} color="#737373" />
              )}
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[styles.verdict, verdictPosition, passVerdictStyle]}
            >
              <X size={46} color="#171717" strokeWidth={2.5} />
            </Animated.View>
          </View>
        </GestureDetector>
        {/* Outside the gesture's view, so a tap here doesn't change the photo. */}
        {isTop ? (
          <Pressable
            onPress={() => onOpenSafety(profile)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("reportOrBlock")}
            style={[styles.safetyButton, photos.length > 1 && styles.belowBars]}
          >
            <Ellipsis size={20} color="#ffffff" />
          </Pressable>
        ) : null}
      </Animated.View>
    );
  },
);

export default SwipeCard;

const RADIUS = 24;
const VERDICT_SIZE = 96;

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    top: 0,
    left: 0,
    borderRadius: RADIUS,
    // Shows while the photo loads.
    backgroundColor: "#26222e",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 6,
  },
  content: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADIUS,
    overflow: "hidden",
  },
  topShade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 72,
  },
  photoBars: {
    position: "absolute",
    top: 10,
    left: 12,
    right: 12,
    flexDirection: "row",
    gap: 4,
  },
  photoBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.38)",
  },
  photoBarActive: {
    backgroundColor: "#ffffff",
  },
  bottomShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "58%",
  },
  info: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  name: {
    color: "#ffffff",
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  age: {
    fontWeight: "400",
  },
  interests: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  interest: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  interestText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
  },
  bio: {
    marginTop: 10,
    color: "rgba(255,255,255,0.9)",
    fontSize: 14,
    lineHeight: 20,
  },
  verdict: {
    position: "absolute",
    width: VERDICT_SIZE,
    height: VERDICT_SIZE,
    borderRadius: VERDICT_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  safetyButton: {
    position: "absolute",
    top: 14,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  belowBars: {
    top: 22,
  },
});
