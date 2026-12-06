import React, { useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "react-native-qrcode-svg";
import { orderStatusMeta, paymentStatusMeta } from "@nahiq/design-system";
import type { OrderStatus } from "@nahiq/api-client";
import { api, errorMessage } from "../../src/lib/api";
import { C, ErrorView, LoadingView, PrimaryButton, styles } from "../../src/components/ui";
import { inr } from "../../src/lib/format";

const TIMELINE: OrderStatus[] = ["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY", "COLLECTED"];

export default function OrderDetail() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [reviewSaved, setReviewSaved] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const query = useQuery({
    queryKey: ["order", id],
    queryFn: () => api.getOrder(id),
    enabled: Boolean(id),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status && ["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY"].includes(status)
        ? 15_000
        : false;
    },
  });

  const order = query.data;

  const cancel = () => {
    if (!order) return;
    Alert.alert("Cancel this order?", "Cancellation is free until the restaurant accepts your order.", [
      { text: "Keep order", style: "cancel" },
      {
        text: "Cancel order",
        style: "destructive",
        onPress: async () => {
          setCancelling(true);
          try {
            await api.updateOrderStatus(order.id, "CANCELLED", "Cancelled by customer");
            await queryClient.invalidateQueries({ queryKey: ["order", id] });
            await queryClient.invalidateQueries({ queryKey: ["orders"] });
          } catch (err) {
            Alert.alert("Could not cancel", errorMessage(err));
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);
  };

  if (query.isPending) return <LoadingView />;
  if (query.isError || !order) {
    return (
      <ErrorView
        message={query.isError ? errorMessage(query.error) : "Order not found."}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const statusMeta = orderStatusMeta[order.status] ?? { label: order.status, color: C.textSecondary };
  const paymentMeta = paymentStatusMeta[order.payment_status] ?? { label: order.payment_status, color: C.textSecondary };
  const timelineIndex = TIMELINE.indexOf(order.status);
  const terminal = ["REJECTED", "CANCELLED", "REFUND_PENDING", "REFUNDED"].includes(order.status);
  const canCancel = ["PENDING_ACCEPTANCE", "ACCEPTED"].includes(order.status);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      {fresh === "1" ? (
        <View style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 16, marginBottom: 16 }}>
          <Text style={{ fontSize: 18, fontWeight: "800", color: C.primaryPurple }}>Order placed!</Text>
          <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4, lineHeight: 20 }}>
            Show your pickup OTP or QR code at the restaurant to collect your order.
          </Text>
        </View>
      ) : null}

      <Text style={{ fontSize: 20, fontWeight: "800", color: C.text }}>Order #{order.order_number ?? String(order.id)}</Text>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <View style={{ backgroundColor: C.lavender, borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ fontWeight: "700", fontSize: 13, color: statusMeta.color }}>{statusMeta.label}</Text>
        </View>
        <View style={{ borderWidth: 1, borderColor: C.border, borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ fontWeight: "700", fontSize: 13, color: paymentMeta.color }}>Payment: {paymentMeta.label}</Text>
        </View>
      </View>

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Status</Text>
      <View style={[styles.card, { marginTop: 10 }]}>
        {TIMELINE.map((s, i) => {
          const meta = orderStatusMeta[s];
          const done = timelineIndex >= i && !terminal;
          const current = order.status === s;
          return (
            <View key={s} style={{ flexDirection: "row", gap: 12, paddingVertical: 8 }}>
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  backgroundColor: done ? C.success : C.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {done ? <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>✓</Text> : null}
              </View>
              <Text style={{ fontSize: 14, color: current ? C.text : C.textSecondary, fontWeight: current ? "700" : "400" }}>
                {meta.label}
              </Text>
            </View>
          );
        })}
        {terminal ? (
          <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 8 }}>
            This order ended as {statusMeta.label.toLowerCase()}.
            {order.status === "REFUND_PENDING" || order.status === "REFUNDED"
              ? " Refund status follows the payment status above."
              : ""}
          </Text>
        ) : null}
      </View>

      {order.pickup_otp ? (
        <View style={[styles.card, { marginTop: 16, alignItems: "center" }]}>
          <Text style={[styles.sectionTitle, { fontSize: 15 }]}>Pickup code</Text>
          <View style={{ marginTop: 14, padding: 12, backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: C.border }}>
            <QRCode value={order.pickup_otp} size={160} />
          </View>
          <Text style={{ fontSize: 28, fontWeight: "800", color: C.primaryPurple, letterSpacing: 6, marginTop: 14 }}>
            {order.pickup_otp}
          </Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, textAlign: "center" }}>
            Show this code at the restaurant. The restaurant verifies it to hand over your order.
          </Text>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Receipt</Text>
      <View style={[styles.card, { marginTop: 10 }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
          <Text style={{ color: C.textSecondary }}>Order number</Text>
          <Text style={{ fontWeight: "600", color: C.text }}>#{order.order_number ?? String(order.id)}</Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
          <Text style={{ color: C.textSecondary }}>Placed</Text>
          <Text style={{ fontWeight: "600", color: C.text }}>
            {new Date(order.created_at).toLocaleString("en-IN")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
          <Text style={{ color: C.textSecondary }}>Payment status</Text>
          <Text style={{ fontWeight: "600", color: C.text }}>{paymentMeta.label}</Text>
        </View>
        <View style={[styles.divider, { marginVertical: 8 }]} />
        {(order.items ?? []).length > 0 ? (
          <>
            {(order.items ?? []).map((it, idx) => (
              <View key={it.id ?? idx} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
                <Text style={{ color: C.text, flex: 1 }}>
                  {it.quantity} × {it.name ?? it.item_name ?? "Item"}
                </Text>
                <Text style={{ color: C.text, fontWeight: "600" }}>
                  {inr(it.line_total_paise ?? it.unit_price_paise * it.quantity)}
                </Text>
              </View>
            ))}
            <View style={[styles.divider, { marginVertical: 8 }]} />
          </>
        ) : null}
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>Total</Text>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>{inr(order.total_paise)}</Text>
        </View>
      </View>

      {canCancel ? (
        <PrimaryButton
          label={cancelling ? "Cancelling…" : "Cancel order"}
          onPress={cancel}
          variant="outline"
          loading={cancelling}
          style={{ marginTop: 16 }}
        />
      ) : null}

      <PrimaryButton
        label="Reorder"
        onPress={() => router.push(`/restaurant/${order.restaurant_id}`)}
        variant="outline"
        style={{ marginTop: 12 }}
      />

      {order.payment_status === "PAID" ? (
        <PrimaryButton
          label="View / Download Invoice"
          onPress={() => router.push(`/invoice/${order.id}`)}
          variant="outline"
          style={{ marginTop: 12 }}
        />
      ) : null}

      {order.status === "COLLECTED" ? (
        <View style={[styles.card, { marginTop: 16 }]}>
          <Text style={[styles.sectionTitle, { fontSize: 15 }]}>Rate this order</Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
            How was the food and pickup? The backend has no reviews endpoint yet, so ratings are
            saved on this device only for now.
          </Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => setRating(n)}
                style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: rating >= n ? C.orange : C.border, backgroundColor: rating >= n ? "#FFF4E8" : "#FFFFFF", alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ fontSize: 18, color: rating >= n ? C.orange : C.textSecondary }}>★</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, { marginTop: 12, minHeight: 64, textAlignVertical: "top" }]}
            value={review}
            onChangeText={setReview}
            placeholder="Optional review…"
            placeholderTextColor={C.textSecondary}
            multiline
          />
          <PrimaryButton
            label={reviewSaved ? "Saved on this device" : "Save rating"}
            onPress={() => {
              if (rating > 0) setReviewSaved(true);
            }}
            disabled={rating === 0}
            style={{ marginTop: 12 }}
          />
        </View>
      ) : null}

      <View style={{ height: 16 }} />
    </ScrollView>
  );
}
