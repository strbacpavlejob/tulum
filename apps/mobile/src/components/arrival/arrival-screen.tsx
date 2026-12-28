import Logo from "@/components/illustrations/logo";
import LanguageSelector from "@/components/language-selector";
import LoadingIndicator from "@/components/loading-indicator";
import { Button } from "@/components/ui/button";
import { WELCOME_COLORS } from "@/components/welcome/welcome-slides";
import { FREDOKA, fredoka, type FredokaWeight } from "@/lib/fredoka";
import { useAuth } from "@clerk/expo";
import { useFonts } from "expo-font";
import { Image } from "expo-image";
import { ChevronRight, MapPin } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { VenueHere } from "./arrival-model";
import type { useArrivalCheck } from "./use-arrival-check";

const findPicture = require("@/assets/images/welcome/find.webp");

// Set here because ui/button's sm: height would win over a class on wide
// web screens.
const PILL_STYLE = { height: 54, borderRadius: 999 };
const LIVE_GREEN = "#a8ffb2";

type ArrivalCheck = ReturnType<typeof useArrivalCheck>;

/** The venue's picture in a circle, or its first letter without one. */
function VenueAvatar({ venue, size }: { venue: VenueHere; size: number }) {
  const uri = venue.picture ?? venue.event.picture;
  const circle = { width: size, height: size, borderRadius: size / 2 };
  return uri ? (
    <Image
      source={{ uri }}
      style={[circle, styles.avatar, { borderWidth: size >= 100 ? 4 : 2 }]}
      contentFit="cover"
      accessibilityIgnoresInvertColors
    />
  ) : (
    <View
      style={[
        circle,
        styles.avatar,
        styles.avatarFallback,
        { borderWidth: size >= 100 ? 4 : 2 },
      ]}
    >
      <Text
        style={{
          fontFamily: FREDOKA.bold,
          fontSize: size * 0.42,
          color: WELCOME_COLORS.white,
        }}
      >
        {venue.name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/**
 * The arrival check's screens (use-arrival-check), in the welcome's colours:
 * the loading logo while it looks, "Enable location", "Are you at X?" for
 * one venue, and "Where are you right now?" with a button per venue.
 */
export default function ArrivalScreen({ arrival }: { arrival: ArrivalCheck }) {
  const { state } = arrival;
  const { t, i18n } = useTranslation();
  const { isLoaded, isSignedIn } = useAuth();
  // Google's Fredoka with đ and Đ added, as on the welcome.
  const [fontsLoaded] = useFonts({
    Fredoka_500Medium: require("@/assets/fonts/Fredoka_500Medium.ttf"),
    Fredoka_600SemiBold: require("@/assets/fonts/Fredoka_600SemiBold.ttf"),
    Fredoka_700Bold: require("@/assets/fonts/Fredoka_700Bold.ttf"),
  });

  if (state.step === "done") return null;
  if (state.step === "checking" || !fontsLoaded) {
    // The app's usual loading screen, as before the check.
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <LoadingIndicator />
      </View>
    );
  }

  const font = (weight: FredokaWeight) => fredoka(weight, i18n.language);
  const title = [styles.title, font("bold")];
  const body = [styles.body, font("medium")];
  const buttonLabel = [styles.buttonLabel, font("semiBold")];

  const secondaryButton = (label: string, onPress: () => void) => (
    <Button
      onPress={onPress}
      className="mt-2 bg-transparent shadow-none active:opacity-80"
      style={PILL_STYLE}
    >
      <Text style={[buttonLabel, { color: WELCOME_COLORS.white }]}>
        {label}
      </Text>
    </Button>
  );

  let content: React.ReactNode;
  let actions: React.ReactNode;
  if (state.step === "ask") {
    content = (
      <>
        <Image
          source={findPicture}
          style={styles.picture}
          contentFit="contain"
          accessibilityLabel="Tulum capybara mascot reading a map"
        />
        <Text style={title}>{t("arrivalAskTitle")}</Text>
        <Text style={body}>{t("arrivalAskBody")}</Text>
      </>
    );
    actions = (
      <>
        <Button
          disabled={state.locating}
          onPress={arrival.enableLocation}
          className="flex-row items-center justify-center gap-2 bg-white active:opacity-80"
          style={PILL_STYLE}
        >
          {state.locating ? (
            <ActivityIndicator color={WELCOME_COLORS.purple} />
          ) : (
            <MapPin size={20} color={WELCOME_COLORS.ink} />
          )}
          <Text style={[buttonLabel, { color: WELCOME_COLORS.ink }]}>
            {state.locating ? t("arrivalLocating") : t("arrivalEnableLocation")}
          </Text>
        </Button>
        {secondaryButton(
          t("arrivalContinueWithout"),
          arrival.continueWithoutLocation,
        )}
        <Text style={[styles.note, font("medium")]}>
          {t("arrivalLocationNote")}
        </Text>
      </>
    );
  } else if (state.venues.length === 1) {
    const [venue] = state.venues;
    content = (
      <>
        <VenueAvatar venue={venue} size={132} />
        <View style={styles.liveChip}>
          <View style={styles.liveDot} />
          <Text style={[styles.liveLabel, font("semiBold")]}>
            {t("eventLiveNow")}
          </Text>
        </View>
        <Text style={title}>
          {t("arrivalConfirmTitle", { venue: venue.name })}
        </Text>
        <Text style={body} numberOfLines={2}>
          {venue.event.title}
        </Text>
      </>
    );
    actions = (
      <>
        <Button
          onPress={() => arrival.chooseVenue(venue)}
          className="bg-white active:opacity-80"
          style={PILL_STYLE}
        >
          <Text style={[buttonLabel, { color: WELCOME_COLORS.ink }]}>
            {t("arrivalConfirmYes")}
          </Text>
        </Button>
        {secondaryButton(t("arrivalSomewhereElse"), arrival.somewhereElse)}
      </>
    );
  } else {
    content = (
      <>
        <Text style={title}>{t("arrivalPickTitle")}</Text>
        <Text style={body}>{t("arrivalPickBody")}</Text>
        <View style={styles.venueList}>
          {state.venues.map((venue) => (
            <Pressable
              key={venue.id}
              accessibilityRole="button"
              accessibilityLabel={`${venue.name}, ${venue.event.title}`}
              onPress={() => arrival.chooseVenue(venue)}
              style={({ pressed }) => [
                styles.venueButton,
                pressed && styles.venueButtonPressed,
              ]}
            >
              <VenueAvatar venue={venue} size={52} />
              <View style={styles.venueText}>
                <Text
                  style={[styles.venueName, font("semiBold")]}
                  numberOfLines={1}
                >
                  {venue.name}
                </Text>
                <Text
                  style={[styles.venueEvent, font("medium")]}
                  numberOfLines={1}
                >
                  {venue.event.title}
                </Text>
              </View>
              <ChevronRight size={22} color={WELCOME_COLORS.softWhite} />
            </Pressable>
          ))}
        </View>
      </>
    );
    actions = secondaryButton(
      t("arrivalSomewhereElse"),
      arrival.somewhereElse,
    );
  }

  return (
    <View style={styles.screen}>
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
          {/* A signed-in guest's language is in their settings. */}
          {isLoaded && !isSignedIn ? <LanguageSelector /> : null}
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.content}>{content}</View>
          <View style={styles.actions}>{actions}</View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: WELCOME_COLORS.purple },
  safeArea: { flex: 1 },
  topBar: {
    // Over the content, so the language list opens on top of it.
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
  scroll: { flexGrow: 1, justifyContent: "space-between" },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  actions: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
  },
  picture: { width: 240, height: 200, marginBottom: 8 },
  title: {
    fontSize: 28,
    lineHeight: 34,
    color: WELCOME_COLORS.white,
    textAlign: "center",
    marginTop: 12,
  },
  body: {
    fontSize: 17,
    lineHeight: 24,
    color: WELCOME_COLORS.softWhite,
    textAlign: "center",
    marginTop: 8,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: WELCOME_COLORS.softWhite,
    textAlign: "center",
    marginTop: 8,
  },
  buttonLabel: { fontSize: 17 },
  avatar: { borderColor: WELCOME_COLORS.white },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.18)",
  },
  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(26, 11, 74, 0.35)",
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: LIVE_GREEN,
  },
  liveLabel: { fontSize: 13, color: WELCOME_COLORS.white },
  venueList: { width: "100%", gap: 12, marginTop: 24 },
  venueButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 16,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.35)",
    backgroundColor: "rgba(255, 255, 255, 0.12)",
  },
  venueButtonPressed: { backgroundColor: "rgba(255, 255, 255, 0.24)" },
  venueText: { flex: 1, minWidth: 0 },
  venueName: { fontSize: 17, lineHeight: 22, color: WELCOME_COLORS.white },
  venueEvent: {
    fontSize: 13,
    lineHeight: 18,
    color: WELCOME_COLORS.softWhite,
  },
});
