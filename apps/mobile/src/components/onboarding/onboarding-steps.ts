import type { ImageSource } from "expo-image";
import { LookingForGender } from "@/types/user";

export const FIRST_NAME_MAX_LENGTH = 50;

export const GENDER_OPTIONS: {
  labelKey: string;
  value: "male" | "female" | "other";
}[] = [
  { labelKey: "onboardingGenderMan", value: "male" },
  { labelKey: "onboardingGenderWoman", value: "female" },
  { labelKey: "onboardingGenderOther", value: "other" },
];

export const LOOKING_FOR_GENDER_OPTIONS: {
  labelKey: string;
  value: LookingForGender;
}[] = [
  { labelKey: "onboardingInterestedMen", value: "male" },
  { labelKey: "onboardingInterestedWomen", value: "female" },
  { labelKey: "onboardingInterestedEveryone", value: "everyone" },
];

export const STEP_IDS = [
  "name",
  "birthday",
  "gender",
  "lookingForGender",
  "photo",
] as const;

export const TOTAL_STEPS = STEP_IDS.length;

// The capybara above each step's question. require() gives an asset number on
// native and { uri, width, height } on web.
export const STEP_MASCOTS: Record<
  (typeof STEP_IDS)[number],
  number | ImageSource
> = {
  name: require("@/assets/images/onboarding/name-tag.webp"),
  birthday: require("@/assets/images/onboarding/birthday.webp"),
  gender: require("@/assets/images/onboarding/identify-as.webp"),
  lookingForGender: require("@/assets/images/onboarding/in-love.webp"),
  photo: require("@/assets/images/onboarding/selfie.webp"),
};

export const STEP_MASCOT_MAX_HEIGHT = 180;
// Below this the mascot is a speck, so it's left out.
export const STEP_MASCOT_MIN_HEIGHT = 64;

export const STEP_CONTENT_STYLE = {
  paddingHorizontal: 20,
  paddingTop: 20,
  paddingBottom: 20,
};
