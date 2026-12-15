import React, { useMemo } from "react";
import { FlatList, Pressable, View } from "react-native";
import { Text } from "../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { paymentStatusMeta } from "@nahiq/design-system";
import { api, errorMessage } from "../src/lib/api";
import { isLoggedInNow } from "../src/store/auth";
import { C, EmptyState, ErrorView, LoadingView } from "../src/components/ui";
import { inr, timeAgo } from "../src/lib/format";

export default function PaymentHistory() {
  const router = useRouter();
  const loggedIn = isLoggedInNow();
  const query = useQuery({
    queryKey: ["orders", "mine"],
    queryFn: () => api.listOrders({ mine: "true" }),
    enabled: loggedIn,
  });
  const restaurantsQuery = useQuery({
    queryKey: ["restaurants", "all"],
    queryFn: () => api.listRestaurants({}),
    enabled: loggedIn,
  });
  const names = useMemo(
    () => new Map((restaurantsQuery.data ?? []).map((r) => [String(r.id), r.name])),
    [restaurantsQuery.data],
  );

  if (!loggedIn) {
    return (
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        <EmptyState
          title="Log in to see payment history"
          body="Every payment you made — and its status — is listed here once you log in."
          actionLabel="Log in"
          onAction={() => router.push("/(auth)/login")}
        />
      </View>
    );
  }
  if (query.isPending) return <LoadingView />;
  if (query.isError) return <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const orders = query.data ?? [];
  const paid = orders.filter((o) => ["PAID", "REFUNDED", "PARTIALLY_REFUNDED", "REFUND_PENDING"].includes(o.payment_status));

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF", paddingTop: 56 }}>
      <Text style={{ fontSize: 22, fontWeight: "800", color: C.text, paddingHorizontal: 16, marginBottom: 4 }}>
        Payment history
      </Text>
      <Text style={{ fontSize: 13, color: C.textSecondary, paddingHorizontal: 16, marginBottom: 12 }}>
        Payments are recorded by the server — refunds appear here too, with their status.
      </Text>
      {orders.length === 0 ? (
        <EmptyState
          title="No payments yet"
          body="When you pay for an order, it shows up here with its payment status."
          actionLabel="Find a restaurant"
          onAction={() => router.push("/(tabs)")}
        />
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          renderItem={({ item: o }) => {
            const meta = paymentStatusMeta[o.payment_status] ?? { label: o.payment_status, color: C.textSecondary };
            return (
              <Pressable
                onPress={() => router.push(`/orders/${o.id}`)}
                style={{ borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, marginBottom: 12, backgroundColor: "#FFFFFF" }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontWeight: "700", color: C.text, fontSize: 15 }}>Order #{o.order_number ?? String(o.id)}</Text>
                  <Text style={{ fontWeight: "700", color: meta.color, fontSize: 13 }}>{meta.label}</Text>
                </View>
                <Text style={{ color: C.textSecondary, fontSize: 13, marginTop: 4 }}>
                  {names.get(String(o.restaurant_id)) ?? `Restaurant #${o.restaurant_id}`} · {timeAgo(o.created_at)}
                </Text>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
                  <Text style={{ fontSize: 13, color: C.textSecondary }}>
                    {o.payment_method ?? "—"}{o.discount_paise ? ` · ${inr(o.discount_paise)} discount` : ""}
                  </Text>
                  <Text style={{ fontWeight: "700", color: C.text }}>{inr(o.total_paise)}</Text>
                </View>
                {o.payment_status === "PAID" ? (
                  <Text style={{ fontSize: 13, color: C.primaryPurple, fontWeight: "700", marginTop: 6 }}>View invoice →</Text>
                ) : null}
              </Pressable>
            );
          }}
        />
      )}
      {paid.length > 0 ? (
        <Text style={{ fontSize: 12, color: C.textSecondary, textAlign: "center", paddingBottom: 16 }}>
          {paid.length} completed payment{paid.length === 1 ? "" : "s"} · {inr(paid.reduce((n, o) => n + o.total_paise, 0))} total
        </Text>
      ) : null}
    </View>
  );
}
