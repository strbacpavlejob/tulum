import type { SignInPromptReason } from "@/types/sign-in-prompt";
import type { ImageSource } from "expo-image";

type SignInPromptCopy = {
  // require() gives an asset number on native and { uri, width, height } on
  // web. Every picture is 1.2 times as wide as it is tall.
  image: number | ImageSource;
  titleKey: string;
  bodyKey: string;
};

/** Each prompt's capybara and words, by what the guest tapped. */
export const SIGN_IN_PROMPT_COPY: Record<SignInPromptReason, SignInPromptCopy> =
  {
    event: {
      image: require("@/assets/images/welcome/find.webp"),
      titleKey: "signInPromptEventTitle",
      bodyKey: "signInPromptEventBody",
    },
    favorite: {
      image: require("@/assets/images/onboarding/in-love.webp"),
      titleKey: "signInPromptFavoriteTitle",
      bodyKey: "signInPromptFavoriteBody",
    },
    tickets: {
      image: require("@/assets/images/tulum-no-tickets.webp"),
      titleKey: "signInPromptTicketsTitle",
      bodyKey: "signInPromptTicketsBody",
    },
    matches: {
      image: require("@/assets/images/welcome/swipe.webp"),
      titleKey: "signInPromptMatchesTitle",
      bodyKey: "signInPromptMatchesBody",
    },
    inbox: {
      image: require("@/assets/images/tulum-empty-chat.webp"),
      titleKey: "signInPromptInboxTitle",
      bodyKey: "signInPromptInboxBody",
    },
    profile: {
      image: require("@/assets/images/onboarding/selfie.webp"),
      titleKey: "signInPromptProfileTitle",
      bodyKey: "signInPromptProfileBody",
    },
  };
