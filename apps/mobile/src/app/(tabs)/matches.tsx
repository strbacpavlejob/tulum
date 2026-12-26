import MatchModal from "@/components/match-modal";
import MatchesDeck, { type DeckEnd } from "@/components/matches/matches-deck";
import {
  EmptyMatchesView,
  LoadingStateView,
  LocationRequiredView,
  LockedStateView,
} from "@/components/matches/matches-eligibility-views";
import {
  createMatchSwipe,
  fetchSwipeableProfiles,
  createEventSession,
  CheckInRefusedError,
  GuestUnavailableError,
  type SwipeFilters,
  type SwipeableResponse,
} from "@/lib/api";
import { useTranslation } from "react-i18next";
import { Profile } from "@/types/profile";
import type { GenderFilter } from "@/types/user";
import { useAuth } from "@clerk/expo";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { toast } from "sonner-native";
import useStore from "@/store/use-store";
import {
  PROFILE_REFRESH_INTERVAL_MS,
  DECK_PAGE_SIZE,
  DECK_PREFETCH_CARDS,
  FILTER_RELOAD_DELAY_MS,
  AGE_FILTER_MAX,
  AGE_FILTER_MIN,
  calculateEffectiveLikeLimit,
  EligibilityState,
  SwipeCandidate,
  LikeStats,
  applyProfileFilters,
  filtersKey,
  toSwipeCandidates,
  withId,
} from "@/components/matches/matches-model";
import { useMatchesEligibility } from "@/components/matches/use-matches-eligibility";

// The API filters the deck it sends; an API from before paging sent everyone
// at the event, so the deck is filtered here as well. Between a filter change
// and the deck it loads, this also narrows the deck shown at once.

