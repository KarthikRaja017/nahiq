import React, { useEffect } from "react";
import { Image, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "../src/store/auth";
import { C, LoadingView } from "../src/components/ui";

/**
 * Splash / entry route. Shows the NahiQ logo while the persisted session
 * loads, then routes to onboarding (first run) or the home tabs.
 */
export default function Index() {
  const hydrated = useAuth((s) => s.hydrated);
  const onboarded = useAuth((s) => s.onboarded);

  useEffect(() => {
    // Keep the branded splash visible briefly while hydration finishes.
  }, []);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, backgroundColor: C.primaryPurple, alignItems: "center", justifyContent: "center" }}>
        <Image
          source={require("../assets/nahiq-logo.png")}
          style={{ width: 220, height: 74 }}
          resizeMode="contain"
        />
        <LoadingView />
      </View>
    );
  }

  if (!onboarded) return <Redirect href="/(auth)/onboarding" />;
  return <Redirect href="/(tabs)" />;
}
