import { useAppTheme } from "@/hooks/use-app-theme";
import { LocateFixed } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, View } from "react-native";

/** The Home map's round button that centers the map on the guest. */
export function LocateButton({
  locating,
  onPress,
}: {
  locating: boolean;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <View className="items-end px-4" pointerEvents="box-none">
      <Pressable
        onPress={onPress}
        disabled={locating}
        accessibilityRole="button"
        accessibilityLabel={t("showMyLocation")}
        className="h-12 w-12 items-center justify-center rounded-full border border-light-gray4 bg-light-background075 dark:border-dark-gray4 dark:bg-dark-background075"
        style={{
          shadowColor: "#000",
          shadowOpacity: 0.15,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        }}
      >
        {locating ? (
          <ActivityIndicator size="small" color={theme.gray10} />
        ) : (
          <LocateFixed size={20} color={theme.gray10} />
        )}
      </Pressable>
    </View>
  );
}
