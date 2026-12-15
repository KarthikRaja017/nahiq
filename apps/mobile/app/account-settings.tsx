import React, { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { Text } from "../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../src/lib/api";
import { isLoggedInNow, useAuth } from "../src/store/auth";
import { usePreferences } from "../src/store/preferences";
import { C, EmptyState, ErrorView, LoadingView, PrimaryButton, styles } from "../src/components/ui";

const DIETS = [
  { value: "veg", label: "Veg" },
  { value: "non_veg", label: "Non-veg" },
  { value: "vegan", label: "Vegan" },
  { value: "jain", label: "Jain" },
] as const;

export default function AccountSettings() {
  const router = useRouter();
  const loggedIn = isLoggedInNow();
  const signOut = useAuth((s) => s.signOut);
  const prefs = usePreferences((s) => s.notifications);
  const setNotification = usePreferences((s) => s.setNotification);
  const query = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => api.getMyProfile(),
    enabled: loggedIn,
  });
  const [diet, setDiet] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (query.data) setDiet(query.data.dietary_preference ?? null);
  }, [query.data]);

  if (!loggedIn) {
    return (
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        <EmptyState
          title="Log in to change settings"
          body="Account settings are saved to your account."
          actionLabel="Log in"
          onAction={() => router.push("/(auth)/login")}
        />
      </View>
    );
  }
  if (query.isPending) return <LoadingView />;
  if (query.isError) return <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const saveDiet = async (value: string | null) => {
    setDiet(value);
    setError(null);
    setSaved(false);
    try {
      await api.updateMyProfile({ dietary_preference: value ?? undefined });
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleSignOut = () => {
    Alert.alert("Log out?", "You can log back in any time.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: () => {
          void signOut().then(() => router.replace("/(auth)/login"));
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Account Settings</Text>

      <Text style={[styles.sectionTitle, { marginTop: 20 }]}>Dietary preference</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {DIETS.map((d) => (
          <Pressable
            key={d.value}
            onPress={() => void saveDiet(diet === d.value ? null : d.value)}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: diet === d.value ? C.primaryPurple : C.border,
              backgroundColor: diet === d.value ? C.lavender : "#FFFFFF",
            }}
          >
            <Text style={{ fontWeight: "600", color: C.text, fontSize: 14 }}>{d.label}</Text>
          </Pressable>
        ))}
      </View>
      {saved ? <Text style={{ fontSize: 13, color: C.success, fontWeight: "700", marginTop: 8 }}>Saved.</Text> : null}
      {error ? <Text style={[styles.fieldError, { marginTop: 8 }]}>{error}</Text> : null}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Notifications</Text>
      {(
        [
          ["orderUpdates", "Order updates", "Accepted, preparing, ready for pickup."],
          ["promotions", "Promotions", "Offers and discounts from NahiQ and nearby restaurants."],
          ["newRestaurants", "New restaurants", "When a new restaurant starts taking pickup orders near you."],
        ] as const
      ).map(([key, title, body]) => (
        <Pressable
          key={key}
          onPress={() => setNotification(key, !prefs[key])}
          style={[styles.card, { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 12 }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{title}</Text>
            <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 3 }}>{body}</Text>
          </View>
          <Text style={{ fontWeight: "800", color: prefs[key] ? C.primaryPurple : C.textSecondary }}>
            {prefs[key] ? "On" : "Off"}
          </Text>
        </Pressable>
      ))}
      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8 }}>
        These preferences are stored on this device. Push notifications are not wired to a provider yet.
      </Text>

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Account</Text>
      <PrimaryButton label="Edit my profile" variant="outline" onPress={() => router.push("/my-profile")} style={{ marginTop: 10 }} />
      <PrimaryButton label="Saved locations" variant="outline" onPress={() => router.push("/saved-locations")} style={{ marginTop: 10 }} />
      <PrimaryButton label="Request account deletion" variant="outline" onPress={() => router.push("/delete-account")} style={{ marginTop: 10 }} />
      <PrimaryButton label="Log out" variant="outline" onPress={handleSignOut} style={{ marginTop: 10 }} />
    </ScrollView>
  );
}
