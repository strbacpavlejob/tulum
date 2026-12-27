import { Text } from "@/components/ui/text";
import { useAppTheme } from "@/hooks/use-app-theme";
import { savePendingEvent } from "@/lib/pending-event";
import useStore from "@/store/use-store";
import { useBottomSheetModal } from "@gorhom/bottom-sheet";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  Modal,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { SIGN_IN_PROMPT_COPY } from "./sign-in-prompt-reasons";

const PICTURE_HEIGHT = 132;

/**
 * Asks a signed-out guest to sign in when they tap what needs an account:
 * an event, a heart, the favorites filter, or a tab other than the map
 * (lib/guest-mode), and on an event page opened from a link
 * (components/auth-guard). One for the whole app, opened with the store's
 * openSignInPrompt: a sheet at the bottom, like the app's other prompts,
 * with a capybara for what was tapped.
 */
export function SignInPrompt() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { dismissAll } = useBottomSheetModal();
  const request = useStore((s) => s.signInPrompt);
  const close = useStore((s) => s.closeSignInPrompt);

  if (!request) return null;

  const copy = SIGN_IN_PROMPT_COPY[request.reason];

  // The welcome screen's next step, where the guest picks Google or email.
  // The event they tapped opens once they are in.
  const goToSignIn = (mode: "signUp" | "signIn") => {
    if (request.eventId) savePendingEvent(request.eventId);
    close();
    // An open filters sheet would stay over the sign-in screen.
    dismissAll();
    router.push({ pathname: "/(auth)/sign-in", params: { mode } });
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.root}>
        <BlurView
          intensity={40}
          tint="dark"
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("signInPromptNotNow")}
          onPress={close}
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.gray5 + "66" },
          ]}
        />

        <View
          style={[styles.sheet, { backgroundColor: theme.backgroundStrong }]}
        >
          <Image
            source={copy.image}
            style={styles.picture}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
          <Text
            style={{
              fontSize: 20,
              fontWeight: "700",
              color: theme.colorStrong,
              textAlign: "center",
            }}
          >
            {t(copy.titleKey)}
          </Text>
          <Text
            style={{
              fontSize: 14,
              color: theme.gray6,
              textAlign: "center",
              lineHeight: 20,
            }}
          >
            {t(copy.bodyKey)}
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => goToSignIn("signUp")}
            style={[
              styles.button,
              { backgroundColor: theme.color, marginTop: 8 },
            ]}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#fff" }}>
              {t("signInPromptCreateAccount")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => goToSignIn("signIn")}
            style={[
              styles.button,
              { borderWidth: 1, borderColor: theme.gray5 },
            ]}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "600",
                color: theme.colorStrong,
              }}
            >
              {t("welcomeHaveAccount")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={close}
            style={styles.notNow}
          >
            <Text className="text-sm text-light-gray6 dark:text-dark-gray6">
              {t("signInPromptNotNow")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    width: "100%",
    // On a wide browser window, a phone's width in the middle.
    maxWidth: 480,
    alignSelf: "center",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    gap: 12,
  },
  picture: {
    alignSelf: "center",
    width: PICTURE_HEIGHT * 1.2,
    height: PICTURE_HEIGHT,
  },
  button: {
    padding: 16,
    borderRadius: 50,
    alignItems: "center",
  },
  notNow: { alignItems: "center", paddingVertical: 4 },
});
