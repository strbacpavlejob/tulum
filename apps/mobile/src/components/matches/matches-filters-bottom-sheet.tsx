import { Button } from "@/components/ui/button";
import { RangeSlider } from "@/components/ui/range-slider";
import { Text as UIText } from "@/components/ui/text";
import { useAppTheme } from "@/hooks/use-app-theme";
import type { GenderFilter } from "@/types/user";
import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import React, { forwardRef, useImperativeHandle, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { AGE_FILTER_MAX, AGE_FILTER_MIN } from "./matches-model";

export type MatchesFiltersBottomSheetRef = {
  open: () => void;
  close: () => void;
};

type MatchesFiltersBottomSheetProps = {
  genderFilter: GenderFilter;
  onGenderChange: (value: GenderFilter) => void;
  ageMin: number;
  ageMax: number;
  onAgeChange: (next: { min: number; max: number }) => void;
};

const GENDER_OPTIONS: { labelKey: string; value: GenderFilter }[] = [
  { labelKey: "onboardingInterestedEveryone", value: "everyone" },
  { labelKey: "onboardingInterestedMen", value: "male" },
  { labelKey: "onboardingInterestedWomen", value: "female" },
  { labelKey: "onboardingGenderOther", value: "other" },
];

/**
 * Who the Matches deck shows: gender and age. The deck follows each change
 * as it is made; the button only closes the sheet.
 */
export const MatchesFiltersBottomSheet = forwardRef<
  MatchesFiltersBottomSheetRef,
  MatchesFiltersBottomSheetProps
>(({ genderFilter, onGenderChange, ageMin, ageMax, onAgeChange }, ref) => {
  const { t } = useTranslation();
  const modalRef = useRef<BottomSheetModal>(null);
  const theme = useAppTheme();
  const section = [
    styles.section,
    { backgroundColor: theme.backgroundCard, borderColor: theme.border },
  ];

  useImperativeHandle(
    ref,
    () => ({
      open: () => modalRef.current?.present(),
      close: () => modalRef.current?.close(),
    }),
    [],
  );

  return (
    <BottomSheetModal
      ref={modalRef}
      enablePanDownToClose
      backdropComponent={(props) => (
        <BottomSheetBackdrop
          {...props}
          opacity={0.4}
          appearsOnIndex={0}
          disappearsOnIndex={-1}
          pressBehavior="close"
        />
      )}
      backgroundStyle={{ backgroundColor: theme.background }}
      handleIndicatorStyle={{ backgroundColor: theme.gray5 }}
      footerComponent={(props) => (
        <BottomSheetFooter {...props} bottomInset={8}>
          <View style={[styles.footer, { backgroundColor: theme.background }]}>
            <Button onPress={() => modalRef.current?.close()}>
              <UIText className="font-extrabold">
                {t("matchesApplyFilters")}
              </UIText>
            </Button>
          </View>
        </BottomSheetFooter>
      )}
    >
      <BottomSheetScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={[styles.title, { color: theme.colorStrong }]}>
          {t("matchesFilters")}
        </Text>

        <Text style={[styles.question, { color: theme.colorStrong }]}>
          {t("matchesFilterWho")}
        </Text>
        <View style={section}>
          <View style={styles.options}>
            {GENDER_OPTIONS.map((option) => {
              const active = genderFilter === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => onGenderChange(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  style={[
                    styles.option,
                    active
                      ? {
                          backgroundColor: theme.colorStrong,
                          borderColor: theme.colorStrong,
                        }
                      : { borderColor: theme.border },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      {
                        color: active ? theme.colorInverse : theme.colorStrong,
                      },
                    ]}
                  >
                    {t(option.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={[styles.question, { color: theme.colorStrong }]}>
          {t("matchesFilterAge")}
        </Text>
        <View style={section}>
          <Text style={[styles.value, { color: theme.colorStrong }]}>
            {t("matchesFilterAgeRange", { min: ageMin, max: ageMax })}
          </Text>
          <RangeSlider
            minimumValue={AGE_FILTER_MIN}
            maximumValue={AGE_FILTER_MAX}
            values={{ min: ageMin, max: ageMax }}
            onValueChange={onAgeChange}
            minimumTrackColor={theme.colorStrong}
            maximumTrackColor={theme.gray5}
            thumbColor={theme.colorStrong}
            thumbBorderColor={theme.colorStrong}
          />
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});

MatchesFiltersBottomSheet.displayName = "MatchesFiltersBottomSheet";

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    // Room for the footer's button.
    paddingBottom: 96,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },
  question: {
    marginTop: 22,
    marginBottom: 10,
    fontSize: 17,
    fontWeight: "700",
  },
  section: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  options: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  option: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  optionText: {
    fontSize: 14,
    fontWeight: "600",
  },
  value: {
    fontSize: 15,
    fontWeight: "700",
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
});
