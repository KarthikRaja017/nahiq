import React from "react";
import { FlatList, Image, Pressable, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { orderStatusMeta } from "@nahiq/design-system";
import { api, errorMessage } from "../../src/lib/api";
import { isLoggedInNow } from "../../src/store/auth";
import { C, EmptyState, ErrorView, LoadingView, PrimaryButton, cardShadow, styles } from "../../src/components/ui";
import { inr, timeAgo } from "../../src/lib/format";

const ACTIVE = new Set(["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY"]);

export default function OrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const loggedIn = isLoggedInNow();
  const query = useQuery({
    queryKey: ["orders", "mine"],
    queryFn: () => api.listOrders({ mine: "true" }),
    enabled: loggedIn,
  });

  if (!loggedIn) {
    return (
      <View style={styles.screen}>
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
    const thumbs = (o.items ?? []).filter((it) => it.image_url).slice(0, 3);
    return (
      <Pressable
        key={o.id}
        onPress={() => router.push(`/orders/${o.id}`)}
        style={({ pressed }) => ({
          borderWidth: 1,
          borderColor: C.border,
          borderRadius: 18,
          padding: 15,
          marginBottom: 12,
          backgroundColor: "#FFFFFF",
          transform: [{ scale: pressed ? 0.985 : 1 }],
          ...cardShadow,
        })}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 15.5 }}>
            Order #{o.order_number ?? String(o.id)}
          </Text>
          <View
            style={{
              backgroundColor: `${meta.color}18`,
              borderRadius: 9999,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <Text style={{ fontWeight: "700", color: meta.color, fontSize: 11.5 }}>{meta.label}</Text>
          </View>
        </View>
        <Text style={{ color: C.textSecondary, fontSize: 12.5, marginTop: 4 }}>{timeAgo(o.created_at)}</Text>

        {thumbs.length > 0 ? (
          <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
            {thumbs.map((it) => (
              <Image key={String(it.menu_item_id ?? it.name)} source={{ uri: it.image_url! }} style={{ width: 46, height: 46, borderRadius: 12 }} />
            ))}
            {(o.items ?? []).length > thumbs.length ? (
              <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: C.lavender, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: C.primaryPurple }}>+{(o.items ?? []).length - thumbs.length}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {(o.items ?? []).length > 0 ? (
          <Text style={{ fontSize: 13.5, color: C.text, fontWeight: "600", marginTop: 10 }} numberOfLines={1}>
            {(o.items ?? []).map((it) => `${it.quantity} × ${it.name ?? it.item_name}`).join(" · ")}
          </Text>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 12,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: C.border,
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: C.textSecondary }}>Order total</Text>
          <Text style={{ fontWeight: "800", fontSize: 15, color: C.text }}>{inr(o.total_paise)}</Text>
        </View>

        {o.pickup_otp ? (
          <View
            style={{
              marginTop: 10,
              backgroundColor: C.lavender,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: C.primaryPurple }}>Pickup OTP</Text>
            <Text style={{ fontSize: 15, fontWeight: "800", color: C.primaryPurple, letterSpacing: 1.5 }}>{o.pickup_otp}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) + 10 }]}>
      <View style={{ paddingHorizontal: 16, marginBottom: 14 }}>
        <Text style={styles.title}>Your orders</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 2 }}>
          Track live kitchen status & pickup codes
        </Text>
      </View>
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
              <Text style={{ fontSize: 13, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, color: C.primaryPurple, marginBottom: 10 }}>
                Active ({active.length})
              </Text>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <>
              {index === active.length && history.length > 0 ? (
                <Text style={{ fontSize: 13, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, color: C.textSecondary, marginBottom: 10, marginTop: 10 }}>
                  Past orders
                </Text>
              ) : null}
              {renderOrder(item)}
            </>
          )}
        />
      )}
      <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
        <PrimaryButton label="Browse restaurants" onPress={() => router.push("/(tabs)")} variant="outline" />
      </View>
    </View>
  );
}