export default function MatchesScreen() {
  const { t } = useTranslation();
  const { userId, getToken } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const lookingForGenderFromProfile = useStore(
    (s) => s.user?.lookingForGender ?? "everyone",
  );

  const {
    eligibility,
    setEligibility,
    liveTicket,
    userCoords,
    setUserCoords,
    locationDenied,
    checkLocation,
    checkTickets,
    checkInPositionRef,
  } = useMatchesEligibility();

  // ── Swipe state ────────────────────────────────────────────────────────────
  const [profiles, setProfiles] = useState<SwipeCandidate[]>([]);
  const [eventId, setEventId] = useState<string | null>(null);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  // Guests swiped this round, liked or passed: off the deck until "See them
  // again" starts the next round with the guests passed.
  const [swipedIds, setSwipedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Likes sent and not answered yet: they count against the likes left.
  const [pendingLikeIds, setPendingLikeIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [matchedProfile, setMatchedProfile] = useState<Profile | null>(null);
  const [matchId, setMatchId] = useState<number | null>(null);
  const [showMatch, setShowMatch] = useState(false);
  const [genderFilter, setGenderFilter] = useState<GenderFilter>(
    lookingForGenderFromProfile,
  );
  const [ageRange, setAgeRange] = useState({
    min: AGE_FILTER_MIN,
    max: AGE_FILTER_MAX,
  });
  const [likeStats, setLikeStats] = useState<LikeStats>({
    likesUsed: 0,
    likeLimit: 0,
    eligibleGuestCount: 0,
  });
  // Your visibility is hidden: Matches is paused for you (the API sends no
  // profiles).
  const [selfHidden, setSelfHidden] = useState(false);
  // Guests you blocked or reported here. The API leaves them out from then
  // on; this also drops them from an answer that was already on its way.
  const blockedIdsRef = useRef(new Set<string>());
  // Guests here shown to you, before the filters: tells an event with nobody
  // yet from filters that leave nobody. Null until the first answer.
  const [presentGuestCount, setPresentGuestCount] = useState<number | null>(
    null,
  );
  // The deck loads a page at a time: more follow while hasMoreProfiles, from
  // deckCursorRef, where the loaded deck ends. Guests who check in later come
  // after that end too: the API orders them by when they arrived, after the
  // guests who were here before you.
  const [hasMoreProfiles, setHasMoreProfiles] = useState(false);
  const hasMoreProfilesRef = useRef(false);
  const deckCursorRef = useRef<string | null>(null);
  // Each full load replaces the deck: a page asked for before it is dropped.
  const deckGenerationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const loadedFiltersKeyRef = useRef<string | null>(null);
  // False when the deck came whole, without an end_cursor: from an API from
  // before paging, or one reading it whole until the paging migration is
  // applied. Such a deck loads whole at every refresh, as before, so guests
  // who check in later show up.
  const pagedDeckRef = useRef(true);

  useEffect(() => {
    setGenderFilter(lookingForGenderFromProfile);
  }, [lookingForGenderFromProfile]);

  const filteredProfiles = useMemo(() => {
    return applyProfileFilters(
      profiles,
      genderFilter,
      ageRange.min,
      ageRange.max,
    );
  }, [profiles, genderFilter, ageRange.min, ageRange.max]);

  // The cards left, in the API's order: guests not liked yet and not swiped
  // this round. A like is final, so a guest liked never comes back.
  const deckProfiles = useMemo(
    () =>
      filteredProfiles.filter(
        (candidate) =>
          !candidate.likedByMe && !swipedIds.has(candidate.profile.id),
      ),
    [filteredProfiles, swipedIds],
  );

  const eventIdRef = useRef<string | null>(null);
  eventIdRef.current = eventId;
  const filteredProfilesRef = useRef<SwipeCandidate[]>([]);
  filteredProfilesRef.current = filteredProfiles;
  const deckLengthRef = useRef(0);
  deckLengthRef.current = deckProfiles.length;
  const checkedInEventIdRef = useRef<string | null>(null);
  const loadingProfilesRef = useRef(false);
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const genderFilterRef = useRef(genderFilter);
  genderFilterRef.current = genderFilter;
  const ageRangeRef = useRef(ageRange);
  ageRangeRef.current = ageRange;

  const swipeFilters = useMemo<SwipeFilters>(
    () => ({
      genderFilter,
      ageMin: ageRange.min,
      ageMax: ageRange.max,
    }),
    [genderFilter, ageRange.min, ageRange.max],
  );

  const likesLeft = Math.max(
    0,
    likeStats.likeLimit - likeStats.likesUsed - pendingLikeIds.size,
  );
  const isLikeDisabled = likesLeft === 0;

  const liveEventId = liveTicket?.event_id;

  // hasMoreProfiles, also for the refresh, which runs outside renders.
  const setMoreProfiles = useCallback((more: boolean) => {
    hasMoreProfilesRef.current = more;
    setHasMoreProfiles(more);
  }, []);

  // The filters on now, as the API takes them.
  const currentFilters = useCallback(
    (): SwipeFilters => ({
      genderFilter: genderFilterRef.current,
      ageMin: ageRangeRef.current.min,
      ageMax: ageRangeRef.current.max,
    }),
    [],
  );

  // The counts in an answer: the like limit and how many guests are here.
  // If the filters changed while it loaded, its like counts are for the old
  // ones; those of the deck loaded for the new filters come next.
  const syncDeckCounts = useCallback(
    (
      data: SwipeableResponse,
      requestedFilters: SwipeFilters,
      fallback?: { likesUsed: number; eligibleGuestCount: number },
    ) => {
      setPresentGuestCount(
        typeof data.present_guest_count === "number"
          ? data.present_guest_count
          : data.profiles.length,
      );
      if (filtersKey(requestedFilters) !== filtersKey(currentFilters())) {
        return;
      }
      setLikeStats((prev) => {
        const likesUsed =
          typeof data.likes_used === "number"
            ? data.likes_used
            : (fallback?.likesUsed ?? prev.likesUsed);
        const eligibleGuestCount =
          typeof data.eligible_guest_count === "number"
            ? data.eligible_guest_count
            : (fallback?.eligibleGuestCount ?? prev.eligibleGuestCount);
        const likeLimit = Math.max(
          calculateEffectiveLikeLimit(eligibleGuestCount, likesUsed),
          typeof data.like_limit === "number" ? data.like_limit : 0,
        );
        return { likesUsed, likeLimit, eligibleGuestCount };
      });
    },
    [currentFilters],
  );

  // ── Load swipeable profiles once eligible ─────────────────────────────────
  // The first page of the deck, for the filters on now. It replaces the deck.
  // When the API refuses the check-in, nothing loads, and it resolves to the
  // screen to show instead.
  const loadProfiles = useCallback(async (): Promise<
    EligibilityState | undefined
  > => {
    if (!userId || loadingProfilesRef.current) return;
    loadingProfilesRef.current = true;
    setLoadingProfiles(true);
    deckGenerationRef.current += 1;
    // The API filters the deck, and counts eligible guests and the like
    // limit for these filters, as when you like someone.
    const requestedFilters = currentFilters();
    loadedFiltersKeyRef.current = filtersKey(requestedFilters);
    try {
      const token = await getTokenRef.current();
      if (!token) return;
      const activeEventId = liveEventId;
      // Ensure the backend records this user's active event session (check-in)
      const position = checkInPositionRef.current;
      if (
        activeEventId &&
        position &&
        checkedInEventIdRef.current !== activeEventId
      ) {
        try {
          await createEventSession(token, activeEventId, position);
          checkedInEventIdRef.current = activeEventId;
        } catch (error) {
          // The API checks the ticket, the time and the position as this
          // screen does. When it refuses, the screen for its reason shows
          // rather than a deck whose swipes would fail.
          if (error instanceof CheckInRefusedError) {
            return error.reason === "too_far" ||
              error.reason === "no_venue_location"
              ? "location_required"
              : "locked";
          }
          // Other failures: still try to load profiles.
        }
      }
      const data = await fetchSwipeableProfiles(
        token,
        activeEventId,
        requestedFilters,
        { limit: DECK_PAGE_SIZE },
      );

      setSelfHidden(data.visibility === "hidden");

      // The new deck keeps this round's swipes: swipedIds still leaves
      // those guests out of it.
      const nextProfiles = toSwipeCandidates(
        data.profiles,
        data.event_title,
        blockedIdsRef.current,
      );

      setEventId(data.event_id ?? activeEventId ?? null);
      setProfiles(nextProfiles);
      pagedDeckRef.current = data.end_cursor != null;
      deckCursorRef.current = data.end_cursor ?? null;
      setMoreProfiles(Boolean(data.next_cursor));

      const nextFiltered = applyProfileFilters(
        nextProfiles,
        genderFilterRef.current,
        ageRangeRef.current.min,
        ageRangeRef.current.max,
      );

      syncDeckCounts(data, requestedFilters, {
        likesUsed: nextProfiles.filter((candidate) => candidate.likedByMe)
          .length,
        eligibleGuestCount: nextFiltered.length,
      });
    } catch {
      // Keep empty state on error
    } finally {
      setLoadingProfiles(false);
      loadingProfilesRef.current = false;
    }
  }, [
    userId,
    liveEventId,
    currentFilters,
    syncDeckCounts,
    setMoreProfiles,
    checkInPositionRef,
  ]);

  // The next page, after the end of the loaded deck. Once the whole deck is
  // loaded, the refresh asks the same way for guests who checked in since.
  const loadMoreProfiles = useCallback(async () => {
    const cursor = deckCursorRef.current;
    if (!userId || loadingMoreRef.current || loadingProfilesRef.current) {
      return;
    }
    if (!cursor) {
      setMoreProfiles(false);
      return;
    }
    loadingMoreRef.current = true;
    const generation = deckGenerationRef.current;
    try {
      const token = await getTokenRef.current();
      if (!token) return;
      const requestedFilters = currentFilters();
      const data = await fetchSwipeableProfiles(
        token,
        liveEventId,
        requestedFilters,
        { cursor, limit: DECK_PAGE_SIZE },
      );
      // A full load replaced the deck this page would continue.
      if (generation !== deckGenerationRef.current) return;

      const page = toSwipeCandidates(
        data.profiles,
        data.event_title,
        blockedIdsRef.current,
      );
      setProfiles((prev) => {
        const loadedIds = new Set(prev.map((c) => c.profile.id));
        const added = page.filter((c) => !loadedIds.has(c.profile.id));
        return added.length > 0 ? [...prev, ...added] : prev;
      });
      setSelfHidden(data.visibility === "hidden");
      deckCursorRef.current = data.end_cursor ?? cursor;
      setMoreProfiles(Boolean(data.next_cursor));
      syncDeckCounts(data, requestedFilters);
    } catch {
      // Tried again at the next swipe, or the next refresh.
    } finally {
      loadingMoreRef.current = false;
    }
  }, [userId, liveEventId, currentFilters, syncDeckCounts, setMoreProfiles]);

  // Every PROFILE_REFRESH_INTERVAL_MS while the tab is shown. The deck loads
  // again only while it is empty, so a deck you are going through isn't
  // replaced. Once it is loaded to its end, the refresh asks from there for
  // guests who checked in since, and gets the counts with them. Before that,
  // it reads the counts alone; the pages still to come bring the rest.
  const refreshDeck = useCallback(async () => {
    if (!userId || loadingProfilesRef.current || loadingMoreRef.current) {
      return;
    }
    if (filteredProfilesRef.current.length === 0 || !pagedDeckRef.current) {
      await loadProfiles();
      return;
    }
    if (!hasMoreProfilesRef.current && deckCursorRef.current) {
      await loadMoreProfiles();
      return;
    }
    const generation = deckGenerationRef.current;
    try {
      const token = await getTokenRef.current();
      if (!token) return;
      const requestedFilters = currentFilters();
      const data = await fetchSwipeableProfiles(
        token,
        liveEventId,
        requestedFilters,
        { limit: 0 },
      );
      if (generation !== deckGenerationRef.current) return;

      setSelfHidden(data.visibility === "hidden");
      syncDeckCounts(data, requestedFilters);
      // A page that failed to load while the deck ran short.
      if (
        hasMoreProfilesRef.current &&
        deckLengthRef.current <= DECK_PREFETCH_CARDS
      ) {
        void loadMoreProfiles();
      }
    } catch {
      // Tried again at the next refresh.
    }
  }, [
    userId,
    liveEventId,
    currentFilters,
    syncDeckCounts,
    loadProfiles,
    loadMoreProfiles,
  ]);

  useEffect(() => {
    checkTickets();
  }, [checkTickets]);
  useEffect(() => {
    if (eligibility !== "eligible") return;
    void loadProfiles().then((refusedTo) => {
      if (refusedTo) setEligibility(refusedTo);
    });
  }, [eligibility, loadProfiles, setEligibility]);

  // The API filters the deck: other filters load it again, once the slider
  // or the gender choice has settled, and after a load already on its way.
  useEffect(() => {
    if (eligibility !== "eligible" || loadingProfiles) return;
    if (filtersKey(swipeFilters) === loadedFiltersKeyRef.current) return;
    const id = setTimeout(() => {
      void loadProfiles();
    }, FILTER_RELOAD_DELAY_MS);
    return () => clearTimeout(id);
  }, [eligibility, loadingProfiles, swipeFilters, loadProfiles]);

  // Near the end of the deck, the next page loads. (filteredProfiles.length:
  // a page of guests already liked adds no card, so the next one is asked
  // for then too.)
  useEffect(() => {
    if (eligibility !== "eligible" || !hasMoreProfiles) return;
    if (deckProfiles.length > DECK_PREFETCH_CARDS) return;
    void loadMoreProfiles();
  }, [
    eligibility,
    hasMoreProfiles,
    deckProfiles.length,
    filteredProfiles.length,
    loadMoreProfiles,
  ]);

  // The refresh runs while the tab is shown and the app is in front, and at
  // once on coming back to either, so guests who checked in meanwhile are
  // there without waiting for the next round. The tab stays mounted behind
  // the others, which is why it stops while another one is shown.
  useFocusEffect(
    useCallback(() => {
      if (eligibility !== "eligible") return;
      void refreshDeck();
      const id = setInterval(() => {
        if (AppState.currentState === "active") void refreshDeck();
      }, PROFILE_REFRESH_INTERVAL_MS);
      const appStateSubscription = AppState.addEventListener(
        "change",
        (state) => {
          if (state === "active") void refreshDeck();
        },
      );
      return () => {
        clearInterval(id);
        appStateSubscription.remove();
      };
    }, [eligibility, refreshDeck]),
  );

  // ── Swipe handlers ─────────────────────────────────────────────────────────
  // The guest is gone for you: you blocked or reported them, or they are no
  // longer visible to you.
  const removeProfile = useCallback((guestId: string) => {
    setProfiles((prev) =>
      prev.filter((candidate) => candidate.profile.id !== guestId),
    );
  }, []);

  const handleGuestBlocked = useCallback(
    (guestId: string) => {
      blockedIdsRef.current.add(guestId);
      removeProfile(guestId);
    },
    [removeProfile],
  );

  const handleLikeBlocked = () => {
    toast(t("matchesNoLikesLeft"));
  };

  // A pass is recorded, but nothing waits on it: a guest passed stays off
  // the deck for this round whether or not it reached the API.
  const handlePass = (profile: Profile) => {
    setSwipedIds((ids) => withId(ids, profile.id, true));
    const swipeEventId = eventIdRef.current;
    void (async () => {
      try {
        const token = await getTokenRef.current();
        if (!token || !swipeEventId) return;
        await createMatchSwipe(
          token,
          profile.id,
          swipeEventId,
          false,
          swipeFilters,
        );
      } catch (err) {
        if (err instanceof GuestUnavailableError) removeProfile(profile.id);
      }
    })();
  };

  // The card is already gone; when the like doesn't go through, the guest
  // comes back on top.
  const handleLike = async (profile: Profile) => {
    setSwipedIds((ids) => withId(ids, profile.id, true));
    setPendingLikeIds((ids) => withId(ids, profile.id, true));
    const undoSwipe = () =>
      setSwipedIds((ids) => withId(ids, profile.id, false));

    let isMutualMatch = false;
    let mutualMatchId: number | null = null;
    let reachedLimitAfterLike = false;
    try {
      const token = await getToken();
      const swipeEventId = eventIdRef.current;
      if (!token || swipeEventId == null) {
        undoSwipe();
        toast.error(t("matchesRetrySoon"));
        return;
      }

      const result = await createMatchSwipe(
        token,
        profile.id,
        swipeEventId,
        true,
        swipeFilters,
      );

      const likesUsed =
        typeof result.likes_used === "number"
          ? result.likes_used
          : likeStats.likesUsed + 1;
      const eligibleGuestCount =
        typeof result.eligible_guest_count === "number"
          ? result.eligible_guest_count
          : filteredProfiles.length;

      const calculatedLikeLimit = calculateEffectiveLikeLimit(
        eligibleGuestCount,
        likesUsed,
      );
      const nextLikeLimit = Math.max(
        calculatedLikeLimit,
        typeof result.like_limit === "number" ? result.like_limit : 0,
      );

      setLikeStats({
        likesUsed,
        likeLimit: nextLikeLimit,
        eligibleGuestCount,
      });

      reachedLimitAfterLike = likesUsed >= nextLikeLimit;

      setProfiles((prev) =>
        prev.map((candidate) =>
          candidate.profile.id === profile.id
            ? { ...candidate, likedByMe: true }
            : candidate,
        ),
      );

      isMutualMatch = result.matched;
      mutualMatchId = result.match_id;
    } catch (err) {
      if (err instanceof GuestUnavailableError) {
        removeProfile(profile.id);
        toast(t("guestUnavailable"));
        return;
      }
      undoSwipe();
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("Like limit reached")) {
        toast(t("matchesNoLikesLeft"));
        // The API counted likes this screen hadn't: read its counts again.
        void refreshDeck();
        return;
      }
      toast.error(t("matchesRetrySoon"));
      return;
    } finally {
      setPendingLikeIds((ids) => withId(ids, profile.id, false));
    }

    if (isMutualMatch) {
      setMatchedProfile(profile);
      setMatchId(mutualMatchId);
      setShowMatch(true);
    }

    if (reachedLimitAfterLike) {
      toast(t("matchesLastLike"));
    }
  };

  // The next round: the guests passed come back. Likes still on their way
  // stay off the deck.
  const startOver = () => {
    setSwipedIds(new Set(pendingLikeIds));
  };

  // What the deck shows once it has no cards.
  const deckEnd: DeckEnd = hasMoreProfiles
    ? "loading"
    : filteredProfiles.length === 0
      ? "no-one-matches"
      : filteredProfiles.some(
            (candidate) =>
              !candidate.likedByMe && !pendingLikeIds.has(candidate.profile.id),
          )
        ? "seen-everyone"
        : "liked-everyone";

  const filtersActive =
    genderFilter !== lookingForGenderFromProfile ||
    ageRange.min !== AGE_FILTER_MIN ||
    ageRange.max !== AGE_FILTER_MAX;

  // ── Render ─────────────────────────────────────────────────────────────────

  // The match modal is drawn over whichever view shows (BUG-043). Inside
  // the deck, a refresh that left the deck empty unmounted it while open.
  return (
    <>
      {renderView()}
      <MatchModal
        visible={showMatch}
        profile={matchedProfile}
        matchId={matchId}
        onClose={() => setShowMatch(false)}
      />
    </>
  );

  function renderView() {
    if (eligibility === "checking") {
      return <LoadingStateView />;
    }

    if (eligibility === "locked") {
      return (
        <LockedStateView
          topInset={insets.top}
          bottomInset={insets.bottom}
          title={t("matchesLocked")}
          subtitle={t("matchesLockedSubtitle")}
          buttonText={t("matchesUnlockButton")}
          onUnlock={() => router.push("/tickets")}
        />
      );
    }

    if (eligibility === "location_required" && liveTicket) {
      return (
        <LocationRequiredView
          liveTicket={liveTicket}
          userCoords={userCoords}
          setUserCoords={setUserCoords}
          topInset={insets.top}
          bottomInset={insets.bottom}
          locationDenied={locationDenied}
          onBypass={() => setEligibility("eligible")}
          onCheckLocation={() => checkLocation(liveTicket)}
        />
      );
    }

    // Before the loading view, so the refresh every 30 s doesn't flash it.
    if (eligibility === "eligible" && selfHidden) {
      return (
        <LockedStateView
          topInset={insets.top}
          bottomInset={insets.bottom}
          title={t("matchesHiddenTitle")}
          subtitle={t("matchesHiddenSubtitle")}
          buttonText={t("matchesHiddenButton")}
          onUnlock={() => router.push("/profile")}
        />
      );
    }

    // Only the first load: a deck that filters left empty stays on screen,
    // filters and all, while the deck for new filters loads.
    if (
      eligibility === "eligible" &&
      loadingProfiles &&
      profiles.length === 0 &&
      presentGuestCount === null
    ) {
      return <LoadingStateView />;
    }

    // Nobody here yet. With guests here whom the filters leave out, the deck
    // shows instead, so the filters can be changed.
    if (!profiles.length && !presentGuestCount) {
      return (
        <EmptyMatchesView
          topInset={insets.top}
          bottomInset={insets.bottom}
          title={t("matchesNobodyHereTitle")}
          subtitle={t("matchesNobodyHereSubtitle")}
        />
      );
    }

    return (
      <MatchesDeck
        venueName={liveTicket?.venue_name ?? ""}
        eventTitle={liveTicket?.event_title ?? ""}
        peopleCount={
          presentGuestCount ??
          Math.max(filteredProfiles.length, likeStats.eligibleGuestCount)
        }
        genderFilter={genderFilter}
        onGenderChange={setGenderFilter}
        ageMin={ageRange.min}
        ageMax={ageRange.max}
        onAgeChange={setAgeRange}
        filtersActive={filtersActive}
        profiles={deckProfiles}
        deckEnd={deckEnd}
        onStartOver={startOver}
        onLike={handleLike}
        onPass={handlePass}
        onLikeBlocked={handleLikeBlocked}
        likesLeft={likesLeft}
        likeDisabled={isLikeDisabled}
        eventId={eventId}
        onGuestBlocked={handleGuestBlocked}
      />
    );
  }
}
