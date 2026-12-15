import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, Heart, MapPin, ShoppingBag, Star } from "lucide-react-native";
import type { MenuItem } from "@nahiq/api-client";
import { api, errorMessage } from "../../src/lib/api";
import { isLoggedInNow } from "../../src/store/auth";
import { useCart } from "../../src/store/cart";
import { useLocation } from "../../src/store/location";
import { usePreferences } from "../../src/store/preferences";
import { CustomiseSheet, type CustomisedSelection } from "../../src/components/CustomiseSheet";
import { C, Chip, EmptyState, ErrorView, LoadingView, PrimaryButton, VegMark, cardShadow, styles } from "../../src/components/ui";
import { inr } from "../../src/lib/format";
import { cuisinePhoto, dishPhoto, restaurantPhoto } from "../../src/lib/foodImages";

export default function RestaurantDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const addItem = useCart((s) => s.addItem);
  const replaceWith = useCart((s) => s.replaceWith);
  const cartCount = useCart((s) => s.itemCount());
  const cartSubtotal = useCart((s) => s.subtotalPaise());
  const cartRestaurantId = useCart((s) => s.restaurantId);
  const cartOutletId = useCart((s) => s.outletId);
  const setCartOutletId = useCart((s) => s.setOutletId);
  const [outletId, setOutletId] = useState<number | null>(null);
  const addRecentlyViewed = usePreferences((s) => s.addRecentlyViewed);
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);
  const toggleFavourite = usePreferences((s) => s.toggleFavourite);
  const [menuQuery, setMenuQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [customising, setCustomising] = useState<MenuItem | null>(null);
  const geoCoords = useLocation((s) => s.coords);
  // Phase 3 — break-time fit for a 30-min break + queue position.
  const breakFitQuery = useQuery({
    queryKey: ["break-fit", "restaurant", id, geoCoords?.latitude, geoCoords?.longitude],
    queryFn: () => api.breakTimeFit(geoCoords!.latitude, geoCoords!.longitude, 30, 8)
      .then((d) => [...d.fits, ...d.does_not_fit].find((f) => String(f.restaurant_id) === String(id)) ?? null),
    enabled: Boolean(id) && geoCoords !== null,
    staleTime: 30_000,
  });
  const [groupBusy, setGroupBusy] = useState(false);
  const startGroupOrder = async () => {
    if (!isLoggedInNow()) { Alert.alert("Log in to start a group order", "The organiser needs an account — friends can view the link without one."); return; }
    setGroupBusy(true);
    try {
      const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const g = await api.createGroupOrder({ restaurant_id: Number(id), title: `${restaurant?.name ?? "Group"} order`, deadline_at: deadline });
      router.push(`/group/${g.token}`);
    } catch (err) { Alert.alert("Could not start group order", errorMessage(err)); }
    finally { setGroupBusy(false); }
  };

  const query = useQuery({
    queryKey: ["restaurant", id],
    queryFn: async () => {
      const [rest, menuResp] = await Promise.all([
        api.getRestaurant(id),
        api.getRestaurantMenu(id).catch(() => null),
      ]);
      return { rest, menuResp };
    },
    enabled: Boolean(id),
  });

  // Live ready-time estimate from the Smart Ready-Time Engine.
  const readyQuery = useQuery({
    queryKey: ["ready-time", "restaurant", id],
    queryFn: () => api.getReadyTime(String(id)),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
  const offersQuery = useQuery({
    queryKey: ["coupons", "restaurant", id],
    queryFn: () => api.listCoupons(String(id)).catch(() => []),
    enabled: Boolean(id),
  });
  const liveOffersQuery = useQuery({
    queryKey: ["offers", "restaurant", id],
    queryFn: () => api.activeOffers(String(id)).catch(() => []),
    enabled: Boolean(id),
  });
  const reviewsQuery = useQuery({
    queryKey: ["reviews", "restaurant", id],
    queryFn: () => api.listRestaurantReviews(String(id)).catch(() => []),
    enabled: Boolean(id),
  });
  // Real ad events: if this restaurant has a live, admin-approved campaign,
  // record one impression per view and one menu visit per menu view.
  const liveAdQuery = useQuery({
    queryKey: ["live-ad", "restaurant", id],
    queryFn: () => api.liveAdCampaignForRestaurant(String(id)).catch(() => ({ campaign_id: null, restaurant_id: Number(id) })),
    enabled: Boolean(id),
    staleTime: 60_000,
  });
  const liveCampaignId = liveAdQuery.data?.campaign_id ?? null;
  const [adEventSent, setAdEventSent] = useState(false);
  useEffect(() => {
    if (!liveCampaignId || adEventSent || !isLoggedInNow()) return;
    setAdEventSent(true);
    void api.recordAdEvent(liveCampaignId, "impression").catch(() => undefined);
    void api.recordAdEvent(liveCampaignId, "menu_visit").catch(() => undefined);
  }, [liveCampaignId, adEventSent]);
  // Favourite dishes (server-side, with thumbnails on the Favourites screen).
  const favItemsQuery = useQuery({
    queryKey: ["favourite-items"],
    queryFn: () => api.listMyFavouriteItems().catch(() => []),
    enabled: isLoggedInNow(),
    staleTime: 30_000,
  });
  const favItemIds = useMemo(() => new Set((favItemsQuery.data ?? []).map((f) => String(f.menu_item_id))), [favItemsQuery.data]);
  const [reported, setReported] = useState<Set<number>>(new Set());
  const toggleFavItem = async (item: MenuItem) => {
    if (!isLoggedInNow()) { Alert.alert("Log in to save dishes", "Favourite dishes are saved to your account."); return; }
    try {
      if (favItemIds.has(String(item.id))) await api.removeMyFavouriteItem(item.id);
      else await api.addMyFavouriteItem(item.id);
      void favItemsQuery.refetch();
    } catch (err) { Alert.alert("Could not save", errorMessage(err)); }
  };
  const reportReview = (reviewId: number) => {
    Alert.alert("Report this review?", "It will be flagged for moderation.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Report",
        onPress: async () => {
          try {
            await api.reportReview(reviewId);
            setReported((prev) => new Set(prev).add(reviewId));
          } catch (err) { Alert.alert("Could not report", errorMessage(err)); }
        },
      },
    ]);
  };
  const capacityQuery = useQuery({
    queryKey: ["kitchen-capacity", "restaurant", id],
    queryFn: () => api.getKitchenCapacity(String(id)).catch(() => null),
    enabled: Boolean(id),
  });

  const restaurant = query.data?.rest;
  const outlets = restaurant?.outlets ?? [];
  const selectedOutlet = outlets.find((o) => o.id === outletId) ?? null;
  // Phase 4 (Scale) — per-outlet price / availability: the outlet's price
  // is what the customer pays (the server re-prices at checkout too).
  const effectiveItem = useCallback((item: MenuItem): MenuItem => {
    if (!selectedOutlet) return item;
    const ov = selectedOutlet.price_overrides?.find((o) => o.menu_item_id === Number(item.id));
    if (!ov) return item;
    return { ...item, price_paise: ov.price_paise ?? item.price_paise, is_available: item.is_available && ov.is_available };
  }, [selectedOutlet]);
  useEffect(() => { setCartOutletId(outletId); }, [outletId, setCartOutletId]);
  useEffect(() => {
    // Keep the outlet selection in sync with the cart (e.g. after a reload).
    if (cartOutletId !== null && outlets.some((o) => o.id === cartOutletId)) setOutletId(cartOutletId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data?.rest?.id]);
  const menuResp = query.data?.menuResp;

  const { menu, categories } = useMemo(() => {
    const normalizeItem = (item: MenuItem): MenuItem => ({
      ...item,
      id: String(item.id),
      category_id: item.category_id != null ? String(item.category_id) : null,
      prep_minutes: item.prep_minutes ?? item.prep_time_minutes ?? null,
    });

    if (menuResp?.categories) {
      const cats = menuResp.categories
        .map((c) => ({
          key: String(c.id),
          label: c.name,
          imageUrl: c.image_url ?? null,
          items: (c.items ?? []).map(normalizeItem),
        }))
        .filter((c) => c.items.length > 0);
      const uncat = (menuResp.uncategorised ?? []).map(normalizeItem);
      if (uncat.length > 0) {
        cats.push({ key: "menu", label: "Menu", imageUrl: null, items: uncat });
      }
      return {
        menu: cats.flatMap((c) => c.items),
        categories: cats,
      };
    }

    const raw = (restaurant?.menu_items ?? restaurant?.menu ?? []).map(normalizeItem);
    const seen = new Map<string, MenuItem[]>();
    for (const item of raw) {
      const key = item.category_id ?? "menu";
      const list = seen.get(key) ?? [];
      list.push(item);
      seen.set(key, list);
    }
    return {
      menu: raw,
      categories: [...seen.entries()].map(([key, items]) => ({
        key,
        label: key === "menu" ? "Menu" : `Category ${key.slice(0, 6)}`,
        imageUrl: null,
        items,
      })),
    };
  }, [restaurant, menuResp]);

  const visibleItems = useMemo(() => {
    // Only available items are shown (outlet overrides applied).
    let list = category ? (categories.find((c) => c.key === category)?.items ?? []) : menu;
    list = list.map(effectiveItem).filter((i) => i.is_available);
    if (menuQuery.trim()) {
      const q = menuQuery.trim().toLowerCase();
      list = list.filter(
        (i) => i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q),
      );
    }
    if (vegOnly) list = list.filter((i) => i.is_veg);
    return list;
  }, [menu, category, categories, menuQuery, vegOnly, effectiveItem]);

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
      imageUrl: item.image_url ?? null,
    };
    const restId = String(restaurant.id);
    const result = addItem(restId, restaurant.name, payload, quantity);
    if (result === "conflict") {
      Alert.alert(
        "Start a new order?",
        `Your cart has items from another restaurant. Adding from ${restaurant.name} will clear your current cart.`,
        [
          { text: "Keep current cart", style: "cancel" },
          {
            text: "Clear & add",
            style: "destructive",
            onPress: () => replaceWith(restId, restaurant.name, payload, quantity),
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
  const isFav = favourites.includes(String(restaurant.id));
  const ready = readyQuery.data;
  const offers = (offersQuery.data ?? []).filter((c) => c.is_active);
  const liveOffers = liveOffersQuery.data ?? [];
  const reviews = reviewsQuery.data ?? [];
  const capacity = capacityQuery.data;

  return (
    <View style={{ flex: 1, backgroundColor: "#FAF8FF" }}>
      <ScrollView style={{ flex: 1 }}>
        <View style={{ position: "relative" }}>
          <Image
            source={{ uri: restaurantPhoto(restaurant.name, restaurant.cuisines, restaurant.cover_url) }}
            style={{ width: "100%", height: 220 }}
            resizeMode="cover"
          />
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 70,
              backgroundColor: "rgba(21, 11, 42, 0.5)",
            }}
          />
          {restaurant.logo_url ? (
            <Image
              source={{ uri: restaurant.logo_url }}
              style={{
                position: "absolute",
                bottom: 14,
                left: 16,
                width: 56,
                height: 56,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: "#FFFFFF",
                backgroundColor: "#FFFFFF",
              }}
              resizeMode="cover"
            />
          ) : null}
        </View>
        <View style={{ padding: 16 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <Text style={{ fontSize: 22, fontWeight: "800", color: C.text, flex: 1 }}>{restaurant.name}</Text>
            <Pressable
              onPress={() => toggleFavourite(String(restaurant.id))}
              hitSlop={8}
              accessibilityLabel={isFav ? "Remove from favourites" : "Save to favourites"}
              style={{ padding: 6 }}
            >
              <Heart size={24} color={isFav ? C.orange : C.textSecondary} fill={isFav ? C.orange : "transparent"} />
            </Pressable>
          </View>
          <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>
            {restaurant.cuisines.join(" • ") || "Restaurant"}
          </Text>
          {restaurant.sponsored ? (
            <View style={{ alignSelf: "flex-start", backgroundColor: "#FFF4E8", borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 10 }}>
              <Text style={{ fontSize: 11, fontWeight: "800", color: C.orange }}>SPONSORED</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 16, marginTop: 12, flexWrap: "wrap" }}>
            {restaurant.rating != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Star size={15} color={C.orange} fill={C.orange} />
                <Text style={{ fontWeight: "700", color: C.text }}>{restaurant.rating.toFixed(1)}</Text>
                <Text style={{ color: C.textSecondary, fontSize: 13 }}>
                  ({restaurant.rating_count ?? reviews.length} review{(restaurant.rating_count ?? reviews.length) === 1 ? "" : "s"})
                </Text>
              </View>
            ) : null}
            {ready ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Clock size={15} color={C.textSecondary} />
                <Text style={{ color: C.textSecondary, fontSize: 13 }}>
                  Ready in ~{ready.estimated_minutes} min{ready.busy_mode ? " • busy" : ""}
                </Text>
              </View>
            ) : restaurant.avg_pickup_minutes != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Clock size={15} color={C.textSecondary} />
                <Text style={{ color: C.textSecondary, fontSize: 13 }}>Pickup in ~{restaurant.avg_pickup_minutes} min</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ fontSize: 13, fontWeight: "700", color: open ? C.success : C.danger, marginTop: 10 }}>
            {open ? "Open — accepting pickup orders" : "Currently closed — ordering unavailable"}
          </Text>
          {ready?.queue_position && ready.queue_position > 1 ? (
            <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 6 }}>
              {ready.orders_ahead} order{ready.orders_ahead === 1 ? "" : "s"} ahead of you in the kitchen queue.
            </Text>
          ) : null}
          {breakFitQuery.data ? (
            <View style={{ backgroundColor: breakFitQuery.data.fits ? "#EAF7EE" : "#FFF4E8", borderRadius: 12, padding: 12, marginTop: 10 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: breakFitQuery.data.fits ? C.success : C.orange }}>
                {breakFitQuery.data.fit_label}
              </Text>
              <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
                Ready ~{breakFitQuery.data.ready_minutes} min + travel ~{breakFitQuery.data.travel_minutes ?? "?"} min + 5 min pickup buffer.
              </Text>
            </View>
          ) : null}
          <Pressable onPress={() => void startGroupOrder()} disabled={groupBusy}
            style={{ marginTop: 12, backgroundColor: C.lavender, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12 }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: C.primaryPurple }}>
              {groupBusy ? "Starting group order…" : "Start a group order"}
            </Text>
            <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
              Share a link — friends add their own dishes before your deadline. You pay once at checkout.
            </Text>
          </Pressable>
          {restaurant.address ? (
            <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
              <MapPin size={15} color={C.textSecondary} />
              <Text style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>
                {[restaurant.address, restaurant.area, restaurant.city].filter(Boolean).join(", ")}
              </Text>
            </View>
          ) : null}
          {outlets.length > 0 ? (
            <View style={{ marginTop: 14 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: C.text }}>Choose outlet</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
                <Chip label="Main restaurant" selected={outletId === null} onPress={() => setOutletId(null)} />
                {outlets.filter((o) => o.is_active).map((o) => (
                  <Chip key={o.id} label={o.name} selected={outletId === o.id} onPress={() => setOutletId(o.id)} />
                ))}
              </ScrollView>
              {selectedOutlet ? (
                <Text style={{ fontSize: 13, color: C.textSecondary, lineHeight: 18 }}>
                  {selectedOutlet.address ?? ""}{selectedOutlet.pickup_counter ? ` · Pickup: ${selectedOutlet.pickup_counter}` : ""}
                  {selectedOutlet.pickup_instructions ? ` — ${selectedOutlet.pickup_instructions}` : ""}
                </Text>
              ) : null}
            </View>
          ) : null}
          {restaurant.description ? (
            <Text style={{ fontSize: 14, color: C.textSecondary, lineHeight: 20, marginTop: 10 }}>{restaurant.description}</Text>
          ) : null}

          {offers.length > 0 || liveOffers.length > 0 ? (
            <View style={{ backgroundColor: "#FFF4E8", borderRadius: 12, padding: 12, marginTop: 14 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: C.text }}>Available offers</Text>
              {liveOffers.slice(0, 3).map((o) => (
                <Text key={`offer-${o.id}`} style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
                  {o.name} — {o.discount_type === "percent" ? `${o.discount_value}% off` : o.discount_type === "fixed" ? `${inr(o.discount_value)} off` : o.discount_type === "bogo" ? `Buy ${o.buy_quantity ?? 1} get ${o.free_quantity ?? 1} free` : "Free item"}
                  {o.min_order_paise > 0 ? ` on orders above ${inr(o.min_order_paise)}` : ""}
                  {o.funding_source === "nahiq_funded" ? " · NahiQ promotion" : ""}
                </Text>
              ))}
              {offers.slice(0, 3).map((o) => (
                <Text key={o.id} style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
                  {o.code} — {o.discount_type === "percent" ? `${o.discount_value}% off` : `${inr(o.discount_value)} off`}
                  {o.min_order_paise > 0 ? ` on orders above ${inr(o.min_order_paise)}` : ""}
                </Text>
              ))}
              <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 6 }}>Offers are applied in the cart — one discount per order, confirmed by the server at checkout.</Text>
            </View>
          ) : null}

          <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: C.text }}>Pickup instructions{selectedOutlet ? ` — ${selectedOutlet.name}` : ""}</Text>
            <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
              {selectedOutlet?.pickup_instructions
                ? selectedOutlet.pickup_instructions
                : `Collect from ${capacity ? `counter 1${capacity.counter_count > 1 ? ` of ${capacity.counter_count}` : ""}` : "the main counter"} and show your pickup OTP or QR code. Orders are handed over only after verification.`}
              {selectedOutlet?.pickup_counter ? ` (Counter: ${selectedOutlet.pickup_counter})` : ""}
            </Text>
          </View>

          {menu.map(effectiveItem).filter((i) => i.is_available).length > 0 ? (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Best sellers</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 10 }}>
                {menu.map(effectiveItem).filter((i) => i.is_available).slice(0, 5).map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => open && setCustomising(effectiveItem(item))}
                    disabled={!open}
                    style={{ width: 160, borderWidth: 1, borderColor: C.border, borderRadius: 18, overflow: "hidden", backgroundColor: "#FFFFFF", ...cardShadow }}
                  >
                    <Image source={{ uri: dishPhoto(item.name, item.image_url) }} style={{ width: "100%", height: 100 }} resizeMode="cover" />
                    <View style={{ padding: 10 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <VegMark veg={item.is_veg} size={12} />
                        <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "700", color: C.text }} numberOfLines={1}>{item.name}</Text>
                      </View>
                      <Text style={{ fontSize: 13.5, fontWeight: "800", color: C.primaryPurple, marginTop: 6 }}>{inr(item.price_paise)}</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.border, backgroundColor: "#FFFFFF", borderRadius: 14, paddingHorizontal: 14, marginTop: 18 }}>
            <TextInput
              style={{ flex: 1, paddingVertical: 11, fontSize: 15, color: C.text }}
              value={menuQuery}
              onChangeText={setMenuQuery}
              placeholder="Search the menu…"
              placeholderTextColor={C.textSecondary}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 14, alignItems: "center" }}>
            <Chip label="All" selected={category === null} onPress={() => setCategory(null)} />
            {categories.map((c) => (
              <Pressable
                key={c.key}
                onPress={() => setCategory(c.key)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  paddingRight: 12,
                  paddingLeft: 5,
                  paddingVertical: 5,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor: category === c.key ? C.primaryPurple : C.border,
                  backgroundColor: category === c.key ? C.primaryPurple : "#FFFFFF",
                }}
              >
                <Image
                  source={{ uri: cuisinePhoto(c.label, c.imageUrl) }}
                  style={{ width: 26, height: 26, borderRadius: 13 }}
                  resizeMode="cover"
                />
                <Text style={{ fontSize: 13, fontWeight: "700", color: category === c.key ? "#FFFFFF" : C.text }}>
                  {c.label}
                </Text>
              </Pressable>
            ))}
            <Chip label="Veg only" selected={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
          </ScrollView>

          {visibleItems.length === 0 ? (
            <EmptyState title="No dishes match" body="Try a different search or category." />
          ) : (
            visibleItems.map((item) => (
              <Pressable key={item.id} onPress={() => open && setCustomising(effectiveItem(item))} disabled={!open}>
                <View style={[styles.card, { marginBottom: 12, flexDirection: "row", gap: 12, alignItems: "center" }]}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <VegMark veg={item.is_veg} />
                      <Text style={{ fontSize: 15.5, fontWeight: "800", color: C.text, flex: 1 }}>{item.name}</Text>
                    </View>
                    {item.description ? (
                      <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }} numberOfLines={2}>
                        {item.description}
                      </Text>
                    ) : null}
                    <Text style={{ fontSize: 14.5, fontWeight: "800", color: C.text, marginTop: 8 }}>{inr(item.price_paise)}</Text>
                    {item.prep_minutes != null ? (
                      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>~{item.prep_minutes} min prep</Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: "center", gap: 8 }}>
                    <Image source={{ uri: dishPhoto(item.name, item.image_url) }} style={{ width: 88, height: 88, borderRadius: 14 }} resizeMode="cover" />
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Pressable onPress={() => void toggleFavItem(item)} hitSlop={8} accessibilityLabel={favItemIds.has(String(item.id)) ? "Remove dish from favourites" : "Save dish to favourites"}>
                        <Heart size={18} color={favItemIds.has(String(item.id)) ? C.orange : C.textSecondary} fill={favItemIds.has(String(item.id)) ? C.orange : "transparent"} />
                      </Pressable>
                      <PrimaryButton
                        label={open ? "ADD" : "Closed"}
                        disabled={!open}
                        onPress={() => setCustomising(effectiveItem(item))}
                        style={{ paddingVertical: 6, paddingHorizontal: 16, borderRadius: 10 }}
                      />
                    </View>
                  </View>
                </View>
              </Pressable>
            ))
          )}

          {reviews.length > 0 ? (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Reviews</Text>
              {reviews.slice(0, 5).map((r) => (
                <View key={r.id} style={[styles.card, { marginTop: 10 }]}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>
                      {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}
                    </Text>
                    <Pressable onPress={() => reportReview(r.id)} hitSlop={8} disabled={reported.has(r.id)}>
                      <Text style={{ fontSize: 12, color: reported.has(r.id) ? C.success : C.textSecondary, fontWeight: "700" }}>
                        {reported.has(r.id) ? "Reported" : "Report"}
                      </Text>
                    </Pressable>
                  </View>
                  {r.comment ? (
                    <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>{r.comment}</Text>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}
          <View style={{ height: 90 }} />
        </View>
      </ScrollView>

      {cartCount > 0 && cartRestaurantId === String(restaurant.id) ? (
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
