import useStore from "@/store/use-store";
import { useAuth } from "@clerk/expo";
import React, { PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

type AuthGuardProps = PropsWithChildren<{
  /** The event on the page: it opens again once the guest has signed in. */
  eventId?: string;
}>;

/**
 * Shows a page to a signed-out guest, such as an event opened from a shared
 * link, without letting them use it: a tap anywhere opens the sign-in
 * prompt (components/sign-in-prompt), the one the rest of the app shows.
 */
export function AuthGuard({ children, eventId }: AuthGuardProps) {
  const { isLoaded, isSignedIn } = useAuth();
  const { t } = useTranslation();
  const openSignInPrompt = useStore((s) => s.openSignInPrompt);

  if (!isLoaded) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View className="flex-1">
      {children}

      {!isSignedIn && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("signInPromptEventTitle")}
          onPress={() => openSignInPrompt({ reason: "event", eventId })}
          style={StyleSheet.absoluteFill}
          className="z-[9999] elevation-[9999] bg-transparent"
        />
      )}
    </View>
  );
}
