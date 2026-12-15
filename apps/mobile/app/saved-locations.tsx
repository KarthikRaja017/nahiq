import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../src/components/typography";
import { Trash2 } from "lucide-react-native";
import { CHENNAI_AREAS } from "../src/lib/chennai";
import { api, errorMessage } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { usePreferences } from "../src/store/preferences";
import type { CustomerAddress } from "@nahiq/api-client";
import { C, Chip, PrimaryButton, styles } from "../src/components/ui";

export default function SavedLocations() {
  const saved = usePreferences((s) => s.savedLocations);
  const addSaved = usePreferences((s) => s.addSavedLocation);
  const removeSaved = usePreferences((s) => s.removeSavedLocation);
  const setLocation = useAuth((s) => s.setLocation);
  const user = useAuth((s) => s.user);
  const [label, setLabel] = useState("");
  const [area, setArea] = useState<string | null>(null);
  // Server-saved addresses (GET /customers/me/addresses) when logged in;
  // the local list stays as the offline fallback.
  const [serverAddresses, setServerAddresses] = useState<CustomerAddress[] | null>(null);
  const [addrError, setAddrError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) { setServerAddresses(null); return; }
    let live = true;
    void api.listMyAddresses()
      .then((rows) => { if (live) setServerAddresses(rows); })
      .catch((err) => { if (live) setAddrError(errorMessage(err)); });
    return () => { live = false; };
  }, [user]);

  const saveLocation = async () => {
    if (!area) return;
    const trimmed = label.trim();
    if (user) {
      try {
        const created = await api.createMyAddress({
          label: trimmed, address_line1: area, city: "Chennai",
          state: "Tamil Nadu", is_default: false,
        } as Omit<CustomerAddress, "id">);
        setServerAddresses((prev) => [...(prev ?? []), created]);
        setLabel("");
        setArea(null);
        return;
      } catch (err) {
        setAddrError(errorMessage(err));
        // Fall through to the local save so the location is not lost offline.
      }
    }
    addSaved({ label: trimmed, area, city: "Chennai" });
    setLabel("");
    setArea(null);
  };

  const removeServerAddress = async (id: number) => {
    try {
      await api.deleteMyAddress(id);
      setServerAddresses((prev) => (prev ?? []).filter((a) => a.id !== id));
    } catch (err) {
      setAddrError(errorMessage(err));
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Saved locations</Text>
      <Text style={[styles.subtitle, { marginTop: 6 }]}>
        Save the places you order from — home, office, or anywhere else in Chennai.
      </Text>
      {addrError ? <Text style={{ fontSize: 12, color: C.danger, marginTop: 8 }}>{addrError}</Text> : null}

      {serverAddresses !== null ? (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 16, fontSize: 15 }]}>Saved on your account</Text>
          {serverAddresses.length === 0 ? (
            <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 8 }}>
              No addresses saved on your account yet.
            </Text>
          ) : (
            serverAddresses.map((a) => (
              <View key={a.id} style={[styles.card, { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{a.label ?? "Saved address"}</Text>
                  <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 2 }}>
                    {[a.address_line1, a.city].filter(Boolean).join(", ")}
                  </Text>
                </View>
                <Pressable onPress={() => void removeServerAddress(a.id)} hitSlop={8} accessibilityLabel={`Delete ${a.label ?? "address"}`}>
                  <Trash2 size={18} color={C.danger} />
                </Pressable>
              </View>
            ))
          )}
        </>
      ) : null}

      <Text style={[styles.sectionTitle, { marginTop: 24, fontSize: 15 }]}>On this device</Text>
      {saved.length === 0 ? (
        <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 16 }}>
          No saved locations yet. Add one below.
        </Text>
      ) : (
        saved.map((loc) => (
          <View key={loc.id} style={[styles.card, { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{loc.label}</Text>
              <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 2 }}>
                {loc.area}, {loc.city}
              </Text>
            </View>
            <Pressable onPress={() => setLocation(loc.area, loc.city)} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
              <Text style={{ color: C.royalPurple, fontWeight: "700", fontSize: 13 }}>Use</Text>
            </Pressable>
            <Pressable onPress={() => removeSaved(loc.id)} hitSlop={8} accessibilityLabel={`Delete ${loc.label}`}>
              <Trash2 size={18} color={C.danger} />
            </Pressable>
          </View>
        ))
      )}

      <Text style={[styles.sectionTitle, { marginTop: 24, fontSize: 15 }]}>Add a location</Text>
      <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Label</Text>
      <TextInput
        style={styles.input}
        value={label}
        onChangeText={setLabel}
        placeholder="e.g. Home, Office"
        placeholderTextColor={C.textSecondary}
      />
      <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Area</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {CHENNAI_AREAS.map((a) => (
          <Chip key={a} label={a} selected={area === a} onPress={() => setArea(a)} />
        ))}
      </View>
      <PrimaryButton
        label="Save location"
        disabled={!label.trim() || !area}
        onPress={() => void saveLocation()}
        style={{ marginTop: 20 }}
      />
    </ScrollView>
  );
}
