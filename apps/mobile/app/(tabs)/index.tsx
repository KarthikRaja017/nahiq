import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ChevronDown, Clock, MapPin, Search, Star, Zap } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Offer } from "@nahiq/api-client";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { useLocation, DEFAULT_NEARBY_RADIUS_KM, NEARBY_RADII } from "../../src/store/location";
import { usePreferences } from "../../src/store/preferences";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView, SectionHeader } from "../../src/components/ui";
import { inr } from "../../src/lib/format";

const CUISINES = [
  { name: "South Indian", color: "#F59E0B" },
  { name: "North Indian", color: "#EF4444" },
  { name: "Chinese", color: "#DC2626" },
  { name: "Biryani", color: "#B45309" },
  { name: "Continental", color: "#7C3AED" },
  { name: "Fast Food", color: "#EA580C" },
  { name: "Desserts", color: "#DB2777" },
];

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const location = useAuth((s) => s.location);
  const user = useAuth((s) => s.user);
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);
  const recentlyViewed = usePreferences((s) => s.recentlyViewedIds);
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState<string | null>(null);
  // Phase 3 Break-Time Ordering: 15/30/45/60 min; null = no break filter.
  const [breakMinutes, setBreakMinutes] = useState<number | null>(null);
  const [fitsBreakOnly, setFitsBreakOnly] = useState(false);

  const geoCoords = useLocation((s) => s.coords);
  const geoLabel = useLocation((s) => s.label);
  const geoStatus = useLocation((s) => s.status);
  const geoHydrated = useLocation((s) => s.hydrated);
  const geoError = useLocation((s) => s.error);
  const requestCurrentLocation = useLocation((s) => s.requestCurrentLocation);
  const [radius, setRadius] = useState<number>(DEFAULT_NEARBY_RADIUS_KM);

  useEffect(() => {
    if (geoHydrated && geoCoords === null && geoStatus === "idle") {
      void requestCurrentLocation();
    }
  }, [geoHydrated, geoCoords, geoStatus, requestCurrentLocation]);

  const zonesQuery = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones(), staleTime: 60_000 });
  const zones = zonesQuery.data ?? [];

  const nearbyQuery = useQuery({
    queryKey: ["nearby", geoCoords?.latitude, geoCoords?.longitude, radius, zoneId, breakMinutes],
    queryFn: () =>
      api.nearbyRestaurants(geoCoords!.latitude, geoCoords!.longitude, radius, zoneId ?? undefined, breakMinutes ?? undefined),
    enabled: geoCoords !== null,
  });
  const nearby = useMemo(() => {
    const list = nearbyQuery.data?.restaurants ?? [];
    if (breakMinutes && fitsBreakOnly) return list.filter((r) => r.break_fit?.fits);
    return list;
  }, [nearbyQuery.data, breakMinutes, fitsBreakOnly]);
  // Phase 3 — personalised promotions from real order history.
  const personalisedQuery = useQuery({
    queryKey: ["recommendations", "personalised"],
    queryFn: () => api.personalisedRecommendations(),
    enabled: user !== null,
    staleTime: 60_000,
  });
  const personalised = personalisedQuery.data;
  // Phase 3 — selected zone detail: pickup points + operating rules.
  const zoneDetailQuery = useQuery({
    queryKey: ["zone", zoneId],
    queryFn: () => api.getZone(zoneId!),
    enabled: zoneId !== null,
    staleTime: 60_000,
  });
  const zoneDetail = zoneDetailQuery.data;

  const query = useQuery({
    queryKey: ["restaurants", location.city, cuisine, zoneId],
    queryFn: () =>
      api.listRestaurants({
        city: location.city,
        ...(cuisine ? { cuisine } : {}),
        ...(zoneId ? { zone_id: zoneId } : {}),
      }),
  });
  const restaurants = query.data ?? [];

  const bannersQuery = useQuery({
    queryKey: ["banners"],
    queryFn: () => api.listBanners(),
    staleTime: 60_000,
  });
  const banners = (bannersQuery.data ?? []).filter((b) => b.url);

  // Restaurants that currently have an active offer (coupon).
  const offersQuery = useQuery({
    queryKey: ["coupons", "active"],
    queryFn: () => api.listCoupons().catch(() => []),
    staleTime: 60_000,
  });

  // Live offers (restaurant + NahiQ platform offers) for the first few
  // open restaurants — feeds the Home promos strip.
  const openRestaurants = useMemo(() => restaurants.filter((r) => r.is_open && r.accepts_orders), [restaurants]);
  const promoOffersQuery = useQuery({
    queryKey: ["offers", "home", openRestaurants.slice(0, 6).map((r) => r.id).join(",")],
    queryFn: async () => {
      const lists = await Promise.all(
        openRestaurants.slice(0, 6).map((r) => api.activeOffers(String(r.id)).catch(() => [] as Offer[])),
      );
      return lists.flat();
    },
    enabled: openRestaurants.length > 0,
    staleTime: 60_000,
  });
  const promoOffers = promoOffersQuery.data ?? [];
  const offerRestaurantIds = useMemo(
    () =>
      new Set([
        ...(offersQuery.data ?? []).filter((c) => c.is_active && c.restaurant_id).map((c) => String(c.restaurant_id)),
        ...promoOffers.filter((o) => o.restaurant_id).map((o) => String(o.restaurant_id)),
      ]),
    [offersQuery.data, promoOffers],
  );

  // Popular dishes: best-sellers from the nearest restaurants' menus.
  const dishesQuery = useQuery({
    queryKey: ["popular-dishes", nearby.slice(0, 3).map((r) => r.id).join(",")],
    queryFn: async () => {
      const menus = await Promise.all(
        nearby.slice(0, 3).map((r) => api.getRestaurantMenu(String(r.id)).catch(() => null)),
      );
      const dishes: { id: string; name: string; price_paise: number; image_url?: string | null; restaurantId: string; restaurantName: string; is_veg: boolean }[] = [];
      menus.forEach((m, i) => {
        if (!m) return;
        const all = [...(m.categories ?? []).flatMap((c) => c.items), ...(m.uncategorised ?? [])];
        for (const item of all.filter((x) => x.is_available).slice(0, 2)) {
          dishes.push({
            id: String(item.id), name: item.name, price_paise: item.price_paise,
            image_url: item.image_url, restaurantId: String(nearby[i].id),
            restaurantName: nearby[i].name, is_veg: item.is_veg,
          });
        }
      });
      return dishes.slice(0, 6);
    },
    enabled: nearby.length > 0,
    staleTime: 60_000,
  });
  const dishes = dishesQuery.data ?? [];

  const quickPickup = useMemo(
    () => openRestaurants.filter((r) => (r.avg_pickup_minutes ?? 99) <= 30).slice(0, 5),
    [openRestaurants],
  );
  const popular = useMemo(
    () => [...openRestaurants].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 5),
    [openRestaurants],
  );
  const sponsored = useMemo(() => restaurants.filter((r) => r.sponsored), [restaurants]);
  const withOffers = useMemo(
    () => restaurants.filter((r) => offerRestaurantIds.has(String(r.id))),
    [restaurants, offerRestaurantIds],
  );
  const recentlyViewedRestaurants = useMemo(
    () =>
      recentlyViewed
        .map((id) => restaurants.find((r) => String(r.id) === String(id)))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [restaurants, recentlyViewed],
  );
  const favouriteRestaurants = useMemo(
    () => restaurants.filter((r) => favourites.includes(String(r.id))),
    [restaurants, favourites],
  );

  const selectedZone = zones.find((z) => z.id === zoneId);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#FFFFFF" }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
    >
      {/* Zone / location header */}
      <View style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: Math.max(insets.top, 16) + 8, paddingBottom: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 118, height: 38 }} resizeMode="contain" />
          <Pressable
            onPress={() => router.push("/(auth)/location")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              backgroundColor: C.lavender,
              borderWidth: 1,
              borderColor: C.border,
              borderRadius: 9999,
              paddingHorizontal: 12,
              paddingVertical: 7,
              maxWidth: 185,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <MapPin size={14} color={C.orange} />
            <Text style={{ color: C.primaryPurple, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>
              {selectedZone?.name ?? geoLabel ?? location.area ?? location.city}
            </Text>
            <ChevronDown size={14} color={C.primaryPurple} />
          </Pressable>
        </View>
        {zones.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
            <Chip label="All areas" selected={zoneId === null} onPress={() => setZoneId(null)} />
            {zones.map((z) => (
              <Chip key={z.id} label={z.name} selected={zoneId === z.id} onPress={() => setZoneId(zoneId === z.id ? null : z.id)} />
            ))}
          </ScrollView>
        ) : null}
        {/* Phase 3 — Break-Time Ordering: pick your break, see only what fits. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, flexWrap: "wrap" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>My break:</Text>
          {[15, 30, 45, 60].map((m) => (
            <Chip key={m} label={`${m} min`} selected={breakMinutes === m} onPress={() => { setBreakMinutes(breakMinutes === m ? null : m); setFitsBreakOnly(false); }} />
          ))}
          {breakMinutes ? (
            <Chip label="Fits my break only" selected={fitsBreakOnly} onPress={() => setFitsBreakOnly(!fitsBreakOnly)} />
          ) : null}
        </View>
        {breakMinutes && nearbyQuery.data ? (
          <Text style={{ fontSize: 12, color: C.textSecondary, paddingTop: 6 }}>
            {nearby.filter((r) => r.break_fit?.fits).length} of {nearbyQuery.data.restaurants.length} nearby restaurants fit your {breakMinutes}-min break.
          </Text>
        ) : null}
        {selectedZone && zoneDetail ? (
          <View style={{ backgroundColor: C.lavender, borderRadius: 14, padding: 12, marginTop: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: C.primaryPurple }}>{selectedZone.name}</Text>
            {(() => {
              const rules = zoneDetail.operating_rules as Record<string, unknown> | undefined;
              const points = Array.isArray(zoneDetail.pickup_points) ? (zoneDetail.pickup_points as { name: string; instructions?: string | null }[]) : [];
              return (
                <>
                  {rules?.hours ? <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>Hours: {String(rules.hours)}</Text> : null}
                  {points.length > 0 ? (
                    <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>
                      Pickup points: {points.map((p) => p.name).join(" · ")}
                    </Text>
                  ) : null}
                  {points.map((p) => p.instructions ? (
                    <Text key={p.name} style={{ fontSize: 12, color: C.textSecondary }}>{p.name}: {p.instructions}</Text>
                  ) : null)}
                </>
              );
            })()}
          </View>
        ) : null}
      </View>

      {/* Greeting hero + search */}
      <View
        style={{
          marginHorizontal: 16,
          borderRadius: 24,
          backgroundColor: C.primaryPurple,
          padding: 18,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            right: -28,
            top: -28,
            width: 120,
            height: 120,
            borderRadius: 60,
            backgroundColor: C.royalPurple,
            opacity: 0.55,
          }}
        />
        <View
          style={{
            alignSelf: "flex-start",
            backgroundColor: "rgba(255, 106, 0, 0.18)",
            borderRadius: 9999,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: "#FFB380", fontSize: 11, fontWeight: "700", letterSpacing: 0.6 }}>
            SKIP THE QUEUE
          </Text>
        </View>
        <Text style={{ color: "#FFFFFF", fontSize: 23, fontWeight: "800", marginTop: 10 }}>
          {user?.full_name ? `Hey ${user.full_name.split(" ")[0]}, we've got you!` : "Order ahead & go."}
        </Text>
        <Text style={{ color: "#E9DFFF", fontSize: 13.5, marginTop: 4 }}>
          Discover authentic flavours in your city — fresh pickup, ready when you arrive.
        </Text>
        <Pressable
          onPress={() => router.push("/(tabs)/search")}
          style={({ pressed }) => ({
            backgroundColor: "#FFFFFF",
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            marginTop: 16,
            opacity: pressed ? 0.92 : 1,
          })}
        >
          <Search size={18} color={C.primaryPurple} />
          <Text style={{ color: C.textSecondary, fontSize: 14, fontWeight: "500" }}>
            Search restaurants or dishes…
          </Text>
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 18 }}>
        {/* Category circles */}
        <SectionHeader title="What's on your mind?" />
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CUISINES}
          keyExtractor={(c) => c.name}
          contentContainerStyle={{ paddingVertical: 12, gap: 14 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: "/(tabs)/explore", params: { cuisine: item.name } })}
              style={{ alignItems: "center", width: 72 }}
            >
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  backgroundColor: `${item.color}1F`,
                  borderWidth: 1,
                  borderColor: `${item.color}55`,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 22, fontWeight: "800", color: item.color }}>{item.name.slice(0, 1)}</Text>
              </View>
              <Text style={{ fontSize: 12, fontWeight: "600", color: C.text, marginTop: 6, textAlign: "center" }} numberOfLines={2}>
                {item.name}
              </Text>
            </Pressable>
          )}
        />

        {/* Promo banner carousel (platform-managed; hidden when empty) */}
        {banners.length > 0 ? (
          <View style={{ marginTop: 6, marginBottom: 18 }}>
            <SectionHeader title="Offers for you" />
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {banners.map((b) => (
                <Image
                  key={b.id}
                  source={{ uri: b.url! }}
                  style={{ width: 300, height: 140, borderRadius: 16 }}
                  resizeMode="cover"
                  accessibilityLabel={b.alt_text ?? "Promotion"}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Live offers from restaurants + NahiQ platform offers */}
        {promoOffers.length > 0 ? (
          <View style={{ marginBottom: 18 }}>
            <SectionHeader title="Live offers" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {promoOffers.slice(0, 8).map((o) => {
                const restaurant = restaurants.find((r) => String(r.id) === String(o.restaurant_id));
                const deal =
                  o.discount_type === "percent"
                    ? `${o.discount_value}% off`
                    : o.discount_type === "fixed"
                      ? `${inr(o.discount_value)} off`
                      : o.discount_type === "bogo"
                        ? `Buy ${o.buy_quantity ?? 1} get ${o.free_quantity ?? 1} free`
                        : "Free item";
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => o.restaurant_id && router.push(`/restaurant/${o.restaurant_id}`)}
                    style={{ width: 220, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, backgroundColor: "#FFF7ED" }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "800", color: C.orange }}>
                      {o.funding_source === "nahiq_funded" ? "NAHIQ PROMOTION" : "OFFER"}
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: C.text, marginTop: 4 }}>{deal}</Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: C.text, marginTop: 2 }} numberOfLines={1}>{o.name}</Text>
                    <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }} numberOfLines={1}>
                      {restaurant?.name ?? "All restaurants"}{o.min_order_paise ? ` · min ${inr(o.min_order_paise)}` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Phase 3 — personalised promotions, computed from your real order history. */}
        {personalised && personalised.offers.length > 0 ? (
          <View style={{ marginBottom: 18 }}>
            <SectionHeader title={personalised.headline} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {personalised.offers.slice(0, 8).map((o) => {
                const deal = o.discount_type === "percent" ? `${o.discount_value}% off` : o.discount_type === "fixed" ? `${inr(o.discount_value)} off` : o.discount_type === "bogo" ? `Buy ${o.buy_quantity ?? 1} get ${o.free_quantity ?? 1} free` : "Free item";
                return (
                  <Pressable key={o.id} onPress={() => o.restaurant_id && router.push(`/restaurant/${o.restaurant_id}`)}
                    style={{ width: 220, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, backgroundColor: "#F5F0FF" }}>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: C.primaryPurple }}>{o.reason}</Text>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: C.text, marginTop: 4 }}>{deal}</Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: C.text, marginTop: 2 }} numberOfLines={1}>{o.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Near you */}
        <View style={{ marginBottom: 12 }}>
          <SectionHeader
            title={geoCoords ? `Near you — within ${radius} km` : "Near you"}
            actionLabel="Map"
            onAction={() => router.push("/(tabs)/map")}
          />
        </View>
        {geoCoords ? (
          <>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              {NEARBY_RADII.map((r) => (
                <Chip key={r} label={`${r} km`} selected={radius === r} onPress={() => setRadius(r)} />
              ))}
              <Text style={{ alignSelf: "center", fontSize: 12, color: C.textSecondary }}>
                from {geoLabel ?? "your location"}
              </Text>
            </View>
            {nearbyQuery.isPending ? (
              <LoadingView />
            ) : nearbyQuery.isError ? (
              <ErrorView message={errorMessage(nearbyQuery.error)} onRetry={() => void nearbyQuery.refetch()} />
            ) : nearby.length === 0 ? (
              <Text style={{ fontSize: 13, color: C.textSecondary, marginBottom: 8 }}>
                No restaurants within {radius} km yet — try a wider radius.
              </Text>
            ) : (
              nearby.slice(0, 5).map((r) => (
                <RestaurantCard key={r.id} restaurant={r} distanceKm={r.distance_km} etaMinutes={r.eta_minutes}
                  breakFitLabel={breakMinutes && r.break_fit ? (r.break_fit.fits ? r.break_fit.fit_label : undefined) : undefined} />
              ))
            )}
          </>
        ) : (
          <Pressable
            onPress={() => void requestCurrentLocation()}
            style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 14, marginBottom: 8 }}
          >
            <Text style={{ fontWeight: "700", color: C.primaryPurple }}>
              {geoStatus === "locating" ? "Getting your phone location…" : "Share your location to see restaurants near you"}
            </Text>
            <Text style={{ fontSize: 12, color: geoError ? C.danger : C.textSecondary, marginTop: 2 }}>
              {geoError ?? "Tap here to use GPS, or pick your area from the location screen. Distances and travel times appear on each card."}
            </Text>
          </Pressable>
        )}

        {query.isPending ? (
          <LoadingView />
        ) : query.isError ? (
          <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : restaurants.length === 0 ? (
          <EmptyState
            title="No restaurants found"
            body={`We couldn't find restaurants in ${location.city} yet. Try another city or check back soon.`}
            actionLabel="Change location"
            onAction={() => router.push("/(auth)/location")}
          />
        ) : (
          <>
            {quickPickup.length > 0 ? (
              <>
                <View style={{ marginTop: 22, marginBottom: 12 }}>
                  <SectionHeader title="Quick pickup" actionLabel="See all" onAction={() => router.push("/(tabs)/explore")} />
                </View>
                {quickPickup.map((r) => (
                  <View key={r.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: -6, zIndex: 1, paddingLeft: 4 }}>
                      <Zap size={13} color={C.orange} fill={C.orange} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: C.orange }}>
                        Ready in ~{r.avg_pickup_minutes} min
                      </Text>
                    </View>
                    <RestaurantCard restaurant={r} />
                  </View>
                ))}
              </>
            ) : null}

            {withOffers.length > 0 ? (
              <>
                <View style={{ marginTop: 10, marginBottom: 12 }}>
                  <SectionHeader title="Restaurants with offers" />
                </View>
                {withOffers.slice(0, 3).map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} />
                ))}
              </>
            ) : null}

            <View style={{ marginTop: 22, marginBottom: 12 }}>
              <SectionHeader title="Popular near you" actionLabel="See all" onAction={() => router.push("/(tabs)/explore")} />
            </View>
            {popular.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}

            {dishes.length > 0 ? (
              <>
                <View style={{ marginTop: 10, marginBottom: 12 }}>
                  <SectionHeader title="Popular dishes" />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {dishes.map((d) => (
                    <Pressable
                      key={d.id}
                      onPress={() => router.push(`/restaurant/${d.restaurantId}`)}
                      style={{ width: 160, borderWidth: 1, borderColor: C.border, borderRadius: 16, overflow: "hidden", backgroundColor: "#FFFFFF" }}
                    >
                      {d.image_url ? (
                        <Image source={{ uri: d.image_url }} style={{ width: "100%", height: 100 }} resizeMode="cover" />
                      ) : (
                        <View style={{ width: "100%", height: 100, backgroundColor: C.lavender, alignItems: "center", justifyContent: "center" }}>
                          <Text style={{ fontSize: 28, fontWeight: "800", color: C.royalPurple }}>{d.name.slice(0, 1)}</Text>
                        </View>
                      )}
                      <View style={{ padding: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }} numberOfLines={2}>{d.name}</Text>
                        <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }} numberOfLines={1}>{d.restaurantName}</Text>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: C.text, marginTop: 4 }}>{inr(d.price_paise)}</Text>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}

            {sponsored.length > 0 ? (
              <>
                <View style={{ marginTop: 22, marginBottom: 12 }}>
                  <SectionHeader title="Featured" />
                </View>
                {sponsored.map((r) => (
                  <View key={r.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: -6, zIndex: 1, paddingLeft: 4 }}>
                      <Star size={12} color={C.orange} fill={C.orange} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: C.orange }}>Sponsored</Text>
                    </View>
                    <RestaurantCard restaurant={r} />
                  </View>
                ))}
              </>
            ) : null}

            {favouriteRestaurants.length > 0 ? (
              <>
                <View style={{ marginTop: 10, marginBottom: 12 }}>
                  <SectionHeader title="Favourites" actionLabel="See all" onAction={() => router.push("/favourites")} />
                </View>
                {favouriteRestaurants.map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} />
                ))}
              </>
            ) : null}
            {recentlyViewedRestaurants.length > 0 ? (
              <>
                <View style={{ marginTop: 10, marginBottom: 12 }}>
                  <SectionHeader title="Recently viewed" />
                </View>
                {recentlyViewedRestaurants.map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} />
                ))}
              </>
            ) : null}
            <View style={{ height: 24 }} />
          </>
        )}
      </View>
    </ScrollView>
  );
}
