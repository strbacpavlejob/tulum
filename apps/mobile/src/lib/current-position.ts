import * as Location from "expo-location";
import { Platform } from "react-native";

/**
 * Where the device is now. Read positions with this, not
 * Location.getCurrentPositionAsync: on the web, expo-location accepts any
 * position the browser has kept (maximumAge: Infinity), so every read after
 * the first returned the first one, and the location gates never saw a guest
 * arrive. Web reads ask for a new position; native reads are unchanged.
 */
export function getCurrentPosition(
  options: Location.LocationOptions = {},
): Promise<Location.LocationObject> {
  if (Platform.OS !== "web") return Location.getCurrentPositionAsync(options);
  // expo-location's web code passes these on to
  // navigator.geolocation.getCurrentPosition, over its own maximumAge.
  const webOptions: Location.LocationOptions & PositionOptions = {
    ...options,
    maximumAge: 0,
  };
  return Location.getCurrentPositionAsync(webOptions);
}
