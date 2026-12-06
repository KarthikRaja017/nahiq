import React, { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { PickupSlot } from "@nahiq/api-client";
import { api, errorMessage } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { useCart } from "../src/store/cart";
import { SlotPicker } from "../src/components/SlotPicker";
import { C, PrimaryButton, styles } from "../src/components/ui";
import { dateLabel, inr, todayISO } from "../src/lib/format";

const schema = z.object({
  name: z.string().min(2, "Please enter your name"),
  phone: z.string().regex(/^\+?[0-9]{10,13}$/, "Enter a valid phone number"),
});
type Form = z.infer<typeof schema>;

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

export default function Checkout() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coupon?: string }>();
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const items = useCart((s) => s.items);
  const restaurantId = useCart((s) => s.restaurantId);
  const restaurantName = useCart((s) => s.restaurantName);
  const subtotal = useCart((s) => s.subtotalPaise());
  const clearCart = useCart((s) => s.clearCart);

  const [date, setDate] = useState(todayISO());
  const [slot, setSlot] = useState<PickupSlot | null>(null);
  const [payment, setPayment] = useState<"online" | "pay_at_restaurant">("online");
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  // One Idempotency-Key per checkout attempt; reused on retry so a double-tap
  // or a retry after a network blip cannot create a duplicate order.
  const idempotencyKey = useRef(generateIdempotencyKey());

  // Any coupon code from the cart is re-validated server-side here so the
  // estimate matches what the server will apply at order time.
  const coupon = params.coupon?.trim().toUpperCase() || null;
  const [discount, setDiscount] = useState(0);
  useEffect(() => {
    if (!coupon || !restaurantId) { setDiscount(0); return; }
    let live = true;
    void api.validateCoupon({ code: coupon, restaurant_id: restaurantId, subtotal_paise: subtotal })
      .then((res) => { if (live) setDiscount(res.discount_paise); })
      .catch(() => { if (live) setDiscount(0); });
    return () => { live = false; };
  }, [coupon, restaurantId, subtotal]);

  const { control, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.full_name ?? "", phone: user?.phone ?? "" },
  });

  const placeOrder = async (values: Form) => {
    if (!restaurantId || items.length === 0) {
      setError("Your cart is empty.");
      return;
    }
    if (!slot) {
      setError("Please choose a pickup slot first.");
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
    setPlacing(true);
    try {
      const order = await api.createOrder(
        {
          restaurant_id: Number(restaurantId),
          pickup_slot_id: Number(slot.id),
          payment_method: payment,
          customer_name: values.name,
          customer_phone: values.phone,
          ...(coupon ? { coupon_code: coupon } : {}),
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
      clearCart();
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      router.replace({ pathname: "/orders/[id]", params: { id: String(order.id), fresh: "1" } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPlacing(false);
    }
  };

  if (items.length === 0) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={{ fontSize: 17, fontWeight: "700", color: C.text }}>Your cart is empty</Text>
        <PrimaryButton label="Find restaurants" onPress={() => router.push("/(tabs)")} style={{ marginTop: 16 }} />
      </View>
    );
  }

  const dates = [0, 1, 2].map((n) => addDays(todayISO(), n));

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
      <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Pickup date</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {dates.map((d) => (
          <Pressable
            key={d}
            onPress={() => {
              setDate(d);
              setSlot(null);
            }}
            style={{ flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: date === d ? C.primaryPurple : C.border, backgroundColor: date === d ? C.lavender : "#FFFFFF", alignItems: "center" }}
          >
            <Text style={{ fontWeight: "700", fontSize: 13, color: date === d ? C.primaryPurple : C.text }}>{dateLabel(d)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ height: 380, marginTop: 12, borderWidth: 1, borderColor: C.border, borderRadius: 16, overflow: "hidden" }}>
        {restaurantId ? (
          <SlotPicker restaurantId={restaurantId} date={date} selectedId={slot?.id ?? null} onSelect={setSlot} />
        ) : null}
      </View>

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Payment</Text>
      {(
        [
          { key: "online", title: "Pay online", note: "Simulated provider for local dev — no real money moves." },
          { key: "pay_at_restaurant", title: "Pay at restaurant", note: "Pay when you collect your order, if the restaurant supports it." },
        ] as const
      ).map((opt) => (
        <Pressable
          key={opt.key}
          onPress={() => setPayment(opt.key)}
          style={[styles.card, { marginTop: 10, borderColor: payment === opt.key ? C.primaryPurple : C.border, backgroundColor: payment === opt.key ? C.lavender : "#FFFFFF" }]}
        >
          <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{opt.title}</Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>{opt.note}</Text>
        </Pressable>
      ))}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Order summary</Text>
      <View style={[styles.card, { marginTop: 10 }]}>
        {items.map((i) => (
          <View key={i.key} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
            <Text style={{ color: C.text, flex: 1 }}>
              {i.quantity} × {i.name}
            </Text>
            <Text style={{ fontWeight: "600", color: C.text }}>{inr(i.unitPricePaise * i.quantity)}</Text>
          </View>
        ))}
        <View style={[styles.divider, { marginVertical: 8 }]} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
          <Text style={{ color: C.textSecondary }}>Subtotal</Text>
          <Text style={{ color: C.text }}>{inr(subtotal)}</Text>
        </View>
        {discount > 0 ? (
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
            <Text style={{ color: C.success }}>Coupon {coupon}</Text>
            <Text style={{ color: C.success }}>−{inr(discount)}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
          <Text style={{ color: C.textSecondary }}>Taxes (GST)</Text>
          <Text style={{ color: C.text }}>Calculated by server</Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 8 }}>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>Estimated total</Text>
          <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>{inr(subtotal - discount)}</Text>
        </View>
      </View>

      <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 16 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>Cancellation policy</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
          You can cancel free of charge until the restaurant accepts your order. After acceptance, cancellation
          is at the restaurant&apos;s discretion and any refund follows the payment status shown on the order.
        </Text>
      </View>

      {error ? <Text style={[styles.fieldError, { fontSize: 13, marginTop: 14 }]}>{error}</Text> : null}
      <PrimaryButton
        label={placing ? "Placing order…" : `Place order · ${inr(subtotal - discount)}`}
        onPress={() => void handleSubmit(placeOrder)()}
        loading={placing || formState.isSubmitting}
        disabled={placing}
        style={{ marginTop: 20 }}
      />
      <Text style={{ fontSize: 12, color: C.textSecondary, textAlign: "center", marginTop: 10 }}>
        Final total including GST is confirmed by the server after you place the order.
      </Text>
    </ScrollView>
  );
}
