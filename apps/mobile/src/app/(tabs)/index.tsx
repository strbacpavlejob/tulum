import ListingsMap from "@/components/listings-map/listings-map";
import { NearbyEventPrompt } from "@/components/nearby-event/nearby-event-prompt";
import { useVenueFocus } from "@/hooks/use-venue-focus";
import { View } from "react-native";

export default function HomeScreen() {
  // A venue sticker with none of its events on sends the guest here.
  useVenueFocus();
  return (
    <View style={{ flex: 1 }}>
      <ListingsMap />
      <NearbyEventPrompt />
    </View>
  );
}
