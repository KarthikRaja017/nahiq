import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface SavedLocation {
  id: string;
  label: string;
  area: string;
  city: string;
}

interface PreferencesState {
  favouriteRestaurantIds: string[];
  recentlyViewedIds: string[];
  searchHistory: string[];
  savedLocations: SavedLocation[];
  notifications: { orderUpdates: boolean; promotions: boolean; newRestaurants: boolean };
  toggleFavourite: (id: string) => void;
  addRecentlyViewed: (id: string) => void;
  addSearchHistory: (term: string) => void;
  clearSearchHistory: () => void;
  addSavedLocation: (loc: Omit<SavedLocation, "id">) => void;
  removeSavedLocation: (id: string) => void;
  setNotification: (key: keyof PreferencesState["notifications"], value: boolean) => void;
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      favouriteRestaurantIds: [],
      recentlyViewedIds: [],
      searchHistory: [],
      savedLocations: [],
      notifications: { orderUpdates: true, promotions: false, newRestaurants: false },

      toggleFavourite: (id) =>
        set((s) => ({
          favouriteRestaurantIds: s.favouriteRestaurantIds.includes(id)
            ? s.favouriteRestaurantIds.filter((x) => x !== id)
            : [...s.favouriteRestaurantIds, id],
        })),

      addRecentlyViewed: (id) =>
        set((s) => ({
          recentlyViewedIds: [id, ...s.recentlyViewedIds.filter((x) => x !== id)].slice(0, 10),
        })),

      addSearchHistory: (term) => {
        const t = term.trim();
        if (!t) return;
        set((s) => ({
          searchHistory: [t, ...s.searchHistory.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 10),
        }));
      },

      clearSearchHistory: () => set({ searchHistory: [] }),

      addSavedLocation: (loc) =>
        set((s) => ({
          savedLocations: [...s.savedLocations, { ...loc, id: `${Date.now()}` }],
        })),

      removeSavedLocation: (id) =>
        set((s) => ({ savedLocations: s.savedLocations.filter((x) => x.id !== id) })),

      setNotification: (key, value) =>
        set((s) => ({ notifications: { ...s.notifications, [key]: value } })),
    }),
    {
      name: "nahiq.preferences",
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
