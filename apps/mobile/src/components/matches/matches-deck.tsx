import GuestSafetySheet from "@/components/guest-safety-sheet";
import LoadingIndicator from "@/components/loading-indicator";
import { MatchesFiltersBottomSheet } from "@/components/matches/matches-filters-bottom-sheet";
import type { MatchesFiltersBottomSheetRef } from "@/components/matches/matches-filters-bottom-sheet";
import type { SwipeCandidate } from "@/components/matches/matches-model";
import SwipeCard, {
  SWIPE_THRESHOLD,
  type SwipeCardHandle,
  type SwipeDirection,
} from "@/components/matches/swipe-card";
import { Button } from "@/components/ui/button";
import { Text as UIText } from "@/components/ui/text";
import { useAppTheme } from "@/hooks/use-app-theme";
import { Profile } from "@/types/profile";
import type { GenderFilter } from "@/types/user";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { Image } from "expo-image";
import { Heart, SlidersHorizontal, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const waitingCapybara = require("@/assets/images/tulum-empty-chat.webp");

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** A card is at most this wide for its height, as a portrait photo is. */
const CARD_ASPECT = 0.8;
/** How much the pass or like button grows as the card is dragged its way. */
const BUTTON_GROWTH = 0.12;

/**
 * What the deck shows once no card is left: more guests loading, the end of
 * a round (guests passed can be seen again), everyone liked, or filters that
 * leave nobody.
 */
export type DeckEnd =
  | "loading"
  | "seen-everyone"
  | "liked-everyone"
  | "no-one-matches";

type MatchesDeckProps = {
  venueName: string;
  eventTitle: string;
  /** The other guests here shown to you, before the filters. */
  peopleCount: number;
  genderFilter: GenderFilter;
  onGenderChange: (value: GenderFilter) => void;
  ageMin: number;
  ageMax: number;
  onAgeChange: (next: { min: number; max: number }) => void;
  /** The filters narrow the deck: the filter button shows a dot. */
  filtersActive: boolean;
  /** The deck, top card first. */
  profiles: SwipeCandidate[];
  deckEnd: DeckEnd;
  /** Brings back the guests passed this round. */
  onStartOver: () => void;
  onLike: (profile: Profile) => void;
  onPass: (profile: Profile) => void;
  /** A like asked for with none left. */
  onLikeBlocked: () => void;
  /** Null while there is no like limit: the count is then left out. */
  likesLeft: number | null;
  likeDisabled: boolean;
  /** The live event, for a report made from a profile here. */
  eventId: string | null;
  /** After you block or report a guest. */
  onGuestBlocked: (guestId: string) => void;
};

/**
 * The Matches deck: the venue and how many are here on top, the filters in
 * the corner, the guests as a stack of cards to swipe, and pass and like
 * under it, with the likes left on the like button.
 */
export default function MatchesDeck({
  venueName,
  eventTitle,
  peopleCount,
  genderFilter,
  onGenderChange,
  ageMin,
  ageMax,
  onAgeChange,
  filtersActive,
  profiles,
  deckEnd,
  onStartOver,
  onLike,
  onPass,
  onLikeBlocked,
  likesLeft,
  likeDisabled,
  eventId,
  onGuestBlocked,
}: MatchesDeckProps) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const reducedMotion = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const [area, setArea] = useState<{ width: number; height: number }>();
  const filterSheetRef = useRef<MatchesFiltersBottomSheetRef>(null);
  const safetySheetRef = useRef<BottomSheetModal>(null);
  const topCardRef = useRef<SwipeCardHandle>(null);
  // The guest the report/block sheet is about. Kept apart from the top card,
  // which a refresh or a swipe can change while the sheet is open.
  const [safetyGuest, setSafetyGuest] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // The top card's drag, which the card under it and the buttons follow.
  const dragX = useSharedValue(0);
  const passPress = useSharedValue(1);
  const likePress = useSharedValue(1);

  const cardHeight = area ? Math.max(area.height - 8, 0) : 0;
  const cardWidth = area
    ? Math.max(Math.min(area.width - 32, cardHeight * CARD_ASPECT), 0)
    : 0;
  const threshold = Math.max(cardWidth * SWIPE_THRESHOLD, 1);
  // Past the screen's edge whatever the card's tilt.
  const flyDistance = windowWidth + cardWidth;
  const cards = profiles.slice(0, 2);
  const topId = cards[0]?.profile.id ?? null;
  const hasCards = cards.length > 0 && cardWidth > 0;

  // A new top card, or none: the buttons and the card under it ease back
  // from where the last card left them.
  useEffect(() => {
    dragX.set(withTiming(0, { duration: 150, easing: EASE_OUT }));
  }, [topId, dragX]);

  const onAreaLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setArea((old) =>
      old?.width === width && old.height === height ? old : { width, height },
    );
  };

  const handleSwiped = (profile: Profile, direction: SwipeDirection) => {
    if (direction === "right") onLike(profile);
    else onPass(profile);
  };

  const openSafetySheet = (profile: Profile) => {
    setSafetyGuest({ id: profile.id, name: profile.name });
    safetySheetRef.current?.present();
  };

  const animatePress = (press: SharedValue<number>, down: boolean) => {
    press.set(
      withTiming(down ? 0.92 : 1, {
        duration: down ? 100 : 160,
        easing: EASE_OUT,
      }),
    );
  };

  const passButtonStyle = useAnimatedStyle(() => {
    const growth = reducedMotion
      ? 1
      : interpolate(
          dragX.get(),
          [-threshold, 0],
          [1 + BUTTON_GROWTH, 1],
          Extrapolation.CLAMP,
        );
    return { transform: [{ scale: growth * passPress.get() }] };
  });

  const likeButtonStyle = useAnimatedStyle(() => {
    const growth =
      reducedMotion || likeDisabled
        ? 1
        : interpolate(
            dragX.get(),
            [0, threshold],
            [1, 1 + BUTTON_GROWTH],
            Extrapolation.CLAMP,
          );
    return { transform: [{ scale: growth * likePress.get() }] };
  });

  const venueTitle = venueName || eventTitle || t("matchesEventVenue");

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView edges={["top"]} style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.headerSide} />
          <View style={styles.headerTitle}>
            <Text
              numberOfLines={1}
              style={[styles.venue, { color: theme.colorStrong }]}
            >
              {venueTitle}
            </Text>
            <View style={styles.hereRow}>
              <View style={styles.liveDot} />
              <Text style={[styles.hereText, { color: theme.colorMuted }]}>
                {t("matchesHereNow", { count: peopleCount })}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => filterSheetRef.current?.open()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t("matchesFilters")}
            style={[
              styles.headerSide,
              styles.filterButton,
              {
                backgroundColor: theme.backgroundCard,
                borderColor: theme.border,
              },
            ]}
          >
            <SlidersHorizontal size={20} color={theme.colorStrong} />
            {filtersActive ? (
              <View
                style={[
                  styles.filterDot,
                  {
                    backgroundColor: theme.brand,
                    borderColor: theme.backgroundCard,
                  },
                ]}
              />
            ) : null}
          </Pressable>
        </View>

        <View style={styles.deckArea} onLayout={onAreaLayout}>
          {cardWidth > 0 ? (
            <View style={{ width: cardWidth, height: cardHeight }}>
              {hasCards ? (
                // The top card last, so it is drawn over the one under it.
                [...cards].reverse().map((candidate) => {
                  const isTop = candidate.profile.id === topId;
                  return (
                    <SwipeCard
                      key={candidate.profile.id}
                      ref={isTop ? topCardRef : undefined}
                      profile={candidate.profile}
                      isTop={isTop}
                      width={cardWidth}
                      height={cardHeight}
                      flyDistance={flyDistance}
                      dragX={dragX}
                      canLike={!likeDisabled}
                      onSwiped={handleSwiped}
                      onLikeBlocked={onLikeBlocked}
                      onOpenSafety={openSafetySheet}
                    />
                  );
                })
              ) : (
                <DeckEndCard
                  deckEnd={deckEnd}
                  onStartOver={onStartOver}
                  onChangeFilters={() => filterSheetRef.current?.open()}
                />
              )}
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          <Animated.View style={passButtonStyle}>
            <Pressable
              onPress={() => topCardRef.current?.swipe("left")}
              onPressIn={() => animatePress(passPress, true)}
              onPressOut={() => animatePress(passPress, false)}
              disabled={!hasCards}
              accessibilityRole="button"
              accessibilityLabel={t("matchesPass")}
              style={[
                styles.actionButton,
                {
                  backgroundColor: theme.backgroundCard,
                  borderColor: theme.border,
                },
                !hasCards && styles.disabled,
              ]}
            >
              <X size={30} color={theme.colorStrong} strokeWidth={2.5} />
            </Pressable>
          </Animated.View>
          <View style={styles.likeColumn}>
            <Animated.View style={likeButtonStyle}>
              {/* Pressable with no likes left too: it says why nothing happens. */}
              <Pressable
                onPress={() => topCardRef.current?.swipe("right")}
                onPressIn={() => animatePress(likePress, true)}
                onPressOut={() => animatePress(likePress, false)}
                disabled={!hasCards}
                accessibilityRole="button"
                accessibilityLabel={t("matchesLike")}
                accessibilityHint={
                  likesLeft === null
                    ? undefined
                    : t("matchesLikesLeftLabel", { count: likesLeft })
                }
                style={[
                  styles.actionButton,
                  styles.likeButton,
                  {
                    backgroundColor: likeDisabled ? theme.gray5 : theme.brand,
                    borderColor: likeDisabled ? theme.gray5 : theme.brand,
                  },
                  !hasCards && styles.disabled,
                ]}
              >
                <Heart size={30} color="#ffffff" fill="#ffffff" />
              </Pressable>
            </Animated.View>
            {likesLeft === null ? null : (
              <View
                pointerEvents="none"
                style={[
                  styles.likesLeft,
                  {
                    backgroundColor: theme.backgroundCard,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.likesLeftText,
                    {
                      color: likeDisabled ? theme.colorMuted : theme.colorFocus,
                    },
                  ]}
                >
                  {t("matchesLikesLeft", { count: likesLeft })}
                </Text>
              </View>
            )}
          </View>
        </View>
      </SafeAreaView>

      <GuestSafetySheet
        sheetRef={safetySheetRef}
        guest={safetyGuest}
        source="profile"
        eventId={eventId}
        onBlocked={onGuestBlocked}
      />
      <MatchesFiltersBottomSheet
        ref={filterSheetRef}
        genderFilter={genderFilter}
        onGenderChange={onGenderChange}
        ageMin={ageMin}
        ageMax={ageMax}
        onAgeChange={onAgeChange}
      />
    </View>
  );
}

type DeckEndCardProps = {
  deckEnd: DeckEnd;
  onStartOver: () => void;
  onChangeFilters: () => void;
};

function DeckEndCard({
  deckEnd,
  onStartOver,
  onChangeFilters,
}: DeckEndCardProps) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const frame = [
    styles.endCard,
    { backgroundColor: theme.backgroundCard, borderColor: theme.border },
  ];

  if (deckEnd === "loading") {
    return (
      <View style={frame}>
        <LoadingIndicator />
        <Text style={[styles.endSubtitle, { color: theme.colorMuted }]}>
          {t("matchesFindingMore")}
        </Text>
      </View>
    );
  }

  const copy = {
    "seen-everyone": {
      title: t("matchesSeenEveryoneTitle"),
      subtitle: t("matchesSeenEveryoneSubtitle"),
      action: { label: t("matchesSeeAgain"), onPress: onStartOver },
    },
    "liked-everyone": {
      title: t("matchesLikedEveryoneTitle"),
      subtitle: t("matchesLikedEveryoneSubtitle"),
      action: null,
    },
    "no-one-matches": {
      title: t("matchesNoOneMatchesTitle"),
      subtitle: t("matchesNoOneMatchesSubtitle"),
      action: { label: t("matchesChangeFilters"), onPress: onChangeFilters },
    },
  }[deckEnd];

  return (
    <View style={frame}>
      <Image
        source={waitingCapybara}
        style={styles.endPicture}
        contentFit="contain"
        accessible={false}
      />
      <Text style={[styles.endTitle, { color: theme.colorStrong }]}>
        {copy.title}
      </Text>
      <Text style={[styles.endSubtitle, { color: theme.colorMuted }]}>
        {copy.subtitle}
      </Text>
      {copy.action ? (
        <Button onPress={copy.action.onPress} style={styles.endButton}>
          <UIText>{copy.action.label}</UIText>
        </Button>
      ) : null}
    </View>
  );
}

