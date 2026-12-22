import React, { useEffect, useRef, useState } from "react";
import { Text } from "@/components/ui/text";
import {
  baseMapLayer,
  loadMapLibre,
  mapBackground,
  MAP_MAX_ZOOM,
  renderToDiv,
  unmountDiv,
} from "@/components/listings-map/leaflet-web";
import { useAppTheme } from "@/hooks/use-app-theme";
import { Linking, useColorScheme, View } from "react-native";
import { ArrowUpRight } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import useStore from "@/store/use-store";
import MapMarkerIcon from "./map-marker-icon";

interface MiniMapProps {
  latitude: number;
  longitude: number;
  address?: string;
  height?: number;
  markerTitle?: string;
}

let leafletReady: Promise<void> | null = null;

function loadLeaflet(): Promise<void> {
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((resolve) => {
    if ((window as any).L) {
      resolve();
      return;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(link);
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.onload = () => resolve();
    document.head.appendChild(script);
  });
  return leafletReady;
}

export const MiniMap = ({
  latitude,
  longitude,
  height = 150,
}: MiniMapProps) => {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const colorScheme = useColorScheme();
  const storeTheme = useStore((s) => s.settings.theme);
  const isDark =
    storeTheme === "dark" ||
    (storeTheme === "system" && colorScheme === "dark");
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const baseMapRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let map: any;
    // The marker's React root, unmounted with the map.
    let markerEl: HTMLDivElement | undefined;
    loadLeaflet().then(() => {
      const L = (window as any).L;
      if (!mapContainerRef.current || mapInstanceRef.current) return;

      map = L.map(mapContainerRef.current, {
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        touchZoom: false,
        boxZoom: false,
        keyboard: false,
        maxZoom: MAP_MAX_ZOOM,
      }).setView([latitude, longitude], 14);

      // Add marker
      const markerSize = 64;
      markerEl = renderToDiv(
        <MapMarkerIcon size="md" isSelected={true} />,
        markerSize,
      );

      const icon = L.divIcon({
        html: markerEl,
        className: "",
        iconSize: [markerSize, markerSize],
        iconAnchor: [markerSize / 2, markerSize / 2],
      });

      const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;

      map.on("click", () => Linking.openURL(mapsUrl));
      L.marker([latitude, longitude], { icon })
        .addTo(map)
        .on("click", () => Linking.openURL(mapsUrl));

      mapInstanceRef.current = map;
      setMapReady(true);
    });

    return () => {
      if (map) {
        map.remove();
        mapInstanceRef.current = null;
        baseMapRef.current = null;
        setMapReady(false);
      }
      unmountDiv(markerEl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latitude, longitude]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!mapReady || !map) return;
    map.getContainer().style.background = mapBackground(isDark);

    let cancelled = false;
    loadMapLibre().then((loaded) => {
      if (cancelled || !loaded || mapInstanceRef.current !== map) return;
      baseMapRef.current?.remove();
      baseMapRef.current = baseMapLayer(isDark).addTo(map);
    });
    return () => {
      cancelled = true;
    };
  }, [isDark, mapReady]);

  return (
    <View className="w-full" style={{ height, position: "relative" }}>
      <div
        ref={mapContainerRef}
        style={{
          width: "100%",
          height: "100%",
          borderRadius: 16,
          overflow: "hidden",
          cursor: "pointer",
          position: "relative",
          zIndex: 1,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: "rgba(0, 0, 0, 0.72)",
          zIndex: 1000,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.25,
          shadowRadius: 6,
          elevation: 3,
        }}
      >
        <Text
          style={{
            fontSize: 12,
            fontWeight: "600",
            color: "#fff",
          }}
        >
          {t("openInMaps")}
        </Text>
        <ArrowUpRight size={12} color="#fff" />
      </View>
    </View>
  );
};
