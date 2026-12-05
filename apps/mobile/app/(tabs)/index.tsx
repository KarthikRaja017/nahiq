import React, { useMemo, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ChevronRight, Clock, MapPin, Search } from "lucide-react-native";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { useLocation, DEFAULT_NEARBY_RADIUS_KM, NEARBY_RADII } from "../../src/store/location";
import { usePreferences } from "../../src/store/preferences";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView, SectionHeader } from "../../src/components/ui";

const CUISINES = ["South Indian", "North Indian", "Chinese", "Biryani", "Continental", "Fast Food", "Desserts"];

export default function Home() {
  const router = useRouter();
  const location = useAuth((s) => s.location);
  const user = useAuth((s) => s.user);
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);
  const recentlyViewed = usePreferences((s) => s.recentlyViewedIds);
  const [cuisine, setCuisine] = useState<string | null>(null);

  // Location-based discovery (Milestone 4): restaurants near the customer,
  // with server-computed distance (km) and travel time (ETA minutes).
  const geoCoords = useLocation((s) => s.coords);
  const geoLabel = useLocation((s) => s.label);
  const requestCurrentLocation = useLocation((s) => s.requestCurrentLocation);
  const [radius, setRadius] = useState<number>(DEFAULT_NEARBY_RADIUS_KM);
  const nearbyQuery = useQuery({
    queryKey: ["nearby", geoCoords?.latitude, geoCoords?.longitude, radius],
    queryFn: () =>
      api.nearbyRestaurants(geoCoords!.latitude, geoCoords!.longitude, radius),
    enabled: geoCoords !== null,
  });
  const nearby = nearbyQuery.data?.restaurants ?? [];

  const query = useQuery({
    queryKey: ["restaurants", location.city, cuisine],
    queryFn: () =>
      api.listRestaurants({
        city: location.city,
        ...(cuisine ? { cuisine } : {}),
      }),
  });

  const restaurants = query.data ?? [];
  const openRestaurants = useMemo(() => restaurants.filter((r) => r.is_open && r.accepts_orders), [restaurants]);
  const favouriteRestaurants = useMemo(
    () => restaurants.filter((r) => favourites.includes(r.id)),
    [restaurants, favourites],
  );
  const recentlyViewedRestaurants = useMemo(
    () =>
      recentlyViewed
        .map((id) => restaurants.find((r) => r.id === id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [restaurants, recentlyViewed],
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#FFFFFF" }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
    >
      <View style={{ backgroundColor: C.primaryPurple, paddingHorizontal: 16, paddingTop: 56, paddingBottom: 20 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 110, height: 37 }} resizeMode="contain" />
          <Pressable onPress={() => router.push("/(auth)/location")}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <MapPin size={15} color="#FFFFFF" />
              <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                {location.area ?? location.city}
              </Text>
            </View>
          </Pressable>
        </View>
        <Text style={{ color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginTop: 18 }}>
          {user?.full_name ? `Hi, ${user.full_name.split(" ")[0]}` : "Skip the Queue."}
        </Text>
        <Text style={{ color: "#E9DFFF", fontSize: 14, marginTop: 4 }}>
          Order ahead and pick up without waiting.
        </Text>
        <Pressable
          onPress={() => router.push("/(tabs)/search")}
          style={{ backgroundColor: "#FFFFFF", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 }}
        >
          <Search size={18} color={C.textSecondary} />
          <Text style={{ color: C.textSecondary, fontSize: 14 }}>Search restaurants or dishes…</Text>
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 18 }}>
        <SectionHeader title="Cuisines" />
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CUISINES}
          keyExtractor={(c) => c}
          contentContainerStyle={{ paddingVertical: 12, gap: 8 }}
          renderItem={({ item }) => (
            <Chip
              label={item}
              selected={cuisine === item}
              onPress={() => {
                setCuisine(cuisine === item ? null : item);
                router.push({ pathname: "/(tabs)/search", params: { cuisine: cuisine === item ? "" : item } });
              }}
            />
          )}
        />

        <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
          <Pressable
            onPress={() => router.push("/(tabs)/search")}
            style={{ flex: 1, backgroundColor: C.lavender, borderRadius: 16, padding: 14 }}
          >
            <Clock size={20} color={C.primaryPurple} />
            <Text style={{ fontWeight: "700", color: C.text, marginTop: 8 }}>Quick pickup</Text>
            <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>Ready in 15–30 min</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/favourites")}
            style={{ flex: 1, backgroundColor: "#FFF4E8", borderRadius: 16, padding: 14 }}
          >
            <ChevronRight size={20} color={C.orange} />
            <Text style={{ fontWeight: "700", color: C.text, marginTop: 8 }}>Your favourites</Text>
            <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
              {favourites.length === 0 ? "Tap the heart to save" : `${favourites.length} saved`}
            </Text>
          </Pressable>
        </View>

        {/* Near you — location-based discovery (Milestone 4) */}
        <View style={{ marginTop: 22, marginBottom: 12 }}>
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
              nearby.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} distanceKm={r.distance_km} etaMinutes={r.eta_minutes} />
              ))
            )}
          </>
        ) : (
          <Pressable
            onPress={() => void requestCurrentLocation()}
            style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 14, marginBottom: 8 }}
          >
            <Text style={{ fontWeight: "700", color: C.primaryPurple }}>
              Share your location to see restaurants near you
            </Text>
            <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
              Tap here to use GPS, or pick your area from the location screen. Distances and travel times appear on each card.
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
            <View style={{ marginTop: 22, marginBottom: 12 }}>
              <SectionHeader title="Popular near you" actionLabel="See all" onAction={() => router.push("/(tabs)/search")} />
            </View>
            {openRestaurants.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}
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
            {restaurants.some((r) => !r.is_open) ? (
              <Text style={{ fontSize: 12, color: C.textSecondary, marginBottom: 24 }}>
                Closed restaurants are shown as closed and cannot be ordered from.
              </Text>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}
