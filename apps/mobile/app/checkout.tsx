import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../src/components/typography";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import type { LoyaltyAccount, OrderPreview, PaymentCheckout, ReadyTime, ScheduledWindow } from "@nahiq/api-client";
import RazorpayCheckout, { type RazorpaySuccess } from "../src/components/RazorpayCheckout";
import { api, errorMessage } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { useCart } from "../src/store/cart";
import { C, PrimaryButton, styles } from "../src/components/ui";
import { dateLabel, inr, todayISO } from "../src/lib/format";

const schema = z.object({
  name: z.string().min(2, "Please enter your name"),
  phone: z.string().regex(/^\+?[0-9]{10,13}$/, "Enter a valid phone number"),
});
type Form = z.infer<typeof schema>;

type PaymentMethod = "UPI" | "CARD" | "OTHER" | "CASH";
const PAYMENT_OPTIONS: { key: PaymentMethod; title: string; note: string }[] = [
  { key: "UPI", title: "UPI", note: "GPay, PhonePe, Paytm and other UPI apps." },
  { key: "CARD", title: "Card", note: "Credit / debit card." },
  { key: "OTHER", title: "Other online payment", note: "Net banking, wallets and other online methods." },
  { key: "CASH", title: "Pay at Counter", note: "Pay when you collect your order." },
];

function generateIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type Phase = "form" | "processing" | "success" | "failed";

