import * as SecureStore from "../lib/secureStorage";
import { create } from "zustand";
import type { User } from "@nahiq/api-client";
import { api, setAuthToken } from "../lib/api";

const TOKEN_KEY = "nahiq.access_token";
const USER_KEY = "nahiq.user";
const ONBOARDED_KEY = "nahiq.onboarded";

interface LocationState {
  city: string;
  area: string | null;
}

interface AuthState {
  token: string | null;
  user: User | null;
  location: LocationState;
  onboarded: boolean;
  hydrated: boolean;
  /** Load persisted session (SecureStore) on app start. */
  hydrate: () => Promise<void>;
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  setLocation: (area: string | null, city?: string) => void;
  setOnboarded: () => Promise<void>;
}

export const useAuth = create<AuthState>()((set, get) => ({
  token: null,
  user: null,
  location: { city: "Chennai", area: null },
  onboarded: false,
  hydrated: false,

  hydrate: async () => {
    try {
      const [token, userJson, onboarded] = await Promise.all([
        SecureStore.getItemAsync(TOKEN_KEY),
        SecureStore.getItemAsync(USER_KEY),
        SecureStore.getItemAsync(ONBOARDED_KEY),
      ]);
      if (token) {
        setAuthToken(token);
        api.setToken(token);
      }
      set({
        token,
        user: userJson ? (JSON.parse(userJson) as User) : null,
        onboarded: onboarded === "1",
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  signIn: async (token, user) => {
    setAuthToken(token);
    api.setToken(token);
    await Promise.all([
      SecureStore.setItemAsync(TOKEN_KEY, token),
      SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)),
    ]);
    set({ token, user });
  },

  signOut: async () => {
    setAuthToken(null);
    api.setToken(null);
    await Promise.all([
      SecureStore.deleteItemAsync(TOKEN_KEY),
      SecureStore.deleteItemAsync(USER_KEY),
    ]);
    set({ token: null, user: null });
  },

  setLocation: (area, city = "Chennai") =>
    set({ location: { city, area } }),

  setOnboarded: async () => {
    await SecureStore.setItemAsync(ONBOARDED_KEY, "1");
    set({ onboarded: true });
  },
}));

export function useIsLoggedIn(): boolean {
  return useAuth((s) => s.token !== null && s.user !== null);
}

export function currentUser(): User | null {
  return useAuth.getState().user;
}

export function isLoggedInNow(): boolean {
  const s = useAuth.getState();
  return s.token !== null && s.user !== null;
}
