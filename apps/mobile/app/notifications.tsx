import React from "react";
import { ScrollView, Switch, Text, View } from "react-native";
import { usePreferences } from "../src/store/preferences";
import { C, styles } from "../src/components/ui";

function ToggleRow(props: { title: string; body: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[styles.card, { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 12 }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{props.title}</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 3, lineHeight: 18 }}>{props.body}</Text>
      </View>
      <Switch value={props.value} onValueChange={props.onChange} trackColor={{ true: C.primaryPurple }} />
    </View>
  );
}

export default function NotificationsScreen() {
  const prefs = usePreferences((s) => s.notifications);
  const setNotification = usePreferences((s) => s.setNotification);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Notifications</Text>
      <Text style={[styles.subtitle, { marginTop: 6 }]}>
        These preferences are stored on this device. Push notifications are not wired to a provider yet.
      </Text>
      <ToggleRow
        title="Order updates"
        body="Status changes for your orders — accepted, preparing, ready for pickup."
        value={prefs.orderUpdates}
        onChange={(v) => setNotification("orderUpdates", v)}
      />
      <ToggleRow
        title="Promotions"
        body="Offers and discounts from NahiQ and nearby restaurants."
        value={prefs.promotions}
        onChange={(v) => setNotification("promotions", v)}
      />
      <ToggleRow
        title="New restaurants"
        body="When a new restaurant starts taking pickup orders near you."
        value={prefs.newRestaurants}
        onChange={(v) => setNotification("newRestaurants", v)}
      />
    </ScrollView>
  );
}
