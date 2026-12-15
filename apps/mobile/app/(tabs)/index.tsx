import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ChevronDown, MapPin, Search, Star, Tag, Zap } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Offer } from "@nahiq/api-client";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { useLocation, DEFAULT_NEARBY_RADIUS_KM, NEARBY_RADII } from "../../src/store/location";
import { usePreferences } from "../../src/store/preferences";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView, SectionHeader, VegMark, cardShadow } from "../../src/components/ui";
import { inr } from "../../src/lib/format";
import { cuisinePhoto, dishPhoto } from "../../src/lib/foodImages";

const CUISINES = [
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Continental",
  "Fast Food",
  "Desserts",
];

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const location = useAuth((s) => s.location);
  const user = useAuth((s) => s.user);
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);
  const recentlyViewed = usePreferences((s) => s.recentlyViewedIds);
  const [cuisine] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState<string | null>(null);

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
    queryKey: ["nearby", geoCoords?.latitude, geoCoords?.longitude, radius, zoneId],
    queryFn: () =>
      api.nearbyRestaurants(geoCoords!.latitude, geoCoords!.longitude, radius, zoneId ?? undefined),
    enabled: geoCoords !== null,
  });
  const nearby = useMemo(() => nearbyQuery.data?.restaurants ?? [], [nearbyQuery.data]);

  const personalisedQuery = useQuery({
    queryKey: ["recommendations", "personalised"],
    queryFn: () => api.personalisedRecommendations(),
    enabled: user !== null,
    staleTime: 60_000,
  });
  const personalised = personalisedQuery.data;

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
  const allPlatformImages = useMemo(() => bannersQuery.data ?? [], [bannersQuery.data]);
  const banners = allPlatformImages.filter((b) => b.kind === "banner" && b.url);
  const uploadedCuisinePhotos = useMemo(() => {
    const map = new Map<string, string>();
    for (const img of allPlatformImages) {
      if (img.kind === "cuisine" && img.url) {
        map.set(img.owner_id.toLowerCase(), img.url);
      }
    }
    return map;
  }, [allPlatformImages]);

  const offersQuery = useQuery({
    queryKey: ["coupons", "active"],
    queryFn: () => api.listCoupons().catch(() => []),
    staleTime: 60_000,
  });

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
            id: String(item.id),
            name: item.name,
            price_paise: item.price_paise,
            image_url: item.image_url,
            restaurantId: String(nearby[i].id),
            restaurantName: nearby[i].name,
            is_veg: item.is_veg,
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
      style={{ flex: 1, backgroundColor: "#FAF8FF" }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
    >
      {/* Swiggy/Zomato-style location + search header */}
      <View
        style={{
          backgroundColor: "#FFFFFF",
          paddingHorizontal: 16,
          paddingTop: Math.max(insets.top, 14) + 8,
          paddingBottom: 14,
          borderBottomWidth: 1,
          borderBottomColor: C.border,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <Pressable
            onPress={() => router.push("/(auth)/location")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              flex: 1,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                backgroundColor: "#FFF2E8",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <MapPin size={18} color={C.orange} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text style={{ color: C.text, fontWeight: "800", fontSize: 16 }} numberOfLines={1}>
                  {selectedZone?.name ?? geoLabel ?? location.area ?? location.city}
                </Text>
                <ChevronDown size={15} color={C.text} />
              </View>
              <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "500" }} numberOfLines={1}>
                {location.city} · Fresh pickup nearby
              </Text>
            </View>
          </Pressable>
          <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 92, height: 30 }} resizeMode="contain" />
        </View>

        {/* Search bar right inside the sticky-feel header */}
        <Pressable
          onPress={() => router.push("/(tabs)/search")}
          style={({ pressed }) => ({
            backgroundColor: "#FAF8FF",
            borderWidth: 1,
            borderColor: C.border,
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            marginTop: 14,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Search size={18} color={C.orange} />
          <Text style={{ color: C.textSecondary, fontSize: 14, fontWeight: "500", flex: 1 }}>
            Search for biryani, dosa, or restaurants…
          </Text>
        </Pressable>

        {zones.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
            <Chip label="All areas" selected={zoneId === null} onPress={() => setZoneId(null)} />
            {zones.map((z) => (
              <Chip key={z.id} label={z.name} selected={zoneId === z.id} onPress={() => setZoneId(zoneId === z.id ? null : z.id)} />
            ))}
          </ScrollView>
        ) : null}

        {selectedZone && zoneDetail ? (
          <View style={{ backgroundColor: C.lavender, borderRadius: 14, padding: 12, marginTop: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: C.primaryPurple }}>{selectedZone.name}</Text>
            {(() => {
              const rules = zoneDetail.operating_rules as Record<string, unknown> | undefined;
              const points = Array.isArray(zoneDetail.pickup_points)
                ? (zoneDetail.pickup_points as { name: string; instructions?: string | null }[])
                : [];
              return (
                <>
                  {rules?.hours ? <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>Hours: {String(rules.hours)}</Text> : null}
                  {points.length > 0 ? (
                    <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>
                      Pickup points: {points.map((p) => p.name).join(" · ")}
                    </Text>
                  ) : null}
                  {points.map((p) =>
                    p.instructions ? (
                      <Text key={p.name} style={{ fontSize: 12, color: C.textSecondary }}>
                        {p.name}: {p.instructions}
                      </Text>
                    ) : null,
                  )}
                </>
              );
            })()}
          </View>
        ) : null}
      </View>

      {/* Hero banner */}
      <View
        style={{
          marginHorizontal: 16,
          marginTop: 16,
          borderRadius: 22,
          backgroundColor: C.primaryPurple,
          padding: 18,
          overflow: "hidden",
          ...cardShadow,
        }}
      >
        <View
          style={{
            position: "absolute",
            right: -30,
            top: -30,
            width: 130,
            height: 130,
            borderRadius: 65,
            backgroundColor: C.royalPurple,
            opacity: 0.65,
          }}
        />
        <View
          style={{
            alignSelf: "flex-start",
            backgroundColor: "rgba(255, 106, 0, 0.22)",
            borderRadius: 9999,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: "#FFB380", fontSize: 10.5, fontWeight: "800", letterSpacing: 0.6 }}>
            ZERO WAITING · SKIP THE QUEUE
          </Text>
        </View>
        <Text style={{ color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginTop: 10 }}>
          {user?.full_name ? `Hungry, ${user.full_name.split(" ")[0]}? Order ahead.` : "Order ahead & pick up hot."}
        </Text>
        <Text style={{ color: "#E9DFFF", fontSize: 13, marginTop: 4, lineHeight: 18 }}>
          Fresh food from local kitchens — ready at the counter the moment you arrive.
        </Text>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 20 }}>
        {/* Swiggy-style circular real food photo categories */}
        <SectionHeader
          title="What's on your mind?"
          actionLabel="Explore"
          onAction={() => router.push("/(tabs)/explore")}
        />
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CUISINES}
          keyExtractor={(c) => c}
          contentContainerStyle={{ paddingVertical: 14, gap: 14 }}
          renderItem={({ item }) => {
            const photoUrl = cuisinePhoto(item, uploadedCuisinePhotos.get(item.toLowerCase()));
            return (
              <Pressable
                onPress={() => router.push({ pathname: "/(tabs)/explore", params: { cuisine: item } })}
                style={({ pressed }) => ({
                  alignItems: "center",
                  width: 78,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                })}
              >
                <View
                  style={{
                    width: 70,
                    height: 70,
                    borderRadius: 35,
                    borderWidth: 2,
                    borderColor: "#FFFFFF",
                    overflow: "hidden",
                    backgroundColor: C.lavender,
                    ...cardShadow,
                  }}
                >
                  <Image source={{ uri: photoUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                </View>
                <Text
                  style={{ fontSize: 12, fontWeight: "700", color: C.text, marginTop: 7, textAlign: "center" }}
                  numberOfLines={2}
                >
                  {item}
                </Text>
              </Pressable>
            );
          }}
        />

        {/* Promo banner carousel (uploaded from Admin/Supabase) */}
        {banners.length > 0 ? (
          <View style={{ marginTop: 6, marginBottom: 20 }}>
            <SectionHeader title="Spotlight offers" />
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {banners.map((b) => (
                <Image
                  key={b.id}
                  source={{ uri: b.url! }}
                  style={{ width: 312, height: 150, borderRadius: 18 }}
                  resizeMode="cover"
                  accessibilityLabel={b.alt_text ?? "Promotion"}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Live offers */}
        {promoOffers.length > 0 ? (
          <View style={{ marginBottom: 22 }}>
            <SectionHeader title="Deals & offers" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {promoOffers.slice(0, 8).map((o) => {
                const restaurant = restaurants.find((r) => String(r.id) === String(o.restaurant_id));
                const deal =
                  o.discount_type === "percent"
                    ? `${o.discount_value}% OFF`
                    : o.discount_type === "fixed"
                      ? `${inr(o.discount_value)} OFF`
                      : o.discount_type === "bogo"
                        ? `BUY ${o.buy_quantity ?? 1} GET ${o.free_quantity ?? 1}`
                        : "FREE ITEM";
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => o.restaurant_id && router.push(`/restaurant/${o.restaurant_id}`)}
                    style={({ pressed }) => ({
                      width: 230,
                      borderWidth: 1,
                      borderColor: "#FED7AA",
                      borderRadius: 18,
                      padding: 14,
                      backgroundColor: "#FFF7ED",
                      transform: [{ scale: pressed ? 0.97 : 1 }],
                      ...cardShadow,
                    })}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Tag size={13} color={C.orange} />
                      <Text style={{ fontSize: 10.5, fontWeight: "800", color: C.orange, letterSpacing: 0.4 }}>
                        {o.funding_source === "nahiq_funded" ? "NAHIQ DEAL" : "RESTAURANT OFFER"}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 18, fontWeight: "800", color: C.text, marginTop: 6 }}>{deal}</Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: C.text, marginTop: 2 }} numberOfLines={1}>
                      {o.name}
                    </Text>
                    <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 3 }} numberOfLines={1}>
                      {restaurant?.name ?? "All restaurants"}
                      {o.min_order_paise ? ` · min ${inr(o.min_order_paise)}` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Personalised promotions */}
        {personalised && personalised.offers.length > 0 ? (
          <View style={{ marginBottom: 22 }}>
            <SectionHeader title={personalised.headline} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {personalised.offers.slice(0, 8).map((o) => {
                const deal =
                  o.discount_type === "percent"
                    ? `${o.discount_value}% OFF`
                    : o.discount_type === "fixed"
                      ? `${inr(o.discount_value)} OFF`
                      : o.discount_type === "bogo"
                        ? `BUY ${o.buy_quantity ?? 1} GET ${o.free_quantity ?? 1}`
                        : "FREE ITEM";
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => o.restaurant_id && router.push(`/restaurant/${o.restaurant_id}`)}
                    style={{
                      width: 225,
                      borderWidth: 1,
                      borderColor: C.border,
                      borderRadius: 18,
                      padding: 14,
                      backgroundColor: "#F5F0FF",
                      ...cardShadow,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "800", color: C.primaryPurple }}>{o.reason}</Text>
                    <Text style={{ fontSize: 18, fontWeight: "800", color: C.text, marginTop: 6 }}>{deal}</Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: C.text, marginTop: 2 }} numberOfLines={1}>
                      {o.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Near you */}
        <View style={{ marginBottom: 12 }}>
          <SectionHeader
            title={geoCoords ? `Near you · within ${radius} km` : "Near you"}
            actionLabel="Map"
            onAction={() => router.push("/(tabs)/map")}
          />
        </View>
        {geoCoords ? (
          <>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
              {NEARBY_RADII.map((r) => (
                <Chip key={r} label={`${r} km`} selected={radius === r} onPress={() => setRadius(r)} />
              ))}
              <Text style={{ fontSize: 12, color: C.textSecondary, fontWeight: "600" }}>
                around {geoLabel ?? "you"}
              </Text>
            </View>
            {nearbyQuery.isPending ? (
              <LoadingView />
            ) : nearbyQuery.isError ? (
              <ErrorView message={errorMessage(nearbyQuery.error)} onRetry={() => void nearbyQuery.refetch()} />
            ) : nearby.length === 0 ? (
              <Text style={{ fontSize: 13, color: C.textSecondary, marginBottom: 12 }}>
                No restaurants within {radius} km yet — try a wider radius.
              </Text>
            ) : (
              nearby.slice(0, 5).map((r) => (
                <RestaurantCard
                  key={r.id}
                  restaurant={r}
                  distanceKm={r.distance_km}
                  etaMinutes={r.eta_minutes}
                />
              ))
            )}
          </>
        ) : (
          <Pressable
            onPress={() => void requestCurrentLocation()}
            style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 14, marginBottom: 12 }}
          >
            <Text style={{ fontWeight: "800", color: C.primaryPurple }}>
              {geoStatus === "locating" ? "Getting your location…" : "Enable location for nearby pickup times"}
            </Text>
            <Text style={{ fontSize: 12, color: geoError ? C.danger : C.textSecondary, marginTop: 3 }}>
              {geoError ?? "Tap to detect GPS, or choose your area from the location picker."}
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
            {dishes.length > 0 ? (
              <>
                <View style={{ marginTop: 14, marginBottom: 12 }}>
                  <SectionHeader title="Popular dishes nearby" />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 6 }}>
                  {dishes.map((d) => (
                    <Pressable
                      key={d.id}
                      onPress={() => router.push(`/restaurant/${d.restaurantId}`)}
                      style={({ pressed }) => ({
                        width: 172,
                        borderWidth: 1,
                        borderColor: C.border,
                        borderRadius: 18,
                        overflow: "hidden",
                        backgroundColor: "#FFFFFF",
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                        ...cardShadow,
                      })}
                    >
                      <Image
                        source={{ uri: dishPhoto(d.name, d.image_url) }}
                        style={{ width: "100%", height: 112 }}
                        resizeMode="cover"
                      />
                      <View style={{ padding: 11 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <VegMark veg={d.is_veg} size={13} />
                          <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "800", color: C.text }} numberOfLines={1}>
                            {d.name}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 3 }} numberOfLines={1}>
                          {d.restaurantName}
                        </Text>
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                          <Text style={{ fontSize: 14, fontWeight: "800", color: C.text }}>{inr(d.price_paise)}</Text>
                          <View style={{ backgroundColor: C.lavender, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                            <Text style={{ fontSize: 11.5, fontWeight: "800", color: C.primaryPurple }}>ADD</Text>
                          </View>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}

            {quickPickup.length > 0 ? (
              <>
                <View style={{ marginTop: 22, marginBottom: 12 }}>
                  <SectionHeader title="Quick pickup" actionLabel="See all" onAction={() => router.push("/(tabs)/explore")} />
                </View>
                {quickPickup.map((r) => (
                  <View key={r.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6, paddingLeft: 4 }}>
                      <Zap size={13} color={C.orange} fill={C.orange} />
                      <Text style={{ fontSize: 12, fontWeight: "800", color: C.orange }}>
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

            <View style={{ marginTop: 14, marginBottom: 12 }}>
              <SectionHeader title="Popular restaurants" actionLabel="See all" onAction={() => router.push("/(tabs)/explore")} />
            </View>
            {popular.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}

            {sponsored.length > 0 ? (
              <>
                <View style={{ marginTop: 14, marginBottom: 12 }}>
                  <SectionHeader title="Featured" />
                </View>
                {sponsored.map((r) => (
                  <View key={r.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6, paddingLeft: 4 }}>
                      <Star size={12} color={C.orange} fill={C.orange} />
                      <Text style={{ fontSize: 12, fontWeight: "800", color: C.orange }}>Sponsored</Text>
                    </View>
                    <RestaurantCard restaurant={r} />
                  </View>
                ))}
              </>
            ) : null}

            {favouriteRestaurants.length > 0 ? (
              <>
                <View style={{ marginTop: 10, marginBottom: 12 }}>
                  <SectionHeader title="Your favourites" actionLabel="See all" onAction={() => router.push("/favourites")} />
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
