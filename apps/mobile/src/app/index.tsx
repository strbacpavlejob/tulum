import { ARRIVAL_SOURCE } from "@/components/arrival/arrival-model";
import ArrivalScreen from "@/components/arrival/arrival-screen";
import { useArrivalCheck } from "@/components/arrival/use-arrival-check";
import { Button } from "@/components/ui/button";
import LoadingIndicator from "@/components/loading-indicator";
import { fetchGuestMe } from "@/lib/api";
import { signedInHomeHref } from "@/lib/pending-join";
import useStore from "@/store/use-store";
import { useAuth } from "@clerk/expo";
import { Redirect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

export default function Index() {
  const { isSignedIn, isLoaded, getToken } = useAuth();
  const guestMode = useStore((s) => s.guestMode);
  const { t } = useTranslation();
  // On the web app's plain address: is the guest at an event that is on?
  // Asked before the welcome and before the app.
  const arrival = useArrivalCheck();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [checkError, setCheckError] = useState(false);

  const checkOnboarding = useCallback(() => {
    if (!isLoaded || !isSignedIn) return;
    setCheckError(false);
    setOnboardingChecked(false);

    getToken()
      .then((token) => {
        if (!token) throw new Error("No auth token");
        return fetchGuestMe(token);
      })
      .then(({ isOnboardingComplete }) => {
        console.log("[index] isOnboardingComplete:", isOnboardingComplete);
        setOnboardingComplete(isOnboardingComplete);
        setOnboardingChecked(true);
      })
      .catch((err) => {
        console.error("[index] fetchGuestMe failed:", err);
        setCheckError(true);
        setOnboardingChecked(true);
      });
  }, [isLoaded, isSignedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    checkOnboarding();
  }, [checkOnboarding]);

  if (arrival.state.step !== "done") {
    return <ArrivalScreen arrival={arrival} />;
  }

  if (!isLoaded) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <LoadingIndicator />
      </View>
    );
  }

  if (!isSignedIn) {
    // At a venue the arrival check found: straight to the ways to sign
    // in; the event is kept, and joined once they are in.
    const { joinEventId } = arrival.state;
    if (joinEventId) {
      return (
        <Redirect
          href={{
            pathname: "/(auth)/sign-in",
            params: { join: joinEventId, src: ARRIVAL_SOURCE, mode: "signUp" },
          }}
        />
      );
    }
    // A guest who chose to look around first goes back to the map.
    return <Redirect href={guestMode ? "/(tabs)" : "/(auth)/sign-in"} />;
  }

  if (!onboardingChecked) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <LoadingIndicator />
      </View>
    );
  }

  if (checkError) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <Text
          style={{
            color: "white",
            fontSize: 16,
            marginBottom: 16,
            textAlign: "center",
          }}
        >
          {t("serverUnreachable")}
        </Text>
        <Button
          onPress={checkOnboarding}
          className="px-6 rounded-xl"
          style={{ backgroundColor: "#6C47FF" }}
        >
          <Text style={{ color: "white", fontWeight: "700" }}>
            {t("retry")}
          </Text>
        </Button>
      </View>
    );
  }

  // An event joined from its page before sign-in comes first.
  return onboardingComplete ? (
    <Redirect href={signedInHomeHref()} />
  ) : (
    <Redirect href="/(auth)/onboarding" />
  );
}
