import React, { useEffect, useState } from "react";
import { Alert, Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "./typography";
import { useRouter } from "expo-router";
import { Pencil, Trash2 } from "lucide-react-native";
import { useCart } from "../store/cart";
import { api, errorMessage, isNetworkError } from "../lib/api";
import { useAuth } from "../store/auth";
import { C, EmptyState, PrimaryButton, VegMark, styles } from "./ui";
import { inr } from "../lib/format";
import { CustomiseSheet, type CustomisedSelection } from "./CustomiseSheet";
import type { MenuItem, Offer } from "@nahiq/api-client";

/**
 * Cart — items with customisations + images, quantity controls,
 * restaurant offers, server-validated coupon, taxes, final bill.
 * Coupons are validated server-side (POST /coupons/validate) and the
 * discount is applied again by the server when the order is placed —
 * the amount shown here is only an estimate.
 */
export function CartView() {
  const router = useRouter();
  const items = useCart((s) => s.items);
  const restaurantId = useCart((s) => s.restaurantId);
  const restaurantName = useCart((s) => s.restaurantName);
  const setQuantity = useCart((s) => s.setQuantity);
  const removeItem = useCart((s) => s.removeItem);
  const updateItem = useCart((s) => s.updateItem);
  const clearCart = useCart((s) => s.clearCart);
  const subtotal = useCart((s) => s.subtotalPaise());
  const user = useAuth((s) => s.user);
  const [coupon, setCoupon] = useState("");
  const [couponApplied, setCouponApplied] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ item: MenuItem; key: string } | null>(null);
  const [offers, setOffers] = useState<{ code: string; discount_type: string; discount_value: number }[]>([]);
  const [liveOffers, setLiveOffers] = useState<Offer[]>([]);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);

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

  useEffect(() => {
    if (!restaurantId) { setOffers([]); setLiveOffers([]); return; }
    void api.listCoupons(restaurantId)
      .then((cs) => setOffers(cs.filter((c) => c.is_active).slice(0, 3)))
      .catch(() => setOffers([]));
    void api.activeOffers(restaurantId)
      .then((os) => setLiveOffers(os.slice(0, 3)))
      .catch(() => setLiveOffers([]));
  }, [restaurantId]);

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code) return;
    if (!restaurantId) { setCouponMsg("Pick a restaurant first."); return; }
    try {
      const res = await api.validateCoupon({ code, restaurant_id: restaurantId, subtotal_paise: subtotal });
      setCouponApplied(true);
      setSelectedOffer(null);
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
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={{ width: 64, height: 64, borderRadius: 12 }} resizeMode="cover" />
              ) : null}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <VegMark veg={item.isVeg} />
                  <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, flex: 1 }}>{item.name}</Text>
                </View>
                {item.customisationLabel ? (
                  <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>{item.customisationLabel}</Text>
                ) : null}
                <Text style={{ fontSize: 14, color: C.text, marginTop: 4 }}>{inr(item.unitPricePaise)} each</Text>
              </View>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <Pressable
                  onPress={() =>
                    setEditing({
                      key: item.key,
                      item: {
                        id: item.menuItemId,
                        name: item.name,
                        price_paise: item.basePricePaise,
                        is_veg: item.isVeg,
                        is_available: true,
                        image_url: item.imageUrl ?? null,
                      } as MenuItem,
                    })
                  }
                  hitSlop={8}
                  accessibilityLabel={`Edit ${item.name}`}
                >
                  <Pencil size={17} color={C.primaryPurple} />
                </Pressable>
                <Pressable onPress={() => removeItem(item.key)} hitSlop={8} accessibilityLabel={`Remove ${item.name}`}>
                  <Trash2 size={18} color={C.danger} />
                </Pressable>
              </View>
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

        {offers.length > 0 || liveOffers.length > 0 ? (
          <View style={[styles.card, { marginTop: 16, backgroundColor: "#FFF4E8", borderColor: "#FFD9B0" }]}>
            <Text style={[styles.sectionTitle, { fontSize: 15 }]}>Offers at this restaurant</Text>
            {liveOffers.map((o) => (
              <Pressable
                key={`offer-${o.id}`}
                onPress={() => { setSelectedOffer(o); setCouponApplied(false); setDiscount(0); setCouponMsg(`${o.name} will be applied at checkout — the server confirms the discount.`); }}
                style={{ paddingVertical: 6 }}
              >
                <Text style={{ fontSize: 14, color: C.text, fontWeight: "600" }}>
                  {o.name} — {o.discount_type === "percent" ? `${o.discount_value}% off` : o.discount_type === "fixed" ? `${inr(o.discount_value)} off` : o.discount_type === "bogo" ? `Buy ${o.buy_quantity ?? 1} get ${o.free_quantity ?? 1} free` : "Free item"}
                  {selectedOffer?.id === o.id ? " ✓" : ""}
                </Text>
                <Text style={{ fontSize: 12, color: C.textSecondary }}>
                  {o.funding_source === "nahiq_funded" ? "NahiQ promotion · " : ""}Tap to apply at checkout (one discount per order)
                </Text>
              </Pressable>
            ))}
            {offers.map((o) => (
              <Pressable
                key={o.code}
                onPress={() => { setCoupon(o.code); setCouponApplied(false); setDiscount(0); setSelectedOffer(null); }}
                style={{ paddingVertical: 6 }}
              >
                <Text style={{ fontSize: 14, color: C.text, fontWeight: "600" }}>
                  {o.code} — {o.discount_type === "percent" ? `${o.discount_value}% off` : `${inr(o.discount_value)} off`}
                </Text>
                <Text style={{ fontSize: 12, color: C.textSecondary }}>Tap to apply at checkout</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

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
        <PrimaryButton label={`Proceed to checkout · ${inr(subtotal - discount)}`} onPress={() => router.push({ pathname: "/checkout", params: { coupon: couponApplied ? coupon.trim().toUpperCase() : "", offer: selectedOffer ? String(selectedOffer.id) : "" } })} />
      </View>

      <CustomiseSheet
        visible={editing !== null}
        item={editing?.item ?? null}
        initial={
          editing
            ? {
                customisations: items.find((i) => i.key === editing.key)?.customisations ?? {},
                quantity: items.find((i) => i.key === editing.key)?.quantity ?? 1,
              }
            : null
        }
        onClose={() => setEditing(null)}
        onAdd={(sel: CustomisedSelection, qty: number) => {
          if (!editing) return;
          const old = items.find((i) => i.key === editing.key);
          updateItem(
            editing.key,
            {
              menuItemId: editing.item.id,
              name: editing.item.name,
              isVeg: editing.item.is_veg,
              unitPricePaise: sel.unitPricePaise,
              basePricePaise: editing.item.price_paise,
              customisations: sel.customisations,
              customisationLabel: sel.label,
              imageUrl: old?.imageUrl ?? editing.item.image_url ?? null,
            },
            qty,
          );
          setEditing(null);
        }}
      />
    </View>
  );
}
