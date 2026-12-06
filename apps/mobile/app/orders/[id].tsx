import React, { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "react-native-qrcode-svg";
import { orderStatusMeta, paymentStatusMeta } from "@nahiq/design-system";
import type { OrderStatus, PickupPass } from "@nahiq/api-client";
import { api, errorMessage } from "../../src/lib/api";
import { useCart } from "../../src/store/cart";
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
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [pass, setPass] = useState<PickupPass | null>(null);
  const [passError, setPassError] = useState<string | null>(null);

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

  const historyQuery = useQuery({
    queryKey: ["order-history", id],
    queryFn: () => api.orderHistory(String(id)),
    enabled: Boolean(id),
  });

  const order = query.data;

  // Quick Pickup Pass: issued once the order is READY (single-use QR +
  // OTP). The raw values are shown once and never stored server-side.
  useEffect(() => {
    if (!order || order.status !== "READY" || pass) return;
    let live = true;
    void api.issuePickupPass(String(order.id))
      .then((p) => { if (live) setPass(p); })
      .catch((err) => { if (live) setPassError(errorMessage(err)); });
    return () => { live = false; };
  }, [order?.status, order?.id]);

  const reorder = async () => {
    if (!order) return;
    setReordering(true);
    try {
      const menu = await api.getRestaurantMenu(String(order.restaurant_id));
      const all = [...(menu.categories ?? []).flatMap((c) => c.items), ...(menu.uncategorised ?? [])];
      const byId = new Map(all.map((m) => [String(m.id), m]));
      const unavailable: string[] = [];
      const cart = useCart.getState();
      let added = 0;
      for (const line of order.items ?? []) {
        const current = byId.get(String(line.menu_item_id));
        if (!current || !current.is_available) {
          unavailable.push(line.item_name ?? "Item");
          continue;
        }
        const label = (line.customisation_snapshots ?? [])
          .map((s) => s.option_name ?? s.group_name)
          .join(" · ");
        cart.addItem(String(order.restaurant_id), "", {
          menuItemId: String(line.menu_item_id),
          name: line.item_name ?? current.name,
          isVeg: current.is_veg,
          unitPricePaise: current.price_paise,
          basePricePaise: current.price_paise,
          customisations: line.customisations ?? {},
          customisationLabel: label,
          imageUrl: current.image_url ?? null,
        }, line.quantity);
        added += 1;
      }
      if (added === 0) {
        Alert.alert("Nothing to reorder", "All items from this order are unavailable right now.");
        return;
      }
      if (unavailable.length > 0) {
        Alert.alert(
          "Reorder ready",
          `${added} item(s) added to your cart with today's prices. Unavailable now: ${unavailable.join(", ")}.`,
          [{ text: "View cart", onPress: () => router.push("/cart") }, { text: "OK" }],
        );
      } else {
        router.push("/cart");
      }
    } catch (err) {
      Alert.alert("Could not reorder", errorMessage(err));
    } finally {
      setReordering(false);
    }
  };

  const submitReview = async () => {
    if (!order || rating === 0) return;
    setReviewError(null);
    try {
      await api.createReview({ order_id: Number(order.id), rating, comment: review.trim() || undefined });
      setReviewSaved(true);
    } catch (err) {
      setReviewError(errorMessage(err));
    }
  };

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

      {order.status === "READY" ? (
        <View style={[styles.card, { marginTop: 16, alignItems: "center" }]}>
          <Text style={[styles.sectionTitle, { fontSize: 15 }]}>Quick Pickup Pass</Text>
          {pass ? (
            <>
              <View style={{ marginTop: 14, padding: 12, backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: C.border }}>
                <QRCode value={pass.qr_token} size={160} />
              </View>
              <Text style={{ fontSize: 28, fontWeight: "800", color: C.primaryPurple, letterSpacing: 6, marginTop: 14 }}>
                {pass.otp}
              </Text>
              <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, textAlign: "center" }}>
                Show this QR code or OTP at the counter. It works once — a second verification is rejected.
              </Text>
            </>
          ) : order.pickup_otp ? (
            <>
              <View style={{ marginTop: 14, padding: 12, backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: C.border }}>
                <QRCode value={order.pickup_otp} size={160} />
              </View>
              <Text style={{ fontSize: 28, fontWeight: "800", color: C.primaryPurple, letterSpacing: 6, marginTop: 14 }}>
                {order.pickup_otp}
              </Text>
              <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, textAlign: "center" }}>
                Show this code at the restaurant. The restaurant verifies it to hand over your order.
              </Text>
            </>
          ) : (
            <Text style={{ fontSize: 13, color: passError ? C.danger : C.textSecondary, marginTop: 10, textAlign: "center" }}>
              {passError ?? "Getting your pickup pass…"}
            </Text>
          )}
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
          <Text style={{ color: C.textSecondary }}>Pickup</Text>
          <Text style={{ fontWeight: "600", color: C.text }}>
            {order.pickup_mode === "scheduled" && order.scheduled_pickup_at
              ? `Scheduled · ${new Date(order.scheduled_pickup_at).toLocaleString("en-IN")}`
              : "Quick Pickup"}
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
              <View key={it.id ?? idx} style={{ paddingVertical: 3 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ color: C.text, flex: 1 }}>
                    {it.quantity} × {it.name ?? it.item_name ?? "Item"}
                  </Text>
                  <Text style={{ color: C.text, fontWeight: "600" }}>
                    {inr(it.line_total_paise ?? it.unit_price_paise * it.quantity)}
                  </Text>
                </View>
                {(it.customisation_snapshots ?? []).length > 0 ? (
                  <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
                    {(it.customisation_snapshots ?? [])
                      .map((s) => `${s.group_name}: ${s.option_name ?? ""}${s.extra_price_paise ? ` (+${inr(s.extra_price_paise)})` : ""}`)
                      .join(" · ")}
                  </Text>
                ) : null}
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

      {(historyQuery.data ?? []).length > 0 ? (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Order history</Text>
          <View style={[styles.card, { marginTop: 10 }]}>
            {(historyQuery.data ?? []).map((h) => (
              <View key={h.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
                <Text style={{ color: C.text, fontSize: 13 }}>{(orderStatusMeta as Record<string, { label: string }>)[h.to_status]?.label ?? h.to_status}</Text>
                <Text style={{ color: C.textSecondary, fontSize: 12 }}>
                  {h.created_at ? new Date(h.created_at).toLocaleString("en-IN") : ""}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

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
        label={reordering ? "Checking availability…" : "Reorder"}
        onPress={() => void reorder()}
        loading={reordering}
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
            How was the food and pickup?
          </Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => setRating(n)}
                disabled={reviewSaved}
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
            editable={!reviewSaved}
          />
          {reviewError ? <Text style={styles.fieldError}>{reviewError}</Text> : null}
          <PrimaryButton
            label={reviewSaved ? "Thanks — review saved" : "Save rating"}
            onPress={() => void submitReview()}
            disabled={rating === 0 || reviewSaved}
            style={{ marginTop: 12 }}
          />
        </View>
      ) : null}

      <View style={{ height: 16 }} />
    </ScrollView>
  );
}
