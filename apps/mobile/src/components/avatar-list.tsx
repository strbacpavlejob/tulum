import { Text } from "@/components/ui/text";
import { useAppTheme } from "@/hooks/use-app-theme";
import React from "react";
import { Image } from "expo-image";
import { User } from "lucide-react-native";
import { View } from "react-native";

interface AvatarListProps {
  avatars: { name: string; uri: string | null }[];
  /** Guests going who aren't in avatars: grey heads, then the "+N". */
  hiddenCount?: number;
}

/** Heads drawn; everyone after them counts in the "+N". */
const MAX_HEADS = 3;
/** The "You" row event details adds while your attend is on its way. */
const LOCAL_YOU_URI = "__local_you__";

/**
 * Overlapping heads of the guests going: the ones you may see first, then a
 * grey head for each one the list leaves out (someone not going sees none),
 * and "+N" for the rest. A guest without a photo gets a grey head too.
 */
export const AvatarList = ({ avatars, hiddenCount = 0 }: AvatarListProps) => {
  const theme = useAppTheme();
  const photos = avatars
    .slice(0, MAX_HEADS)
    .map((user) => (user.uri === LOCAL_YOU_URI ? null : user.uri));
  const heads = [
    ...photos,
    ...Array<null>(Math.min(hiddenCount, MAX_HEADS - photos.length)).fill(null),
  ];
  const extraCount = avatars.length + hiddenCount - heads.length;

  return (
    <View className="flex-row">
      {heads.map((uri, idx) => (
        <View
          key={idx}
          className="w-10 h-10 items-center justify-center rounded-full border-2 overflow-hidden bg-light-gray3 dark:bg-dark-gray3"
          style={{
            marginLeft: idx === 0 ? 0 : -20,
            borderColor: theme.background,
          }}
        >
          {uri ? (
            <Image
              source={{ uri }}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              cachePolicy="disk"
            />
          ) : (
            <User size={20} color={theme.gray6} />
          )}
        </View>
      ))}
      {extraCount > 0 && (
        <View
          className="w-10 h-10 items-center justify-center rounded-full border-2 overflow-hidden bg-light-gray3 dark:bg-dark-gray3"
          style={{ marginLeft: -20, borderColor: theme.background }}
        >
          <Text className="text-xs font-semibold text-light-gray11 dark:text-dark-gray11">
            {`+${extraCount}`}
          </Text>
        </View>
      )}
    </View>
  );
};
