import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../src/lib/api";
import { isLoggedInNow } from "../src/store/auth";
import { C, EmptyState, ErrorView, LoadingView, PrimaryButton, styles } from "../src/components/ui";

const DIETS = [
  { value: "veg", label: "Veg" },
  { value: "non_veg", label: "Non-veg" },
  { value: "vegan", label: "Vegan" },
  { value: "jain", label: "Jain" },
] as const;

export default function MyProfile() {
  const router = useRouter();
  const loggedIn = isLoggedInNow();
  const query = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => api.getMyProfile(),
    enabled: loggedIn,
  });
  const [displayName, setDisplayName] = useState("");
  const [diet, setDiet] = useState<string | null>(null);
  const [dob, setDob] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profile = query.data;
  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name ?? profile.full_name ?? "");
    setDiet(profile.dietary_preference ?? null);
    setDob(profile.date_of_birth ?? "");
  }, [profile]);

  if (!loggedIn) {
    return (
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        <EmptyState
          title="Log in to manage your profile"
          body="Your name, dietary preference and date of birth are saved to your account."
          actionLabel="Log in"
          onAction={() => router.push("/(auth)/login")}
        />
      </View>
    );
  }
  if (query.isPending) return <LoadingView />;
  if (query.isError || !profile) {
    return <ErrorView message={query.isError ? errorMessage(query.error) : "Profile not found."} onRetry={() => void query.refetch()} />;
  }

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await api.updateMyProfile({
        display_name: displayName.trim() || undefined,
        dietary_preference: diet ?? undefined,
        date_of_birth: dob.trim() || undefined,
      });
      setSaved(true);
      void query.refetch();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>My Profile</Text>
      <Text style={[styles.subtitle, { marginTop: 6 }]}>{profile.email}</Text>
      {profile.phone ? <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 2 }}>{profile.phone}</Text> : null}

      <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Display name</Text>
      <TextInput
        style={styles.input}
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Your name"
        placeholderTextColor={C.textSecondary}
      />
      <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Dietary preference</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {DIETS.map((d) => (
          <Pressable
            key={d.value}
            onPress={() => setDiet(diet === d.value ? null : d.value)}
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
      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 6 }}>
        Used to highlight suitable dishes for you.
      </Text>
      <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Date of birth (optional)</Text>
      <TextInput
        style={styles.input}
        value={dob}
        onChangeText={setDob}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={C.textSecondary}
      />
      {error ? <Text style={[styles.fieldError, { marginTop: 12 }]}>{error}</Text> : null}
      {saved ? <Text style={{ fontSize: 13, color: C.success, fontWeight: "700", marginTop: 12 }}>Profile saved.</Text> : null}
      <PrimaryButton label={saving ? "Saving…" : "Save profile"} onPress={() => void save()} loading={saving} style={{ marginTop: 20 }} />
    </ScrollView>
  );
}
