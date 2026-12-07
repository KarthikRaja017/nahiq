import * as Location from "expo-location";
import * as SecureStore from "../lib/secureStorage";
import { create } from "zustand";
import { CHENNAI_AREA_COORDS } from "../lib/chennai";
import { useAuth } from "./auth";

export interface GeoCoords {
  latitude: number;
  longitude: number;
}

export type LocationSource = "gps" | "manual" | null;
export type LocationStatus = "idle" | "locating" | "ready" | "denied" | "error";

const COORDS_KEY = "nahiq.location_coords";
const LABEL_KEY = "nahiq.location_label";
const SOURCE_KEY = "nahiq.location_source";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("Location request timed out")), ms);
    promise.then(
      (v) => { clearTimeout(id); resolve(v); },
      (e) => { clearTimeout(id); reject(e); },
    );
  });
}

function resolveSupportedCity(detectedCity: string | null): string {
  if (detectedCity && /coimbatore/i.test(detectedCity)) return "Coimbatore";
  return "Chennai";
}

interface LocationState {
  coords: GeoCoords | null;
  /** Human label shown in the header, e.g. "T. Nagar" or "Current location". */
  label: string | null;
  source: LocationSource;
  status: LocationStatus;
  hydrated: boolean;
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
  hydrated: false,
  error: null,

  hydrate: async () => {
    try {
      const [raw, label, savedSource] = await Promise.all([
        SecureStore.getItemAsync(COORDS_KEY),
        SecureStore.getItemAsync(LABEL_KEY),
        SecureStore.getItemAsync(SOURCE_KEY),
      ]);
      if (raw) {
        const coords = JSON.parse(raw) as GeoCoords;
        if (typeof coords.latitude === "number" && typeof coords.longitude === "number") {
          const source: LocationSource = savedSource === "manual" ? "manual" : "gps";
          set({ coords, label, source, status: "ready", hydrated: true });
          if (label) useAuth.getState().setLocation(label, resolveSupportedCity(label));
          return;
        }
      }
    } catch {
      // No saved location — stay idle; the user can pick manually.
    }
    set({ hydrated: true });
  },

  requestCurrentLocation: async () => {
    if (get().status === "locating") return false;
    set({ status: "locating", error: null });
    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!servicesEnabled) {
        set({
          status: "error",
          error: "Device GPS / Location Services is turned off — enable it in phone settings or pick an area manually.",
        });
        return false;
      }
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        set({
          status: "denied",
          error: perm.canAskAgain
            ? "Location permission denied — tap again to allow or pick your area manually."
            : "Location permission is disabled — enable Location for Expo Go in phone Settings, or pick your area manually.",
        });
        return false;
      }

      let pos: Location.LocationObject | null = null;
      try {
        pos = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          10_000,
        );
      } catch {
        pos = await Location.getLastKnownPositionAsync({ maxAge: 300_000, requiredAccuracy: 1000 }).catch(() => null);
        if (!pos) {
          pos = await withTimeout(
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
            6_000,
          );
        }
      }
      if (!pos) throw new Error("No position returned");

      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      let label = "Current location";
      let detectedCity: string | null = null;
      try {
        const [place] = await Location.reverseGeocodeAsync(coords);
        detectedCity = place?.city ?? place?.subregion ?? null;
        const area = place?.district || place?.subregion || place?.name || place?.city || null;
        if (area) label = area;
      } catch {
        // Reverse-geocoding is best-effort; coordinates still work.
      }
      await Promise.all([
        SecureStore.setItemAsync(COORDS_KEY, JSON.stringify(coords)),
        SecureStore.setItemAsync(LABEL_KEY, label),
        SecureStore.setItemAsync(SOURCE_KEY, "gps"),
      ]);
      useAuth.getState().setLocation(label, resolveSupportedCity(detectedCity));
      set({ coords, label, source: "gps", status: "ready", error: null });
      return true;
    } catch {
      set({
        status: "error",
        error: "Could not get your GPS location — pick your area manually instead.",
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
      SecureStore.setItemAsync(SOURCE_KEY, "manual"),
    ]);
    useAuth.getState().setLocation(area, "Chennai");
    set({ coords, label: area, source: "manual", status: "ready", error: null });
  },

  setManualCoords: (coords, label) => {
    void Promise.all([
      SecureStore.setItemAsync(COORDS_KEY, JSON.stringify(coords)),
      SecureStore.setItemAsync(LABEL_KEY, label),
      SecureStore.setItemAsync(SOURCE_KEY, "manual"),
    ]);
    useAuth.getState().setLocation(label, resolveSupportedCity(label));
    set({ coords, label, source: "manual", status: "ready", error: null });
  },

  clear: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(COORDS_KEY),
      SecureStore.deleteItemAsync(LABEL_KEY),
      SecureStore.deleteItemAsync(SOURCE_KEY),
    ]);
    set({ coords: null, label: null, source: null, status: "idle", error: null });
  },
}));

/** Radius options (km) for the "Near you" list. Default is 4 km. */
export const NEARBY_RADII = [2, 4, 8] as const;
export const DEFAULT_NEARBY_RADIUS_KM = 4;