export default function Checkout() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coupon?: string; offer?: string }>();
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const items = useCart((s) => s.items);
  const restaurantId = useCart((s) => s.restaurantId);
  const restaurantName = useCart((s) => s.restaurantName);
  const outletId = useCart((s) => s.outletId);
  const subtotal = useCart((s) => s.subtotalPaise());
  const clearCart = useCart((s) => s.clearCart);

  const [mode, setMode] = useState<"quick" | "scheduled">("quick");
  const [date, setDate] = useState(todayISO());
  const [window, setWindow] = useState<ScheduledWindow | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>("UPI");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("form");
  const [placedOrder, setPlacedOrder] = useState<{ id: string; total_paise: number; readyAt?: string | null } | null>(null);
  const [demoPayment, setDemoPayment] = useState(false);
  // Razorpay WebView checkout awaiting the customer; the order already
  // exists server-side and stays unpaid until verify/webhook confirms.
  const [razorpayCheckout, setRazorpayCheckout] = useState<PaymentCheckout | null>(null);
  const pendingOrder = useRef<{ id: number; total_paise: number; readyAt?: string } | null>(null);

  // What online payment will actually do (Razorpay / demo / not
  // configured) — labelled honestly below the payment options.
  const methodsQuery = useQuery({
    queryKey: ["payment-methods"],
    queryFn: () => api.getPaymentMethods(),
    staleTime: 60_000,
  });
  const methods = methodsQuery.data;
  const onlineUnavailable = payment !== "CASH" && methods != null && !methods.online_enabled;
  // One Idempotency-Key per checkout attempt; reused on retry so a double-tap
  // or a retry after a network blip cannot create a duplicate order.
  const idempotencyKey = useRef(generateIdempotencyKey());

  // Phase 4 (Scale) — loyalty: balance + tier, and points to redeem.
  // The server validates the redemption (balance + per-order cap) and
  // deducts the points only when the order reaches PAID.
  const loyaltyQuery = useQuery({
    queryKey: ["loyalty-me"],
    queryFn: () => api.getMyLoyalty(),
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const loyalty: LoyaltyAccount | undefined = loyaltyQuery.data;
  const [pointsInput, setPointsInput] = useState("");
  const pointsToRedeem = Math.max(0, Math.floor(Number(pointsInput) || 0));


  const coupon = params.coupon?.trim().toUpperCase() || null;
  const offerId = params.offer ? Number(params.offer) : null;
  const [discount, setDiscount] = useState(0);
  useEffect(() => {
    if (!coupon || !restaurantId) { setDiscount(0); return; }
    let live = true;
    void api.validateCoupon({ code: coupon, restaurant_id: restaurantId, subtotal_paise: subtotal })
      .then((res) => { if (live) setDiscount(res.discount_paise); })
      .catch(() => { if (live) setDiscount(0); });
    return () => { live = false; };
  }, [coupon, restaurantId, subtotal]);

  // Server totals: GST and the final total come from POST /orders/preview,
  // never from a client-side rate. Falls back to the local estimate only
  // if the preview call fails (e.g. offline); the server still re-validates
  // everything when the order is placed.
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const itemsKey = items.map((i) => `${i.menuItemId}:${i.quantity}:${i.unitPricePaise}`).join(",");
  useEffect(() => {
    if (!restaurantId || items.length === 0) { setPreview(null); return; }
    let live = true;
    void api.previewOrder({
      restaurant_id: Number(restaurantId),
      ...(outletId ? { outlet_id: outletId } : {}),
      ...(pointsToRedeem > 0 ? { points_redeemed: pointsToRedeem } : {}),
      items: items.map((i) => ({
        menu_item_id: Number(i.menuItemId),
        quantity: i.quantity,
        customisations: i.customisations,
      })),
      ...(coupon ? { coupon_code: coupon } : {}),
      ...(offerId ? { offer_id: offerId } : {}),
    })
      .then((p) => { if (live) { setPreview(p); setPreviewError(null); } })
      .catch((err) => { if (live) { setPreview(null); setPreviewError(errorMessage(err)); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupon, offerId, restaurantId, itemsKey, pointsToRedeem, outletId]);

  // Smart Ready-Time: live estimate + workload for the cart's items.
  const readyQuery = useQuery({
    queryKey: ["ready-time", restaurantId, items.map((i) => `${i.menuItemId}:${i.quantity}`).join(",")],
    queryFn: () =>
      api.getReadyTime(
        String(restaurantId),
        items.map((i) => ({ menu_item_id: Number(i.menuItemId), quantity: i.quantity })),
      ),
    enabled: Boolean(restaurantId) && items.length > 0,
    staleTime: 30_000,
  });
  const ready: ReadyTime | undefined = readyQuery.data;

  const windowsQuery = useQuery({
    queryKey: ["scheduled-availability", restaurantId, date],
    queryFn: () => api.scheduledAvailability(String(restaurantId), date),
    enabled: mode === "scheduled" && Boolean(restaurantId),
  });
  const windows = windowsQuery.data ?? [];

  const restaurantQuery = useQuery({
    queryKey: ["restaurant", restaurantId],
    queryFn: () => api.getRestaurant(String(restaurantId)),
    enabled: Boolean(restaurantId),
  });
  const restaurant = restaurantQuery.data;
  // Outlet pickup instructions for this order (shown at checkout).
  const checkoutOutlet = restaurant?.outlets?.find((o) => o.id === outletId) ?? null;

  const capacityQuery = useQuery({
    queryKey: ["kitchen-capacity", restaurantId],
    queryFn: () => api.getKitchenCapacity(String(restaurantId)),
    enabled: Boolean(restaurantId),
  });
  const capacity = capacityQuery.data;

  const { control, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.full_name ?? "", phone: user?.phone ?? "" },
  });

  // Totals: server preview when available, local estimate otherwise.
  const serverDiscount = preview?.discount_paise ?? discount;
  const gst = preview?.gst_paise ?? Math.round((subtotal - serverDiscount) * 0.05);
  const gstRate = preview?.gst_rate ?? 0.05;
  const total = preview?.total_paise ?? subtotal - serverDiscount + gst;
  const appliedLabel = preview?.applied
    ? preview.applied.type === "coupon"
      ? `Coupon ${preview.applied.code ?? coupon}`
      : `Offer — ${preview.applied.name ?? ""}`
    : coupon
      ? `Coupon ${coupon}`
      : offerId
        ? "Offer"
        : null;

  const finishOrder = async (orderId: number, totalPaise: number, readyAt?: string | null) => {
    setPlacedOrder({ id: String(orderId), total_paise: totalPaise, readyAt });
    clearCart();
    await queryClient.invalidateQueries({ queryKey: ["orders"] });
    setPhase("success");
  };

  // Razorpay Checkout reported success — the server verifies the
  // signature before the order counts as paid (webhook is the backstop).
  const onRazorpaySuccess = async (result: RazorpaySuccess) => {
    const pending = pendingOrder.current;
    setRazorpayCheckout(null);
    if (!pending) return;
    setPhase("processing");
    try {
      await api.verifyPayment({
        order_id: pending.id,
        razorpay_order_id: result.razorpay_order_id,
        razorpay_payment_id: result.razorpay_payment_id,
        razorpay_signature: result.razorpay_signature,
      });
      await finishOrder(pending.id, pending.total_paise, pending.readyAt);
    } catch (err) {
      setError(
        `Payment was taken but verification did not complete (${errorMessage(err)}). ` +
        "Do not pay again — check the order status in Orders; Razorpay also confirms to our server directly.",
      );
      setPhase("failed");
    }
  };

  const onRazorpayFailure = (message: string) => {
    setRazorpayCheckout(null);
    setError(`${message} Your order is placed but unpaid — tap Try again to retry payment for the same order, or pay at the counter.`);
    setPhase("failed");
  };

  const onRazorpayCancel = () => {
    setRazorpayCheckout(null);
    setError("Payment cancelled. Your order is placed but unpaid — tap Try again to retry payment for the same order, or pay at the counter.");
    setPhase("failed");
  };

  const placeOrder = async (values: Form) => {
    if (!restaurantId || items.length === 0) {
      setError("Your cart is empty.");
      return;
    }
    if (mode === "scheduled" && !window) {
      setError("Please choose a pickup time.");
      return;
    }
    if (!user) {
      Alert.alert("Log in to order", "You need an account to place an order.", [
        { text: "Cancel", style: "cancel" },
        { text: "Log in", onPress: () => router.push("/(auth)/login") },
      ]);
      return;
    }
    setError(null);
    setPhase("processing");
    try {
      const scheduledAt =
        mode === "scheduled" && window
          ? new Date(`${window.date}T${window.start_time}:00`).toISOString()
          : undefined;
      const order = await api.createOrder(
        {
          restaurant_id: Number(restaurantId),
          ...(outletId ? { outlet_id: outletId } : {}),
          ...(pointsToRedeem > 0 ? { points_redeemed: pointsToRedeem } : {}),
          pickup_mode: mode,
          ...(mode === "scheduled"
            ? { pickup_slot_id: Number(window!.slot_id), scheduled_pickup_at: scheduledAt }
            : {}),
          payment_method: payment,
          customer_name: values.name,
          customer_phone: values.phone,
          ...(coupon ? { coupon_code: coupon } : {}),
          ...(offerId ? { offer_id: offerId } : {}),
          items: items.map((i) => ({
            menu_item_id: Number(i.menuItemId),
            name: i.name,
            quantity: i.quantity,
            unit_price_paise: i.unitPricePaise,
            customisations: i.customisations,
          })),
        },
        idempotencyKey.current,
      );
      const readyAt = mode === "scheduled" ? scheduledAt : ready?.ready_at;
      if (payment !== "CASH") {
        const checkout = await api.createPaymentCheckout(order.id);
        if (checkout.provider === "simulated") {
          // DEMO payment (local dev only, labelled in the UI).
          await api.simulatePaid(order.id);
          setDemoPayment(true);
        } else if (checkout.provider === "razorpay" && checkout.razorpay_order_id && checkout.key_id) {
          // Open Razorpay Checkout (WebView). Success is verified
          // server-side in onRazorpaySuccess; the order is unpaid
          // until then. Retrying reuses the same order (idempotency).
          pendingOrder.current = { id: Number(order.id), total_paise: order.total_paise, readyAt };
          setRazorpayCheckout(checkout);
          setPhase("form");
          return;
        } else {
          throw new Error(
            `Online payment via ${checkout.provider} is not available in the app yet — your order is placed but unpaid. Choose Pay at Counter or try again later.`,
          );
        }
      }
      await finishOrder(Number(order.id), order.total_paise, readyAt);
    } catch (err) {
      setError(errorMessage(err));
      setPhase("failed");
    }
  };

  if (items.length === 0 && phase !== "success") {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={{ fontSize: 17, fontWeight: "700", color: C.text }}>Your cart is empty</Text>
        <PrimaryButton label="Find restaurants" onPress={() => router.push("/(tabs)")} style={{ marginTop: 16 }} />
      </View>
    );
  }

  if (phase === "processing") {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={{ fontSize: 18, fontWeight: "800", color: C.text }}>Placing your order…</Text>
        <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 8, textAlign: "center", lineHeight: 20 }}>
          Confirming with the restaurant and processing payment. Please don&apos;t close the app.
        </Text>
      </View>
    );
  }

  if (phase === "failed") {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={{ fontSize: 18, fontWeight: "800", color: C.text }}>Payment failed</Text>
        <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 8, textAlign: "center", lineHeight: 20 }}>
          {error ?? "Something went wrong while placing your order."}
        </Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 8, textAlign: "center", lineHeight: 18 }}>
          No duplicate order was created — retrying reuses the same order request.
        </Text>
        <PrimaryButton label="Try again" onPress={() => setPhase("form")} style={{ marginTop: 20, width: "100%" }} />
        <PrimaryButton label="Back to cart" onPress={() => router.push("/cart")} variant="outline" style={{ marginTop: 12, width: "100%" }} />
      </View>
    );
  }

  if (phase === "success" && placedOrder) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <View style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 18 }}>
          <Text style={{ fontSize: 20, fontWeight: "800", color: C.primaryPurple }}>Order confirmed!</Text>
          <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 6, lineHeight: 20 }}>
            {payment === "CASH"
              ? "Pay at the counter when you collect your order."
              : demoPayment
                ? "Demo payment completed — no real money moved. Show your pickup code at the restaurant."
                : "Payment received. Show your pickup code at the restaurant."}
          </Text>
        </View>
        <View style={[styles.card, { marginTop: 16 }]}>
          {[
            ["Order number", `#${placedOrder.id}`],
            ["Restaurant", restaurantName ?? "—"],
            ["Pickup", mode === "quick" ? "Quick Pickup" : "Scheduled pickup"],
            ["Ready time", placedOrder.readyAt ? new Date(placedOrder.readyAt).toLocaleString("en-IN") : "Confirmed by the restaurant"],
            ["Counter", capacity ? `Counter ${capacity.counter_count > 1 ? `1 of ${capacity.counter_count}` : "1"}` : "Main counter"],
            ["Status", "Placed — waiting for the restaurant to accept"],
            ["Total paid", inr(placedOrder.total_paise)],
          ].map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 }}>
              <Text style={{ color: C.textSecondary, fontSize: 14 }}>{k}</Text>
              <Text style={{ fontWeight: "700", color: C.text, fontSize: 14, textAlign: "right", flex: 1, marginLeft: 12 }}>{v}</Text>
            </View>
          ))}
        </View>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 14, lineHeight: 19 }}>
          Pickup instructions: collect from the counter shown above and show your pickup OTP or QR code.
          You can cancel free of charge until the restaurant accepts your order.
        </Text>
        <PrimaryButton label="Track order" onPress={() => router.replace({ pathname: "/orders/[id]", params: { id: placedOrder.id, fresh: "1" } })} style={{ marginTop: 20 }} />
        <PrimaryButton label="Back to Home" onPress={() => router.replace("/(tabs)")} variant="outline" style={{ marginTop: 12 }} />
      </ScrollView>
    );
  }

  const dates = [0, 1, 2].map((n) => addDays(todayISO(), n));
  const quickUnavailable = mode === "quick" && ready && !ready.quick_pickup_available;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.sectionTitle}>Your details</Text>
      <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Full name</Text>
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <>
            <TextInput style={[styles.input, fieldState.error && styles.inputError]} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} placeholder="Your name" placeholderTextColor={C.textSecondary} />
            {fieldState.error ? <Text style={styles.fieldError}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
      <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Phone</Text>
      <Controller
        control={control}
        name="phone"
        render={({ field, fieldState }) => (
          <>
            <TextInput style={[styles.input, fieldState.error && styles.inputError]} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} keyboardType="phone-pad" placeholder="+91 98765 43210" placeholderTextColor={C.textSecondary} />
            {fieldState.error ? <Text style={styles.fieldError}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Pickup from {restaurantName}</Text>
      {/* Pickup mode: Quick Pickup default; Schedule for Later reveals date/time. */}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        {(
          [
            { key: "quick", label: "Quick Pickup" },
            { key: "scheduled", label: "Schedule for Later" },
          ] as const
        ).map((opt) => (
          <Pressable
            key={opt.key}
            onPress={() => {
              setMode(opt.key);
              if (opt.key === "quick") setWindow(null);
            }}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: mode === opt.key ? C.primaryPurple : C.border,
              backgroundColor: mode === opt.key ? C.lavender : "#FFFFFF",
              alignItems: "center",
            }}
          >
            <Text style={{ fontWeight: "700", fontSize: 14, color: mode === opt.key ? C.primaryPurple : C.text }}>{opt.label}</Text>
          </Pressable>
        ))}
      </View>

      {mode === "quick" ? (
        <View style={[styles.card, { marginTop: 12 }]}>
          {readyQuery.isPending ? (
            <Text style={{ color: C.textSecondary, fontSize: 14 }}>Checking the kitchen…</Text>
          ) : ready ? (
            <>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: C.textSecondary, fontSize: 14 }}>Ready in</Text>
                <Text style={{ fontWeight: "800", color: C.text, fontSize: 15 }}>
                  ~{ready.estimated_minutes} min ({ready.estimated_range_minutes[0]}–{ready.estimated_range_minutes[1]} min)
                </Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
                <Text style={{ color: C.textSecondary, fontSize: 14 }}>Kitchen load</Text>
                <Text style={{ fontWeight: "600", color: ready.overloaded ? C.danger : C.text, fontSize: 14 }}>
                  {ready.active_orders} active order{ready.active_orders === 1 ? "" : "s"}
                  {ready.busy_mode ? " • busy" : ""}
                </Text>
              </View>
              {ready.ordering_paused ? (
                <Text style={{ color: C.danger, fontSize: 13, marginTop: 8, fontWeight: "700" }}>
                  This restaurant has paused ordering right now.
                </Text>
              ) : null}
              {quickUnavailable ? (
                <Text style={{ color: C.danger, fontSize: 13, marginTop: 8, fontWeight: "600" }}>
                  Quick Pickup can&apos;t be met right now — the kitchen is at capacity.
                  {ready.suggested_scheduled_time
                    ? ` Try a scheduled pickup from ${new Date(ready.suggested_scheduled_time).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}.`
                    : " Try scheduling for later."}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={{ color: C.textSecondary, fontSize: 14 }}>Ready-time estimate unavailable.</Text>
          )}
        </View>
      ) : (
        <View style={{ marginTop: 12 }}>
          <Text style={[styles.fieldLabel]}>Pickup date</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {dates.map((d) => (
              <Pressable
                key={d}
                onPress={() => {
                  setDate(d);
                  setWindow(null);
                }}
                style={{ flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: date === d ? C.primaryPurple : C.border, backgroundColor: date === d ? C.lavender : "#FFFFFF", alignItems: "center" }}
              >
                <Text style={{ fontWeight: "700", fontSize: 13, color: date === d ? C.primaryPurple : C.text }}>{dateLabel(d)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Pickup time (only available times shown)</Text>
          {windowsQuery.isPending ? (
            <Text style={{ color: C.textSecondary, fontSize: 14 }}>Loading available times…</Text>
          ) : windows.filter((w) => w.is_available).length === 0 ? (
            <Text style={{ color: C.textSecondary, fontSize: 14 }}>No pickup times left on this date — try another day.</Text>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {windows.filter((w) => w.is_available).map((w) => (
                <Pressable
                  key={w.slot_id}
                  onPress={() => setWindow(w)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: window?.slot_id === w.slot_id ? C.primaryPurple : C.border,
                    backgroundColor: window?.slot_id === w.slot_id ? C.lavender : "#FFFFFF",
                  }}
                >
                  <Text style={{ fontWeight: "700", fontSize: 13, color: window?.slot_id === w.slot_id ? C.primaryPurple : C.text }}>
                    {w.start_time} – {w.end_time}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}

      {/* Pickup info */}
      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Pickup info</Text>
      <View style={[styles.card, { marginTop: 10 }]}>
        <Text style={{ fontSize: 14, color: C.text, lineHeight: 20 }}>
          {[restaurant?.address, restaurant?.area, restaurant?.city].filter(Boolean).join(", ") || "Restaurant address shown on the menu page."}
        </Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 6 }}>
          Counter: {capacity ? `Counter 1${capacity.counter_count > 1 ? ` of ${capacity.counter_count}` : ""}` : "Main counter"} · Show your pickup OTP or QR code at the counter.
        </Text>
      </View>

      {/* Order summary with thumbnails */}
      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Order summary</Text>
      <View style={[styles.card, { marginTop: 10 }]}>
        {items.map((i) => (
          <View key={i.key} style={{ flexDirection: "row", gap: 10, paddingVertical: 6, alignItems: "center" }}>
            {i.imageUrl ? (
              <Image source={{ uri: i.imageUrl }} style={{ width: 44, height: 44, borderRadius: 8 }} resizeMode="cover" />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontWeight: "600", fontSize: 14 }}>
                {i.quantity} × {i.name}
              </Text>
              {i.customisationLabel ? (
                <Text style={{ color: C.textSecondary, fontSize: 12, marginTop: 2 }}>{i.customisationLabel}</Text>
              ) : null}
            </View>
            <Text style={{ fontWeight: "600", color: C.text }}>{inr(i.unitPricePaise * i.quantity)}</Text>
          </View>
        ))}
        <View style={[styles.divider, { marginVertical: 8 }]} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
          <Text style={{ color: C.textSecondary }}>Subtotal</Text>
          <Text style={{ color: C.text }}>{inr(subtotal)}</Text>
        </View>
        {serverDiscount > 0 ? (
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
            <Text style={{ color: C.success }}>{appliedLabel}</Text>
            <Text style={{ color: C.success }}>−{inr(serverDiscount)}</Text>
          </View>
        ) : null}
        {(preview?.points_discount_paise ?? 0) > 0 ? (
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
            <Text style={{ color: C.success }}>Loyalty points ({preview?.points_redeemed ?? pointsToRedeem} pts)</Text>
            <Text style={{ color: C.success }}>−{inr(preview?.points_discount_paise ?? 0)}</Text>
          </View>
        ) : null}
        {previewError ? (
          <Text style={{ fontSize: 12, color: C.danger, marginTop: 4 }}>
            Server totals unavailable ({previewError}) — showing an estimate; the server confirms the final total when you place the order.
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
          <Text style={{ color: C.textSecondary }}>Taxes (GST {Math.round(gstRate * 100)}%){preview ? "" : " — estimate"}</Text>
          <Text style={{ color: C.text }}>{inr(gst)}</Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 8 }}>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>Total to pay</Text>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>{inr(total)}</Text>
        </View>
      </View>

      {checkoutOutlet ? (
        <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>Pickup — {checkoutOutlet.name}</Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
            {checkoutOutlet.pickup_instructions ?? "Show your pickup OTP or QR code at the counter."}
            {checkoutOutlet.pickup_counter ? ` (Counter: ${checkoutOutlet.pickup_counter})` : ""}
          </Text>
        </View>
      ) : null}

      {user && loyalty ? (
        <View style={{ marginTop: 24 }}>
          <Text style={styles.sectionTitle}>Loyalty points</Text>
          <View style={[styles.card, { marginTop: 10 }]}>
            <Text style={{ fontSize: 14, color: C.text }}>
              Balance: <Text style={{ fontWeight: "800" }}>{loyalty.points_balance} points</Text> · Tier: <Text style={{ fontWeight: "800" }}>{loyalty.tier}</Text>
            </Text>
            <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>
              1 point per ₹{loyalty.earn_paise_per_point / 100} spent · 1 point = ₹{loyalty.point_value_paise / 100} · at most {loyalty.max_redeem_percent}% of the subtotal per order. Points are deducted only after payment succeeds.
            </Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10, alignItems: "center" }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={pointsInput}
                onChangeText={(t) => setPointsInput(t.replace(/[^0-9]/g, ""))}
                placeholder={`Points to use (max ${loyalty.points_balance})`}
                placeholderTextColor={C.textSecondary}
                keyboardType="number-pad"
              />
              <Pressable onPress={() => setPointsInput(String(Math.min(loyalty.points_balance, Math.floor((subtotal * loyalty.max_redeem_percent / 100) / loyalty.point_value_paise))))} style={{ paddingVertical: 10, paddingHorizontal: 12 }}>
                <Text style={{ color: C.primaryPurple, fontWeight: "800" }}>Use max</Text>
              </Pressable>
            </View>
            {previewError && pointsToRedeem > 0 ? (
              <Text style={{ fontSize: 12, color: C.danger, marginTop: 6 }}>{previewError}</Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Payment</Text>
      {PAYMENT_OPTIONS.map((opt) => (
        <Pressable
          key={opt.key}
          onPress={() => setPayment(opt.key)}
          style={[styles.card, { marginTop: 10, borderColor: payment === opt.key ? C.primaryPurple : C.border, backgroundColor: payment === opt.key ? C.lavender : "#FFFFFF" }]}
        >
          <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{opt.title}</Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>{opt.note}</Text>
        </Pressable>
      ))}
      {payment !== "CASH" ? (
        <Text style={{ fontSize: 12, color: onlineUnavailable ? C.danger : C.textSecondary, marginTop: 8, lineHeight: 17 }}>
          {methods == null
            ? "Checking payment options…"
            : methods.demo
              ? "DEMO payment: no real money moves. Razorpay is not configured on the server yet."
              : methods.online_enabled
                ? "Secure payment by Razorpay — UPI, cards, net banking and wallets. You will confirm in the Razorpay checkout."
                : "Online payments are not configured yet. Please choose Pay at Counter."}
        </Text>
      ) : null}

      <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 16 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>Cancellation policy</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
          You can cancel free of charge until the restaurant accepts your order. After acceptance, cancellation
          is at the restaurant&apos;s discretion and any refund follows the payment status shown on the order.
        </Text>
      </View>

      {error ? <Text style={[styles.fieldError, { fontSize: 13, marginTop: 14 }]}>{error}</Text> : null}
      <PrimaryButton
        label={`Place order · ${inr(total)}`}
        onPress={() => void handleSubmit(placeOrder)()}
        loading={formState.isSubmitting}
        disabled={quickUnavailable === true || (mode === "scheduled" && !window) || onlineUnavailable}
        style={{ marginTop: 20 }}
      />
      <Text style={{ fontSize: 12, color: C.textSecondary, textAlign: "center", marginTop: 10 }}>
        The final total is confirmed by the server after you place the order.
      </Text>
      <RazorpayCheckout
        checkout={razorpayCheckout}
        onSuccess={(r) => void onRazorpaySuccess(r)}
        onFailure={onRazorpayFailure}
        onCancel={onRazorpayCancel}
      />
    </ScrollView>
  );
}
