import React, { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useRouter } from "expo-router";
import { MapPin } from "lucide-react-native";
import { CHENNAI_AREAS } from "../../src/lib/chennai";
import { C, PrimaryButton, styles } from "../../src/components/ui";
import { useAuth } from "../../src/store/auth";
import { useLocation } from "../../src/store/location";

export default function LocationScreen() {
  const router = useRouter();
  const setLocation = useAuth((s) => s.setLocation);
  const requestCurrentLocation = useLocation((s) => s.requestCurrentLocation);
  const setManualArea = useLocation((s) => s.setManualArea);
  const locError = useLocation((s) => s.error);
  const [area, setArea] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const useDeviceLocation = async () => {
    setBusy(true);
    // The location store requests permission, reads GPS, reverse-geocodes
    // the area name and persists the coordinates for nearby discovery.
    const ok = await requestCurrentLocation();
    setBusy(false);
    if (ok) {
      router.replace("/(tabs)");
    } else {
      Alert.alert(
        "Location unavailable",
        useLocation.getState().error ?? "You can still pick your area manually below — no location is needed to browse.",
      );
    }
  };

  const confirm = () => {
    if (area) {
      setLocation(area);
      setManualArea(area);
    }
    router.replace("/(tabs)");
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 24 }}>
      <Text style={styles.title}>Where are you?</Text>
      <Text style={[styles.subtitle, { marginTop: 8 }]}>
        We show restaurants near you. You can browse as a guest — no account needed.
      </Text>
      <PrimaryButton
        label={busy ? "Locating…" : "Use my current location"}
        onPress={() => void useDeviceLocation()}
        loading={busy}
        style={{ marginTop: 24 }}
      />
      <Text style={[styles.sectionTitle, { marginTop: 28, marginBottom: 12 }]}>
        Or pick your area in Chennai
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {CHENNAI_AREAS.map((a) => (
          <Pressable
            key={a}
            onPress={() => setArea(a)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: area === a ? C.primaryPurple : C.border,
              backgroundColor: area === a ? C.lavender : "#FFFFFF",
            }}
          >
            <MapPin size={14} color={area === a ? C.primaryPurple : C.textSecondary} />
            <Text style={{ fontWeight: "600", fontSize: 13, color: area === a ? C.primaryPurple : C.text }}>
              {a}
            </Text>
          </Pressable>
        ))}
      </View>
      <PrimaryButton
        label="Continue"
        onPress={confirm}
        disabled={!area}
        style={{ marginTop: 28 }}
      />
      <Pressable onPress={() => router.replace("/(tabs)")} style={{ alignItems: "center", paddingVertical: 14 }}>
        <Text style={{ color: C.textSecondary, fontWeight: "600" }}>Browse without a location</Text>
      </Pressable>
    </ScrollView>
  );
}
