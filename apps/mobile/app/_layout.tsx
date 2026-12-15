import React, { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { fontAssets, fonts } from "../src/theme/fonts";
import { isNetworkError } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { useLocation } from "../src/store/location";

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, err) => failureCount < 1 && !isNetworkError(err),
      staleTime: 30_000,
    },
  },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const hydrate = useAuth((s) => s.hydrate);
  const hydrated = useAuth((s) => s.hydrated);
  const hydrateLocation = useLocation((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
    void hydrateLocation();
  }, [hydrate, hydrateLocation]);

  useEffect(() => {
    if (hydrated && (fontsLoaded || fontError)) void SplashScreen.hideAsync();
  }, [hydrated, fontsLoaded, fontError]);

  // Hold the splash until Manrope is ready so text never flashes in the
  // system font; on a font error, fall through rather than hang.
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <BottomSheetModalProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, headerTitleStyle: { fontFamily: fonts.extrabold } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="restaurant/[id]" options={{ headerShown: true, title: "Restaurant" }} />
            <Stack.Screen name="cart" options={{ headerShown: true, title: "Your cart" }} />
            <Stack.Screen name="route-planner" options={{ headerShown: true, title: "On the way" }} />
            <Stack.Screen name="group/[token]" options={{ headerShown: true, title: "Group order" }} />
            <Stack.Screen name="checkout" options={{ headerShown: true, title: "Checkout" }} />
            <Stack.Screen name="orders/[id]" options={{ headerShown: true, title: "Order details" }} />
            <Stack.Screen name="favourites" options={{ headerShown: true, title: "Favourites" }} />
            <Stack.Screen name="help" options={{ headerShown: true, title: "Help & support" }} />
            <Stack.Screen name="privacy" options={{ headerShown: true, title: "Privacy policy" }} />
            <Stack.Screen name="terms" options={{ headerShown: true, title: "Terms" }} />
            <Stack.Screen name="delete-account" options={{ headerShown: true, title: "Delete account" }} />
            <Stack.Screen name="saved-locations" options={{ headerShown: true, title: "Saved locations" }} />
            <Stack.Screen name="notifications" options={{ headerShown: true, title: "Notifications" }} />
          </Stack>
        </QueryClientProvider>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}