const ACTION_SIZE = 64;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  // The same width on both sides keeps the venue centred.
  headerSide: {
    width: 44,
    height: 44,
  },
  headerTitle: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  venue: {
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  hereRow: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#22c55e",
  },
  hereText: {
    marginLeft: 6,
    fontSize: 12,
    fontWeight: "600",
  },
  filterButton: {
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filterDot: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  deckArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 36,
    paddingTop: 14,
    paddingBottom: 24,
  },
  actionButton: {
    width: ACTION_SIZE,
    height: ACTION_SIZE,
    borderRadius: ACTION_SIZE / 2,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },
  likeButton: {
    shadowColor: "#6747f7",
    shadowOpacity: 0.35,
  },
  disabled: {
    opacity: 0.4,
  },
  likeColumn: {
    alignItems: "center",
  },
  // Sits on the like button's lower edge.
  likesLeft: {
    position: "absolute",
    bottom: -11,
    minWidth: 52,
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  likesLeftText: {
    fontSize: 12,
    fontWeight: "800",
  },
  endCard: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 28,
    gap: 10,
  },
  endPicture: {
    width: "70%",
    maxWidth: 220,
    aspectRatio: 1,
  },
  endTitle: {
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  endSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  endButton: {
    marginTop: 8,
  },
});
