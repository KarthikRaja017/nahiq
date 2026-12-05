import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { CHENNAI_AREA_COORDS } from "../lib/chennai";

export interface GeoCoords {
  latitude: number;
  longitude: number;
}

export type LocationSource = "gps" | "manual" | null;
export type LocationStatus = "idle" | "locating" | "ready" | "denied" | "error";

const COORDS_KEY = "nahiq.location_coords";
const LABEL_KEY = "nahiq.location_label";

interface LocationState {
  coords: GeoCoords | null;
  /** Human label shown in the header, e.g. "T. Nagar" or "Current location". */
  label: string | null;
  source: LocationSource;
  status: LocationStatus;
  error: string | null;
  hydrate: () => Promise<void>;
  /** Request foreground permission and read the device GPS position. */
  requestCurrentLocation: () => Promise<boolean>;
  /** Manual pick: an area name from the Chennai list (uses its centre). */
  setManualArea: (area: string) => void;
  /** Manual pick: explicit coordinates with a label. */
  setManualCoords: (coords: GeoCoords, label: string) => void;
  clear: () => Promise<void>;
}

export const useLocation = create<LocationState>()((set, get) => ({
  coords: null,
  label: null,
  source: null,
  status: "idle",
  error: null,

  hydrate: async () => {
    try {
      const [raw, label] = await Promise.all([
        SecureStore.getItemAsync(COORDS_KEY),
        SecureStore.getItemAsync(LABEL_KEY),
      ]);
      if (raw) {
        const coords = JSON.parse(raw) as GeoCoords;
        if (typeof coords.latitude === "number" && typeof coords.longitude === "number") {
          set({ coords, label, source: "gps", status: "ready" });
        }
      }
    } catch {
      // No saved location — stay idle; the user can pick manually.
    }
  },

  requestCurrentLocation: async () => {
    set({ status: "locating", error: null });
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        set({
          status: "denied",
          error: "Location permission denied — pick your area manually instead.",
        });
        return false;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      let label = "Current location";
      try {
        const [place] = await Location.reverseGeocodeAsync(coords);
        const area = place?.district ?? place?.subregion ?? place?.city ?? null;
        if (area) label = area;
      } catch {
        // Reverse-geocoding is best-effort; coordinates still work.
      }
      await Promise.all([
        SecureStore.setItemAsync(COORDS_KEY, JSON.stringify(coords)),
        SecureStore.setItemAsync(LABEL_KEY, label),
      ]);
      set({ coords, label, source: "gps", status: "ready", error: null });
      return true;
    } catch {
      set({
        status: "error",
        error: "Could not get your location — pick your area manually instead.",
      });
      return false;
    }
  },

  setManualArea: (area) => {
    const coords = CHENNAI_AREA_COORDS[area];
    if (!coords) return;
    void Promise.all([
      SecureStore.setItemAsync(COORDS_KEY, JSON.stringify(coords)),
      SecureStore.setItemAsync(LABEL_KEY, area),
    ]);
    set({ coords, label: area, source: "manual", status: "ready", error: null });
  },

  setManualCoords: (coords, label) => {
    void Promise.all([
      SecureStore.setItemAsync(COORDS_KEY, JSON.stringify(coords)),
      SecureStore.setItemAsync(LABEL_KEY, label),
    ]);
    set({ coords, label, source: "manual", status: "ready", error: null });
  },

  clear: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(COORDS_KEY),
      SecureStore.deleteItemAsync(LABEL_KEY),
    ]);
    set({ coords: null, label: null, source: null, status: "idle", error: null });
  },
}));

/** Radius options (km) for the "Near you" list. Default is 4 km. */
export const NEARBY_RADII = [2, 4, 8] as const;
export const DEFAULT_NEARBY_RADIUS_KM = 4;
