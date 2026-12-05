import React, { useEffect, useMemo, useState } from "react";
import { Alert, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, MapPin, ShoppingBag, Star } from "lucide-react-native";
import type { MenuItem } from "@nahiq/api-client";
import { api, errorMessage } from "../../src/lib/api";
import { useCart } from "../../src/store/cart";
import { usePreferences } from "../../src/store/preferences";
import { CustomiseSheet, type CustomisedSelection } from "../../src/components/CustomiseSheet";
import { C, Chip, EmptyState, ErrorView, LoadingView, PrimaryButton, VegMark, styles } from "../../src/components/ui";
import { inr } from "../../src/lib/format";

export default function RestaurantDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const addItem = useCart((s) => s.addItem);
  const replaceWith = useCart((s) => s.replaceWith);
  const cartCount = useCart((s) => s.itemCount());
  const cartSubtotal = useCart((s) => s.subtotalPaise());
  const cartRestaurantId = useCart((s) => s.restaurantId);
  const addRecentlyViewed = usePreferences((s) => s.addRecentlyViewed);
  const [menuQuery, setMenuQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [customising, setCustomising] = useState<MenuItem | null>(null);

  const query = useQuery({
    queryKey: ["restaurant", id],
    queryFn: () => api.getRestaurant(id),
    enabled: Boolean(id),
  });

  const restaurant = query.data;
  const menu = restaurant?.menu ?? [];

  // The contract carries only `category_id` per menu item — no category names.
  // Group by category_id and label groups generically until the backend
  // returns category names.
  const categories = useMemo(() => {
    const seen = new Map<string, MenuItem[]>();
    for (const item of menu) {
      const key = item.category_id ?? "menu";
      const list = seen.get(key) ?? [];
      list.push(item);
      seen.set(key, list);
    }
    return [...seen.entries()].map(([key, items]) => ({
      key,
      label: key === "menu" ? "Menu" : `Category ${key.slice(0, 6)}`,
      items,
    }));
  }, [menu]);

  const visibleItems = useMemo(() => {
    let list = category ? (categories.find((c) => c.key === category)?.items ?? []) : menu;
    if (menuQuery.trim()) {
      const q = menuQuery.trim().toLowerCase();
      list = list.filter(
        (i) => i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q),
      );
    }
    if (vegOnly) list = list.filter((i) => i.is_veg);
    return list;
  }, [menu, category, categories, menuQuery, vegOnly]);

  useEffect(() => {
    if (id) addRecentlyViewed(id);
  }, [id, addRecentlyViewed]);

  const addToCart = (item: MenuItem, selection: CustomisedSelection, quantity: number) => {
    if (!restaurant) return;
    const payload = {
      menuItemId: item.id,
      name: item.name,
      isVeg: item.is_veg,
      unitPricePaise: selection.unitPricePaise,
      basePricePaise: item.price_paise,
      customisations: selection.customisations,
      customisationLabel: selection.label,
    };
    const result = addItem(restaurant.id, restaurant.name, payload, quantity);
    if (result === "conflict") {
      Alert.alert(
        "Start a new order?",
        `Your cart has items from another restaurant. Adding from ${restaurant.name} will clear your current cart.`,
        [
          { text: "Keep current cart", style: "cancel" },
          {
            text: "Clear & add",
            style: "destructive",
            onPress: () => replaceWith(restaurant.id, restaurant.name, payload, quantity),
          },
        ],
      );
      return;
    }
    setCustomising(null);
  };

  if (query.isPending) return <LoadingView />;
  if (query.isError || !restaurant) {
    return (
      <ErrorView
        message={query.isError ? errorMessage(query.error) : "Restaurant not found."}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const open = restaurant.is_open && restaurant.accepts_orders;

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <ScrollView style={{ flex: 1 }}>
        {restaurant.cover_url ? (
          <Image source={{ uri: restaurant.cover_url }} style={{ width: "100%", height: 200 }} resizeMode="cover" />
        ) : (
          <View style={{ width: "100%", height: 140, backgroundColor: C.lavender, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 40, fontWeight: "800", color: C.royalPurple }}>{restaurant.name.slice(0, 1)}</Text>
          </View>
        )}
        <View style={{ padding: 16 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: C.text }}>{restaurant.name}</Text>
          <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>
            {restaurant.cuisines.join(" • ") || "Restaurant"}
          </Text>
          <View style={{ flexDirection: "row", gap: 16, marginTop: 12, flexWrap: "wrap" }}>
            {restaurant.rating != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Star size={15} color={C.orange} fill={C.orange} />
                <Text style={{ fontWeight: "700", color: C.text }}>{restaurant.rating.toFixed(1)}</Text>
              </View>
            ) : null}
            {restaurant.avg_pickup_minutes != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Clock size={15} color={C.textSecondary} />
                <Text style={{ color: C.textSecondary, fontSize: 13 }}>Pickup in ~{restaurant.avg_pickup_minutes} min</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ fontSize: 13, fontWeight: "700", color: open ? C.success : C.danger, marginTop: 10 }}>
            {open ? "Open — accepting pickup orders" : "Currently closed — ordering unavailable"}
          </Text>
          {restaurant.address ? (
            <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
              <MapPin size={15} color={C.textSecondary} />
              <Text style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>
                {[restaurant.address, restaurant.area, restaurant.city].filter(Boolean).join(", ")}
              </Text>
            </View>
          ) : null}
          {restaurant.description ? (
            <Text style={{ fontSize: 14, color: C.textSecondary, lineHeight: 20, marginTop: 10 }}>{restaurant.description}</Text>
          ) : null}

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, marginTop: 18 }}>
            <TextInput
              style={{ flex: 1, paddingVertical: 11, fontSize: 15, color: C.text }}
              value={menuQuery}
              onChangeText={setMenuQuery}
              placeholder="Search the menu…"
              placeholderTextColor={C.textSecondary}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
            <Chip label="All" selected={category === null} onPress={() => setCategory(null)} />
            {categories.map((c) => (
              <Chip key={c.key} label={c.label} selected={category === c.key} onPress={() => setCategory(c.key)} />
            ))}
            <Chip label="Veg only" selected={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
          </ScrollView>

          {visibleItems.length === 0 ? (
            <EmptyState title="No dishes match" body="Try a different search or category." />
          ) : (
            visibleItems.map((item) => (
              <View key={item.id} style={[styles.card, { marginBottom: 10, flexDirection: "row", gap: 12 }]}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <VegMark veg={item.is_veg} />
                    <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, flex: 1 }}>{item.name}</Text>
                  </View>
                  {item.description ? (
                    <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }} numberOfLines={2}>
                      {item.description}
                    </Text>
                  ) : null}
                  <Text style={{ fontSize: 14, fontWeight: "700", color: C.text, marginTop: 6 }}>{inr(item.price_paise)}</Text>
                  {item.prep_minutes != null ? (
                    <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>~{item.prep_minutes} min prep</Text>
                  ) : null}
                </View>
                <View style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
                  {item.image_url ? (
                    <Image source={{ uri: item.image_url }} style={{ width: 72, height: 72, borderRadius: 12 }} resizeMode="cover" />
                  ) : null}
                  <PrimaryButton
                    label={item.is_available && open ? "Add" : "Unavailable"}
                    disabled={!item.is_available || !open}
                    onPress={() => setCustomising(item)}
                    style={{ paddingVertical: 8, paddingHorizontal: 16, marginTop: 8 }}
                  />
                </View>
              </View>
            ))
          )}
          <View style={{ height: 90 }} />
        </View>
      </ScrollView>

      {cartCount > 0 && cartRestaurantId === restaurant.id ? (
        <Pressable
          onPress={() => router.push("/cart")}
          style={{ position: "absolute", left: 16, right: 16, bottom: 20, backgroundColor: C.primaryPurple, borderRadius: 14, paddingVertical: 15, paddingHorizontal: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ShoppingBag size={18} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{cartCount} item{cartCount > 1 ? "s" : ""}</Text>
          </View>
          <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>View cart · {inr(cartSubtotal)}</Text>
        </Pressable>
      ) : null}

      <CustomiseSheet
        visible={customising !== null}
        item={customising}
        onClose={() => setCustomising(null)}
        onAdd={(sel, qty) => {
          if (customising) addToCart(customising, sel, qty);
        }}
      />
    </View>
  );
}
