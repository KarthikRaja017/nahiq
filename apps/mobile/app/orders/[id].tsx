import React, { useEffect, useState } from "react";
import { Alert, Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "react-native-qrcode-svg";
import { orderStatusMeta, paymentStatusMeta } from "@nahiq/design-system";
import type { OrderStatus, PickupPass, ReorderPreview } from "@nahiq/api-client";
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
  const [itemRatings, setItemRatings] = useState<Record<string, number>>({});
  const [reviewSaved, setReviewSaved] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [reorderPreview, setReorderPreview] = useState<ReorderPreview | null>(null);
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
  // Phase 4 (Scale) — the outlet this order belongs to, with its pickup
  // counter / instructions shown in tracking.
  const _orderForOutlet = query.data;
  const restaurantQuery = useQuery({
    queryKey: ["restaurant", _orderForOutlet?.restaurant_id],
    queryFn: () => api.getRestaurant(String(_orderForOutlet!.restaurant_id)),
    enabled: Boolean(_orderForOutlet?.restaurant_id),
    staleTime: 60_000,
  });
  const orderOutlet = _orderForOutlet?.outlet_id
    ? restaurantQuery.data?.outlets?.find((o) => o.id === Number(_orderForOutlet.outlet_id)) ?? null
    : null;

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

  // One-tap reorder — ALWAYS re-checks availability, prices and
  // customisation options server-side first. If anything changed or is
  // unavailable, the diff is shown and nothing is added until the
  // customer confirms.
  const reorder = async () => {
    if (!order) return;
    setReordering(true);
    try {
      const preview = await api.reorderPreview(String(order.id));
      if (!preview.lines.length) {
        Alert.alert("Nothing to reorder", "All items from this order are unavailable right now.");
        return;
      }
      if (preview.all_available && !preview.has_changes) {
        await addPreviewToCart(preview);
        router.push("/cart");
      } else {
        setReorderPreview(preview);
      }
    } catch (err) {
      Alert.alert("Could not reorder", errorMessage(err));
    } finally {
      setReordering(false);
    }
  };

  const addPreviewToCart = async (preview: ReorderPreview) => {
    if (!order) return;
    // Current menu for veg flags (the preview carries price + availability).
    const menu = await api.getRestaurantMenu(String(preview.restaurant_id)).catch(() => null);
    const all = menu ? [...(menu.categories ?? []).flatMap((c) => c.items), ...(menu.uncategorised ?? [])] : [];
    const byId = new Map(all.map((m) => [String(m.id), m]));
    const cart = useCart.getState();
    let added = 0;
    for (const line of preview.lines) {
      if (line.status === "unavailable") continue;
      const orig = (order.items ?? []).find((it) => String(it.menu_item_id) === String(line.menu_item_id));
      const current = byId.get(String(line.menu_item_id));
      const label = (orig?.customisation_snapshots ?? [])
        .map((s) => s.option_name ?? s.group_name)
        .join(" · ");
      const price = line.current_unit_price_paise ?? line.old_unit_price_paise;
      cart.addItem(String(preview.restaurant_id), "", {
        menuItemId: String(line.menu_item_id),
        name: line.name,
        isVeg: current?.is_veg ?? true,
        unitPricePaise: price,
        basePricePaise: price,
        customisations: orig?.customisations ?? {},
        customisationLabel: label,
        imageUrl: line.image_url ?? current?.image_url ?? null,
      }, line.quantity);
      added += 1;
    }
    if (added === 0) {
      Alert.alert("Nothing to reorder", "All items from this order are unavailable right now.");
      return false;
    }
    return true;
  };

  const confirmReorder = async () => {
    if (!reorderPreview) return;
    setReordering(true);
    try {
      if (await addPreviewToCart(reorderPreview)) {
        setReorderPreview(null);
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
      // Per-item stars are appended to the comment so the restaurant sees
      // them alongside the order rating (reviews are order-level).
      const itemNotes = Object.entries(itemRatings)
        .map(([name, stars]) => `${name} ★${stars}`)
        .join(" · ");
      const comment = [review.trim(), itemNotes].filter(Boolean).join(itemNotes ? "\nItems: " : "") || undefined;
      await api.createReview({ order_id: Number(order.id), rating, comment });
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

      {orderOutlet ? (
        <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: "800", color: C.text }}>Pickup — {orderOutlet.name}</Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
            {orderOutlet.pickup_instructions ?? "Show your pickup OTP or QR code at the counter."}
            {orderOutlet.pickup_counter ? ` (Counter: ${orderOutlet.pickup_counter})` : ""}
          </Text>
        </View>
      ) : null}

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
              <View key={it.id ?? idx} style={{ paddingVertical: 3, flexDirection: "row", gap: 10 }}>
                {it.image_url ? (
                  <Image source={{ uri: it.image_url }} style={{ width: 40, height: 40, borderRadius: 8 }} />
                ) : null}
                <View style={{ flex: 1 }}>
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

      {reorderPreview ? (
        <View style={[styles.card, { marginTop: 16, borderColor: C.orange, borderWidth: 1 }]}>
          <Text style={[styles.sectionTitle, { fontSize: 15 }]}>Before you reorder — things changed</Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
            Checked just now against today&apos;s menu. Only available items will be added, at today&apos;s prices.
          </Text>
          {reorderPreview.lines.map((line) => (
            <View key={line.menu_item_id} style={{ flexDirection: "row", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border, marginTop: 8 }}>
              {line.image_url ? <Image source={{ uri: line.image_url }} style={{ width: 44, height: 44, borderRadius: 8 }} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "700", color: C.text }}>
                  {line.quantity} × {line.name}
                  {line.status === "unavailable" ? " — unavailable" : line.status === "changed" ? " — changed" : ""}
                </Text>
                {line.changes.map((c) => (
                  <Text key={c} style={{ fontSize: 13, color: line.status === "unavailable" ? C.danger : C.orange, marginTop: 2 }}>{c}</Text>
                ))}
                {line.status !== "unavailable" ? (
                  <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 2 }}>
                    {inr(line.old_unit_price_paise)}
                    {line.current_unit_price_paise != null && line.current_unit_price_paise !== line.old_unit_price_paise
                      ? ` → ${inr(line.current_unit_price_paise)}`
                      : ""} each
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
          <View style={[styles.divider, { marginVertical: 8 }]} />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: C.textSecondary }}>New subtotal</Text>
            <Text style={{ fontWeight: "600", color: C.text }}>{inr(reorderPreview.new_subtotal_paise)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 }}>
            <Text style={{ color: C.textSecondary }}>GST ({Math.round(reorderPreview.gst_rate * 100)}%)</Text>
            <Text style={{ fontWeight: "600", color: C.text }}>{inr(reorderPreview.new_gst_paise)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontWeight: "800", color: C.text }}>New total</Text>
            <Text style={{ fontWeight: "800", color: C.text }}>{inr(reorderPreview.new_total_paise)}</Text>
          </View>
          <PrimaryButton
            label={reordering ? "Adding…" : "Add available items to cart"}
            onPress={() => void confirmReorder()}
            loading={reordering}
            style={{ marginTop: 12 }}
          />
          <PrimaryButton label="Cancel" onPress={() => setReorderPreview(null)} variant="outline" style={{ marginTop: 8 }} />
        </View>
      ) : null}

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
          <Text style={{ fontSize: 13, fontWeight: "700", color: C.text, marginTop: 14 }}>Rate the dishes (optional)</Text>
          {(order.items ?? []).map((it) => {
            const name = it.name ?? it.item_name ?? "Item";
            const stars = itemRatings[name] ?? 0;
            return (
              <View key={String(it.menu_item_id ?? name)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 }}>
                <Text style={{ fontSize: 13, color: C.text, flex: 1 }} numberOfLines={1}>{name}</Text>
                <View style={{ flexDirection: "row", gap: 2 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => setItemRatings({ ...itemRatings, [name]: n })} disabled={reviewSaved} hitSlop={4}>
                      <Text style={{ fontSize: 18, color: stars >= n ? C.orange : C.border }}>★</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })}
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
