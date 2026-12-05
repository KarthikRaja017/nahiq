import React, { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { useCart } from "../src/store/cart";
import { api, errorMessage, isNetworkError } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { C, EmptyState, PrimaryButton, VegMark, styles } from "../src/components/ui";
import { inr } from "../src/lib/format";

/**
 * Coupons are validated server-side (POST /coupons/validate) and the
 * discount is applied again by the server when the order is placed —
 * the amount shown here is only an estimate.
 */
export default function CartScreen() {
  const router = useRouter();
  const items = useCart((s) => s.items);
  const restaurantId = useCart((s) => s.restaurantId);
  const restaurantName = useCart((s) => s.restaurantName);
  const setQuantity = useCart((s) => s.setQuantity);
  const removeItem = useCart((s) => s.removeItem);
  const clearCart = useCart((s) => s.clearCart);
  const subtotal = useCart((s) => s.subtotalPaise());
  const user = useAuth((s) => s.user);
  const [coupon, setCoupon] = useState("");
  const [couponApplied, setCouponApplied] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  // Best-effort cart sync: keep the server cart in step with the local one
  // when logged in; offline, the local cart is the source of truth.
  useEffect(() => {
    if (!user || !restaurantId || items.length === 0) return;
    void api.syncMyCart({
      restaurant_id: restaurantId,
      items: items.map((i) => ({
        menu_item_id: i.menuItemId,
        quantity: i.quantity,
        customisations: i.customisations,
      })),
    }).catch(() => undefined);
  }, [user, restaurantId, items]);

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code) return;
    if (!restaurantId) { setCouponMsg("Pick a restaurant first."); return; }
    try {
      const res = await api.validateCoupon({ code, restaurant_id: restaurantId, subtotal_paise: subtotal });
      setCouponApplied(true);
      setDiscount(res.discount_paise);
      setCouponMsg(`${res.code} applied — ${inr(res.discount_paise)} off (server total is final).`);
    } catch (err) {
      setCouponApplied(false);
      setDiscount(0);
      setCouponMsg(isNetworkError(err) ? "Could not reach the server to check that code — try again when online." : errorMessage(err));
    }
  };

  if (items.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        <EmptyState
          title="Your cart is empty"
          body="Browse restaurants and add dishes to build your pickup order."
          actionLabel="Find restaurants"
          onAction={() => router.push("/(tabs)")}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <ScrollView style={{ flex: 1, padding: 16 }}>
        <Text style={{ fontSize: 15, color: C.textSecondary }}>
          Pickup from <Text style={{ fontWeight: "700", color: C.text }}>{restaurantName}</Text>
        </Text>
        <Pressable
          onPress={() =>
            Alert.alert("Clear cart?", "This removes all items.", [
              { text: "Cancel", style: "cancel" },
              { text: "Clear", style: "destructive", onPress: clearCart },
            ])
          }
          style={{ alignSelf: "flex-start", marginTop: 8 }}
        >
          <Text style={{ color: C.danger, fontWeight: "700", fontSize: 13 }}>Clear cart</Text>
        </Pressable>

        {items.map((item) => (
          <View key={item.key} style={[styles.card, { marginTop: 12 }]}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <VegMark veg={item.isVeg} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{item.name}</Text>
                {item.customisationLabel ? (
                  <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>{item.customisationLabel}</Text>
                ) : null}
                <Text style={{ fontSize: 14, color: C.text, marginTop: 4 }}>{inr(item.unitPricePaise)} each</Text>
              </View>
              <Pressable onPress={() => removeItem(item.key)} hitSlop={8} accessibilityLabel={`Remove ${item.name}`}>
                <Trash2 size={18} color={C.danger} />
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <Pressable
                  onPress={() => setQuantity(item.key, item.quantity - 1)}
                  style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }}
                >
                  <Text style={{ fontSize: 16, color: C.text }}>−</Text>
                </Pressable>
                <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{item.quantity}</Text>
                <Pressable
                  onPress={() => setQuantity(item.key, item.quantity + 1)}
                  style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }}
                >
                  <Text style={{ fontSize: 16, color: C.text }}>+</Text>
                </Pressable>
              </View>
              <Text style={{ fontSize: 15, fontWeight: "800", color: C.text }}>
                {inr(item.unitPricePaise * item.quantity)}
              </Text>
            </View>
          </View>
        ))}

        <View style={[styles.card, { marginTop: 16 }]}>
          <Text style={[styles.sectionTitle, { fontSize: 15 }]}>Coupon</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={coupon}
              onChangeText={(t) => {
                setCoupon(t);
                setCouponApplied(false);
                setDiscount(0);
              }}
              autoCapitalize="characters"
              placeholder="Enter coupon code"
              placeholderTextColor={C.textSecondary}
            />
            <PrimaryButton label="Apply" onPress={() => void applyCoupon()} variant="outline" />
          </View>
          {couponMsg ? <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8 }}>{couponMsg}</Text> : null}
        </View>

        <View style={[styles.card, { marginTop: 16 }]}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
            <Text style={{ color: C.textSecondary }}>Item subtotal</Text>
            <Text style={{ fontWeight: "600", color: C.text }}>{inr(subtotal)}</Text>
          </View>
          {discount > 0 ? (
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <Text style={{ color: C.success }}>Coupon discount ({coupon.trim().toUpperCase()})</Text>
              <Text style={{ fontWeight: "600", color: C.success }}>−{inr(discount)}</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
            <Text style={{ color: C.textSecondary }}>Taxes (GST)</Text>
            <Text style={{ fontWeight: "600", color: C.text }}>Calculated at checkout</Text>
          </View>
          <View style={[styles.divider, { marginVertical: 8 }]} />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>Estimated total</Text>
            <Text style={{ fontWeight: "800", color: C.text, fontSize: 16 }}>{inr(subtotal - discount)}</Text>
          </View>
          <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 6 }}>
            The server computes the final total including GST when you place the order.
          </Text>
        </View>
        <View style={{ height: 24 }} />
      </ScrollView>
      <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: C.border }}>
        <PrimaryButton label={`Proceed to checkout · ${inr(subtotal - discount)}`} onPress={() => router.push({ pathname: "/checkout", params: { coupon: couponApplied ? coupon.trim().toUpperCase() : "" } })} />
      </View>
    </View>
  );
}
