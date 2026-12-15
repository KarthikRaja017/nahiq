import React, { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Search as SearchIcon, X } from "lucide-react-native";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { useLocation } from "../../src/store/location";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView, SectionHeader } from "../../src/components/ui";

const CUISINES = ["South Indian", "North Indian", "Chinese", "Biryani", "Continental", "Fast Food", "Desserts"];

type SortKey = "popularity" | "rating" | "price" | "ready";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "popularity", label: "Popular" },
  { key: "rating", label: "Top rated" },
  { key: "price", label: "Price: low to high" },
  { key: "ready", label: "Fastest pickup" },
];

export default function ExploreScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; cuisine?: string }>();
  const location = useAuth((s) => s.location);
  const geoCoords = useLocation((s) => s.coords);
  const [q, setQ] = useState(typeof params.q === "string" ? params.q : "");
  const [cuisine, setCuisine] = useState<string | null>(typeof params.cuisine === "string" && params.cuisine ? params.cuisine : null);
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [offersOnly, setOffersOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("popularity");
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [breakMinutes, setBreakMinutes] = useState<number | null>(null);

  const zonesQuery = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones(), staleTime: 60_000 });
  const zones = zonesQuery.data ?? [];

  const query = useQuery({
    queryKey: ["restaurants", "explore", location.city, q, cuisine, zoneId],
    queryFn: () =>
      api.listRestaurants({
        city: location.city,
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(cuisine ? { cuisine } : {}),
        ...(zoneId ? { zone_id: zoneId } : {}),
      }),
  });

  // Nearby (for distance within the selected zone + offers filter data).
  const nearbyQuery = useQuery({
    queryKey: ["nearby", "explore", geoCoords?.latitude, geoCoords?.longitude, zoneId, breakMinutes],
    queryFn: () => api.nearbyRestaurants(geoCoords!.latitude, geoCoords!.longitude, 8, zoneId ?? undefined, breakMinutes ?? undefined),
    enabled: geoCoords !== null,
  });
  const distanceById = useMemo(
    () => new Map((nearbyQuery.data?.restaurants ?? []).map((r) => [String(r.id), r.distance_km])),
    [nearbyQuery.data],
  );
  const breakFitById = useMemo(
    () => new Map((nearbyQuery.data?.restaurants ?? []).map((r) => [String(r.id), r.break_fit ?? null])),
    [nearbyQuery.data],
  );

  const offersQuery = useQuery({
    queryKey: ["coupons", "active"],
    queryFn: () => api.listCoupons().catch(() => []),
    staleTime: 60_000,
  });
  const offerRestaurantIds = useMemo(
    () => new Set((offersQuery.data ?? []).filter((c) => c.is_active && c.restaurant_id).map((c) => String(c.restaurant_id))),
    [offersQuery.data],
  );

  const results = useMemo(() => {
    let list = query.data ?? [];
    if (openOnly) list = list.filter((r) => r.is_open && r.accepts_orders);
    if (vegOnly) list = list.filter((r) => r.is_veg);
    if (offersOnly) list = list.filter((r) => offerRestaurantIds.has(String(r.id)));
    if (sort === "rating") list = [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    if (sort === "ready") list = [...list].sort((a, b) => (a.avg_pickup_minutes ?? 999) - (b.avg_pickup_minutes ?? 999));
    if (sort === "popularity") list = [...list].sort((a, b) => (b.rating_count ?? 0) - (a.rating_count ?? 0));
    if (sort === "price") list = [...list].sort((a, b) => (a.min_price_paise ?? Number.MAX_SAFE_INTEGER) - (b.min_price_paise ?? Number.MAX_SAFE_INTEGER));
    if (breakMinutes) list = list.filter((r) => breakFitById.get(String(r.id))?.fits);
    return list;
  }, [query.data, openOnly, vegOnly, offersOnly, offerRestaurantIds, sort, breakMinutes, breakFitById]);

  const submit = () => void query.refetch();

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: C.text }}>Explore</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, marginTop: 14 }}>
          <SearchIcon size={18} color={C.textSecondary} />
          <TextInput
            style={{ flex: 1, paddingVertical: 12, fontSize: 15, color: C.text }}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={submit}
            returnKeyType="search"
            placeholder="Restaurants or dishes…"
            placeholderTextColor={C.textSecondary}
          />
          {q ? (
            <Pressable onPress={() => setQ("")} hitSlop={8}>
              <X size={18} color={C.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
          {SORTS.map((s) => (
            <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
          <Chip label="Open now" selected={openOnly} onPress={() => setOpenOnly(!openOnly)} />
          <Chip label="Veg" selected={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
          <Chip label="Offers" selected={offersOnly} onPress={() => setOffersOnly(!offersOnly)} />
          {cuisine ? <Chip label={`${cuisine} ✕`} selected onPress={() => setCuisine(null)} /> : null}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
          <Text style={{ alignSelf: "center", fontSize: 12, fontWeight: "700", color: C.textSecondary }}>Break:</Text>
          {[15, 30, 45, 60].map((m) => (
            <Chip key={m} label={`${m} min`} selected={breakMinutes === m} onPress={() => setBreakMinutes(breakMinutes === m ? null : m)} />
          ))}
        </ScrollView>
        {breakMinutes ? (
          <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8 }}>
            Showing only restaurants that fit your {breakMinutes}-min break (ready + travel + pickup buffer).
          </Text>
        ) : null}
        {zones.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
            <Chip label="All zones" selected={zoneId === null} onPress={() => setZoneId(null)} />
            {zones.map((z) => (
              <Chip key={z.id} label={z.name} selected={zoneId === z.id} onPress={() => setZoneId(zoneId === z.id ? null : z.id)} />
            ))}
          </ScrollView>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <SectionHeader title="Cuisines" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
          {CUISINES.map((c) => (
            <Chip key={c} label={c} selected={cuisine === c} onPress={() => setCuisine(cuisine === c ? null : c)} />
          ))}
        </ScrollView>
        {vegOnly ? (
          <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8 }}>
            Veg filter shows fully-veg restaurants; veg dishes at other restaurants are marked on the menu page.
          </Text>
        ) : null}
      </View>

      <FlatList
        data={results}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        ListEmptyComponent={
          query.isPending ? (
            <LoadingView />
          ) : query.isError ? (
            <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
          ) : (
            <EmptyState
              title="No matches"
              body="Try a different spelling, cuisine or area — or browse all restaurants from Home."
              actionLabel="Browse all"
              onAction={() => {
                setQ("");
                setCuisine(null);
                setZoneId(null);
                router.push("/(tabs)");
              }}
            />
          )
        }
        renderItem={({ item }) => (
          <RestaurantCard
            restaurant={item}
            distanceKm={distanceById.get(String(item.id))}
            breakFitLabel={breakFitById.get(String(item.id))?.fits ? breakFitById.get(String(item.id))!.fit_label : undefined}
          />
        )}
      />
    </View>
  );
}
