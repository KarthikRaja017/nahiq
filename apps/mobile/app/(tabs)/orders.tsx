import React from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { orderStatusMeta } from "@nahiq/design-system";
import { api, errorMessage } from "../../src/lib/api";
import { isLoggedInNow } from "../../src/store/auth";
import { C, EmptyState, ErrorView, LoadingView, PrimaryButton } from "../../src/components/ui";
import { inr, timeAgo } from "../../src/lib/format";

const ACTIVE = new Set(["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY"]);

export default function OrdersScreen() {
  const router = useRouter();
  const loggedIn = isLoggedInNow();
  const query = useQuery({
    queryKey: ["orders", "mine"],
    queryFn: () => api.listOrders({ mine: "true" }),
    enabled: loggedIn,
  });

  if (!loggedIn) {
    return (
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        <EmptyState
          title="Log in to see your orders"
          body="Your active orders and order history live here once you log in."
          actionLabel="Log in"
          onAction={() => router.push("/(auth)/login")}
        />
      </View>
    );
  }

  const orders = query.data ?? [];
  const active = orders.filter((o) => ACTIVE.has(o.status));
  const history = orders.filter((o) => !ACTIVE.has(o.status));

  const renderOrder = (o: (typeof orders)[number]) => {
    const meta = orderStatusMeta[o.status] ?? { label: o.status, color: C.textSecondary };
    return (
      <Pressable
        key={o.id}
        onPress={() => router.push(`/orders/${o.id}`)}
        style={{ borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, marginBottom: 12, backgroundColor: "#FFFFFF" }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontWeight: "700", color: C.text, fontSize: 15 }}>Order #{o.order_number ?? String(o.id)}</Text>
          <Text style={{ fontWeight: "700", color: meta.color, fontSize: 13 }}>{meta.label}</Text>
        </View>
        <Text style={{ color: C.textSecondary, fontSize: 13, marginTop: 4 }}>{timeAgo(o.created_at)}</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
          <Text style={{ fontSize: 13, color: C.textSecondary }}>Total</Text>
          <Text style={{ fontWeight: "700", color: C.text }}>{inr(o.total_paise)}</Text>
        </View>
        {o.pickup_otp ? (
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
            Pickup OTP: <Text style={{ fontWeight: "800", color: C.text }}>{o.pickup_otp}</Text>
          </Text>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF", paddingTop: 56 }}>
      <Text style={{ fontSize: 22, fontWeight: "800", color: C.text, paddingHorizontal: 16, marginBottom: 12 }}>
        Your orders
      </Text>
      {query.isPending ? (
        <LoadingView />
      ) : query.isError ? (
        <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          body="When you place your first pickup order, it will show up here with live status and your pickup OTP."
          actionLabel="Find a restaurant"
          onAction={() => router.push("/(tabs)")}
        />
      ) : (
        <FlatList
          data={[...active, ...history]}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ListHeaderComponent={
            active.length > 0 ? (
              <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, marginBottom: 10 }}>Active</Text>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <>
              {index === active.length && history.length > 0 ? (
                <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, marginBottom: 10, marginTop: 8 }}>
                  History
                </Text>
              ) : null}
              {renderOrder(item)}
            </>
          )}
        />
      )}
      <View style={{ padding: 16 }}>
        <PrimaryButton label="Browse restaurants" onPress={() => router.push("/(tabs)")} variant="outline" />
      </View>
    </View>
  );
}
