import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { Text } from "../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../src/lib/api";
import { isLoggedInNow } from "../src/store/auth";
import { usePreferences } from "../src/store/preferences";
import { C, EmptyState, ErrorView, LoadingView, styles } from "../src/components/ui";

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

function ReadyDetails({ orderId }: { orderId: number }) {
  const orderQuery = useQuery({
    queryKey: ["order", String(orderId)],
    queryFn: () => api.getOrder(String(orderId)),
  });
  const order = orderQuery.data;
  const capacityQuery = useQuery({
    queryKey: ["kitchen-capacity", "restaurant", order?.restaurant_id],
    queryFn: () => api.getKitchenCapacity(String(order!.restaurant_id)).catch(() => null),
    enabled: Boolean(order?.restaurant_id),
  });
  const capacity = capacityQuery.data;
  if (orderQuery.isPending) return <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 6 }}>Loading pickup details…</Text>;
  if (!order) return null;
  return (
    <View style={{ marginTop: 8, backgroundColor: C.lavender, borderRadius: 12, padding: 12 }}>
      <Text style={{ fontSize: 13, fontWeight: "800", color: C.text }}>
        Pickup counter: {capacity ? `Counter 1${capacity.counter_count > 1 ? ` of ${capacity.counter_count}` : ""}` : "Main counter"}
      </Text>
      <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
        Show your pickup OTP{order.pickup_otp ? ` (${order.pickup_otp})` : ""} or QR code at the counter.
        The order is handed over only after verification.
      </Text>
    </View>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const prefs = usePreferences((s) => s.notifications);
  const setNotification = usePreferences((s) => s.setNotification);
  const loggedIn = isLoggedInNow();
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const query = useQuery({
    queryKey: ["notifications", "mine"],
    queryFn: () => api.listMyNotifications(),
    enabled: loggedIn,
  });
  const notes = query.data ?? [];

  useEffect(() => {
    // Ready notifications start expanded so the counter is visible at once.
    setExpanded(new Set(notes.filter((n) => n.type === "order_ready" && n.reference_id).map((n) => n.id)));
  }, [notes.length]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Notifications</Text>
      {!loggedIn ? (
        <EmptyState
          title="Log in to see notifications"
          body="Order updates and ready-to-collect alerts appear here once you log in."
          actionLabel="Log in"
          onAction={() => router.push("/(auth)/login")}
        />
      ) : query.isPending ? (
        <LoadingView />
      ) : query.isError ? (
        <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : notes.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          body="When an order is ready to collect, or a restaurant near you has news, it will show up here."
        />
      ) : (
        notes.map((n) => {
          const isReady = n.type === "order_ready" && n.reference_id;
          const open = expanded.has(n.id);
          return (
            <Pressable
              key={n.id}
              onPress={() => {
                if (isReady) {
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(n.id)) next.delete(n.id); else next.add(n.id);
                    return next;
                  });
                }
              }}
              style={[styles.card, { marginTop: 12, borderColor: isReady ? C.orange : C.border }]}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: C.text, flex: 1 }}>{n.title}</Text>
                {n.created_at ? (
                  <Text style={{ fontSize: 12, color: C.textSecondary }}>{new Date(n.created_at).toLocaleDateString("en-IN")}</Text>
                ) : null}
              </View>
              {n.body ? <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>{n.body}</Text> : null}
              {isReady && open ? <ReadyDetails orderId={n.reference_id!} /> : null}
              {isReady && !open ? (
                <Text style={{ fontSize: 13, color: C.primaryPurple, fontWeight: "700", marginTop: 6 }}>Tap for pickup counter &amp; instructions</Text>
              ) : null}
              {isReady ? (
                <Pressable onPress={() => router.push(`/orders/${n.reference_id}`)} style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 13, color: C.primaryPurple, fontWeight: "700" }}>View order →</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        })
      )}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Preferences</Text>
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
