import React, { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "../../src/lib/api";
import { isLoggedInNow } from "../../src/store/auth";
import { C, EmptyState, ErrorView, LoadingView, PrimaryButton } from "../../src/components/ui";
import { inr } from "../../src/lib/format";

/**
 * Phase 3 Group Ordering — /group/{token}.
 * Anyone with the link can VIEW (no login). Adding items requires login;
 * checkout is organiser-only and the organiser pays once for the group.
 */
export default function GroupOrderScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const [addingId, setAddingId] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const loggedIn = isLoggedInNow();

  const query = useQuery({
    queryKey: ["group-order", token],
    queryFn: () => api.getGroupOrder(token),
    enabled: Boolean(token),
  });
  const g = query.data;

  const menuQuery = useQuery({
    queryKey: ["group-menu", g?.restaurant_id],
    queryFn: () => api.getRestaurantMenu(String(g!.restaurant_id)).catch(() => null),
    enabled: Boolean(g?.restaurant_id),
  });
  const menuItems = [
    ...(menuQuery.data?.categories ?? []).flatMap((c) => c.items),
    ...(menuQuery.data?.uncategorised ?? []),
  ].filter((i) => i.is_available);

  const addItem = async (menuItemId: number) => {
    if (!loggedIn) {
      Alert.alert("Log in to add dishes", "Anyone can view this group order, but adding dishes needs a NahiQ account.");
      return;
    }
    setAddingId(String(menuItemId));
    try {
      await api.addGroupOrderItem(token, { menu_item_id: menuItemId, quantity: 1 });
      await query.refetch();
    } catch (err) {
      Alert.alert("Could not add dish", errorMessage(err));
    } finally {
      setAddingId(null);
    }
  };

  const checkout = async () => {
    setCheckingOut(true);
    try {
      const res = await api.checkoutGroupOrder(token, { payment_method: "UPI", pickup_mode: "quick" });
      router.push(`/orders/${res.order.id}`);
    } catch (err) {
      Alert.alert("Checkout failed", errorMessage(err));
    } finally {
      setCheckingOut(false);
    }
  };

  if (query.isPending) return <LoadingView />;
  if (query.isError || !g) {
    return <ErrorView message={query.isError ? errorMessage(query.error) : "Group order not found"} onRetry={() => void query.refetch()} />;
  }

  const deadlinePassed = new Date(g.deadline_at).getTime() < Date.now();
  const canAdd = g.status === "OPEN" && !deadlinePassed;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFFFFF", padding: 16 }}>
      <Text style={{ fontSize: 11, fontWeight: "800", color: C.orange }}>GROUP ORDER · {g.status}</Text>
      <Text style={{ fontSize: 22, fontWeight: "800", color: C.text, marginTop: 6 }}>{g.title ?? "Group order"}</Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>{g.restaurant_name}</Text>
      <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
        Organised by {g.organiser_name} · add dishes until {new Date(g.deadline_at).toLocaleString()}
      </Text>
      <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 12 }}>
        <Text style={{ fontSize: 13, color: C.primaryPurple, fontWeight: "700" }}>{g.payment_note}</Text>
      </View>
      {g.status === "LOCKED" && g.order_id ? (
        <Pressable onPress={() => router.push(`/orders/${g.order_id}`)} style={{ marginTop: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: C.primaryPurple }}>
            Checked out — view order #{g.order_id} →
          </Text>
        </Pressable>
      ) : null}

      <Text style={{ fontSize: 16, fontWeight: "800", color: C.text, marginTop: 20 }}>Dishes so far ({g.item_count})</Text>
      {g.items.length === 0 ? (
        <EmptyState title="No dishes yet" body="Be the first to add a dish from the menu below." />
      ) : (
        g.items.map((it) => (
          <View key={it.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>{it.item_name} × {it.quantity}</Text>
              <Text style={{ fontSize: 12, color: C.textSecondary }}>Added by {it.added_by}</Text>
            </View>
            <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>{inr(it.unit_price_paise * it.quantity)}</Text>
          </View>
        ))
      )}
      <Text style={{ fontSize: 15, fontWeight: "800", color: C.text, marginTop: 12 }}>
        Estimated total: {inr(g.estimated_total_paise)} (re-priced at checkout)
      </Text>

      {canAdd ? (
        <>
          <Text style={{ fontSize: 16, fontWeight: "800", color: C.text, marginTop: 20 }}>Add a dish</Text>
          {menuItems.slice(0, 20).map((item) => (
            <View key={item.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>{item.name}</Text>
                <Text style={{ fontSize: 13, color: C.textSecondary }}>{inr(item.price_paise)}</Text>
              </View>
              <Pressable
                onPress={() => void addItem(Number(item.id))}
                disabled={addingId === String(item.id)}
                style={{ backgroundColor: C.primaryPurple, borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 8 }}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
                  {addingId === String(item.id) ? "Adding…" : "Add"}
                </Text>
              </Pressable>
            </View>
          ))}
        </>
      ) : (
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 16 }}>
          {g.status !== "OPEN" ? "This group order is closed — no more dishes can be added." : "The deadline has passed — no more dishes can be added."}
        </Text>
      )}

      {g.status === "OPEN" && loggedIn ? (
        <View style={{ marginTop: 20, marginBottom: 32 }}>
          <PrimaryButton label={checkingOut ? "Checking out…" : "Check out & pay for the group"} onPress={() => void checkout()} disabled={checkingOut || g.items.length === 0} />
          <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8, textAlign: "center" }}>
            Only the organiser can check out. Prices are re-checked at checkout.
          </Text>
        </View>
      ) : null}
      {!loggedIn && g.status === "OPEN" ? (
        <View style={{ marginTop: 20, marginBottom: 32 }}>
          <PrimaryButton label="Log in to add dishes" onPress={() => router.push("/(auth)/login")} />
        </View>
      ) : null}
    </ScrollView>
  );
}
