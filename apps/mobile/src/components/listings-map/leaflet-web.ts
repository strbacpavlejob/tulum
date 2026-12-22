import { createRoot, type Root } from "react-dom/client";
import darkStyle from "@/components/map/styles/dark.json";
import lightStyle from "@/components/map/styles/light.json";
import { LATITUDE_DELTA, LONGITUDE_DELTA } from "@/constants/map";

const roots = new WeakMap<HTMLElement, Root>();

// Each call mounts a React root, which keeps running (MapMarkerIcon's pulse
// loops included) until unmountDiv is called for its container.
export function renderToDiv(
  element: React.ReactElement,
  size: number,
): HTMLDivElement {
  const container = document.createElement("div");
  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  const root = createRoot(container);
  root.render(element);
  roots.set(container, root);
  return container;
}

// Markercluster adds and removes markers over its 300 ms zoom animation;
// meanwhile the icons it draws render first and load their pictures.
const DRAWN_RENDER_DELAY_MS = 500;

// A divIcon of render(drawn). Its React root is mounted at once, like
// renderToDiv's, so the icon is ready whenever markercluster shows its marker
// (a root made then would show nothing for a while). drawn says whether a
// marker draws the icon: Leaflet calls createIcon when the marker goes on the
// map, or gets this icon while there; call icon.undraw() when it leaves. The
// root renders a change once it has held for DRAWN_RENDER_DELAY_MS.
export function reactDivIcon(
  render: (drawn: boolean) => React.ReactElement,
  size: number,
) {
  const L = (window as any).L;
  const html = renderToDiv(render(false), size);
  const icon = L.divIcon({
    html,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
  let drawn = false;
  let rendered = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const setDrawn = (value: boolean) => {
    drawn = value;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (drawn === rendered) return;
      rendered = drawn;
      roots.get(html)?.render(render(drawn));
    }, DRAWN_RENDER_DELAY_MS);
  };
  icon.createIcon = (oldIcon?: HTMLElement) => {
    setDrawn(true);
    return L.DivIcon.prototype.createIcon.call(icon, oldIcon);
  };
  icon.undraw = () => setDrawn(false);
  return icon;
}

// React warns when a root is unmounted from inside an effect, so this waits
// for the current task to finish.
export function unmountDiv(container: HTMLElement | null | undefined) {
  const root = container && roots.get(container);
  if (!container || !root) return;
  roots.delete(container);
  setTimeout(() => root.unmount());
}

// Gives a marker a new icon and unmounts the root of the one it replaces.
export function setMarkerIcon(marker: any, icon: any) {
  const replaced = marker.getIcon().options.html;
  marker.setIcon(icon);
  unmountDiv(replaced);
}

export let leafletReady: Promise<void> | null = null;

export function loadLeaflet(): Promise<void> {
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((resolve) => {
    const loadScript = (src: string): Promise<void> =>
      new Promise((res) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = () => res();
        document.head.appendChild(s);
      });

    const loadCss = (href: string) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    };

    if ((window as any).L?.markerClusterGroup) {
      resolve();
      return;
    }

    // Leaflet core
    loadCss("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css");
    loadCss(
      "https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css",
    );
    loadCss(
      "https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css",
    );

    const loadAll = async () => {
      if (!(window as any).L) {
        await loadScript("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js");
      }
      await loadScript(
        "https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js",
      );
      resolve();
    };
    loadAll();
  });
  return leafletReady;
}

/* ── Basemap ─────────────────────────────────────────
 * OpenFreeMap's vector tiles of OpenStreetMap (free, no key and no request
 * quota), drawn by MapLibre GL in a Leaflet layer under the pins, with the
 * styles in src/components/map/styles. */

const MAPLIBRE_GL = "https://unpkg.com/maplibre-gl@5.24.0/dist";
const MAPLIBRE_GL_LEAFLET =
  "https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js";

// The highest zoom of the web maps. Set it on the map itself: the basemap
// layer, unlike a tile layer, sets no zoom limits, and markercluster throws
// on a map without one.
export const MAP_MAX_ZOOM = 19;

/**
 * Whether this browser can give MapLibre a WebGL context. MapLibre throws
 * while mounting without one, and Leaflet can't remove a layer whose mount
 * failed, so the maps check first (same check as the host's lib/webgl.ts).
 */
function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return false;
    // Hand the context back: browsers allow only a few at a time.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Couldn't load ${src}`));
    document.head.appendChild(script);
  });
}

let mapLibreReady: Promise<boolean> | null = null;

// Loads MapLibre GL and its Leaflet layer; call it once Leaflet is loaded.
// Resolves false without WebGL or when a script didn't load: the map then
// shows its pins on the style's background color.
export function loadMapLibre(): Promise<boolean> {
  if (mapLibreReady) return mapLibreReady;
  mapLibreReady = (async () => {
    if (!supportsWebGL()) return false;
    const w = window as any;
    if (!w.maplibregl) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `${MAPLIBRE_GL}/maplibre-gl.css`;
      document.head.appendChild(link);
      await loadScript(`${MAPLIBRE_GL}/maplibre-gl.js`);
    }
    // The adapter reads the L and maplibregl globals.
    if (!w.L.maplibreGL) await loadScript(MAPLIBRE_GL_LEAFLET);
    return true;
  })().catch(() => {
    // Let the next map try again.
    mapLibreReady = null;
    return false;
  });
  return mapLibreReady;
}

/** The light or dark style's background color. */
export function mapBackground(isDark: boolean): string {
  const style: any = isDark ? darkStyle : lightStyle;
  return style.layers.find((layer: any) => layer.type === "background").paint[
    "background-color"
  ];
}

// The light or dark basemap as a Leaflet layer; loadMapLibre must have
// resolved true.
export function baseMapLayer(isDark: boolean) {
  const L = (window as any).L;
  return L.maplibreGL({
    // A copy: MapLibre may change the object, and several maps share it.
    style: structuredClone(isDark ? darkStyle : lightStyle),
    // Phone screens go up to 3x; drawing at 2x keeps the GPU work down.
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  });
}

export const INITIAL_REGION = {
  longitude: 20.4573,
  latitude: 44.8156,
  latitudeDelta: LATITUDE_DELTA,
  longitudeDelta: LONGITUDE_DELTA,
};

export const ACTIVE_PIN_ZOOM = 16;

export const DEFAULT_MARKER_ICON_SIZE = 64;

export const SELECTED_MARKER_ICON_SIZE = 88;

export function getMarkerIconSize(isSelected: boolean) {
  return isSelected ? SELECTED_MARKER_ICON_SIZE : DEFAULT_MARKER_ICON_SIZE;
}
