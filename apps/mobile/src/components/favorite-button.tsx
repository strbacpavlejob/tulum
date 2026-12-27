import { setEventFavorite } from "@/lib/api";
import { useAppTheme } from "@/hooks/use-app-theme";
import useStore from "@/store/use-store";
import { useAuth } from "@clerk/expo";
import { Heart } from "lucide-react-native";
import React, { useState, useEffect, useRef } from "react";
import { TouchableOpacity } from "react-native";

interface FavoriteButtonProps {
  isFavorite: boolean;
  eventId?: string | number;
  size?: number;
  onPress?: () => void;
  customTheme?: any;
}

const FavoriteButton = ({
  isFavorite,
  eventId,
  size = 24,
  onPress,
  customTheme,
}: FavoriteButtonProps) => {
  const theme = useAppTheme();
  const { updateEventFavorite, openSignInPrompt } = useStore();
  const { getToken, isSignedIn } = useAuth();
  const [favorite, setFavorite] = useState(isFavorite);
  // One request at a time, so quick taps can't reach the server out of order.
  const saving = useRef(false);

  useEffect(() => {
    setFavorite(isFavorite);
  }, [isFavorite]);
  const defaultColor = customTheme ? customTheme.color : theme.color;

  const handlePress = async () => {
    if (saving.current) return;
    // Favorites belong to an account: a guest without one is asked to sign in.
    if (!isSignedIn) {
      openSignInPrompt({
        reason: "favorite",
        eventId: eventId != null ? String(eventId) : undefined,
      });
      return;
    }
    const next = !favorite;
    setFavorite(next);
    if (eventId != null) {
      saving.current = true;
      try {
        const token = await getToken();
        if (!token) {
          setFavorite(!next);
          return;
        }
        const result = await setEventFavorite(token, eventId, next);
        setFavorite(result.isFavorite);
        updateEventFavorite(String(eventId), result.isFavorite);
      } catch {
        // revert on error
        setFavorite(!next);
      } finally {
        saving.current = false;
      }
    }
    if (onPress) onPress();
  };

  return (
    <TouchableOpacity onPress={handlePress} activeOpacity={0.7} hitSlop={4}>
      <Heart
        color={defaultColor}
        fill={favorite ? defaultColor : "transparent"}
        size={size}
      />
    </TouchableOpacity>
  );
};

export default FavoriteButton;
