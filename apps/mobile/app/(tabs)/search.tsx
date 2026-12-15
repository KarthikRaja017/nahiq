import React, { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Search as SearchIcon, X } from "lucide-react-native";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { usePreferences } from "../../src/store/preferences";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView } from "../../src/components/ui";
import { inr } from "../../src/lib/format";

type SortKey = "relevance" | "rating" | "pickup" | "price";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "relevance", label: "Relevance" },
  { key: "rating", label: "Top rated" },
  { key: "pickup", label: "Fastest pickup" },
  { key: "price", label: "Price: low to high" },
];

const SUGGESTED = ["Biryani", "Dosa", "Chicken 65", "Paneer butter masala", "Cold coffee", "Meals"];

export default function SearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; cuisine?: string }>();
  const location = useAuth((s) => s.location);
  const [q, setQ] = useState(typeof params.q === "string" ? params.q : "");
  const [cuisine, setCuisine] = useState<string | null>(typeof params.cuisine === "string" && params.cuisine ? params.cuisine : null);
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("relevance");
  const history = usePreferences((s) => s.searchHistory);
  const addHistory = usePreferences((s) => s.addSearchHistory);
  const clearHistory = usePreferences((s) => s.clearSearchHistory);

  const query = useQuery({
    queryKey: ["restaurants", "search", location.city, q, cuisine],
    queryFn: () =>
      api.listRestaurants({
        city: location.city,
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(cuisine ? { cuisine } : {}),
      }),
  });

  // Dish-level search: fetch menus for the candidate restaurants and
  // match dish names / categories against the query.
  const dishQuery = useQuery({
    queryKey: ["dish-search", q.trim().toLowerCase(), (query.data ?? []).slice(0, 6).map((r) => r.id).join(",")],
    queryFn: async () => {
      const term = q.trim().toLowerCase();
      if (!term) return [];
      const restaurants = (query.data ?? []).slice(0, 6);
      const menus = await Promise.all(
        restaurants.map((r) => api.getRestaurantMenu(String(r.id)).catch(() => null)),
      );
      const dishes: { id: string; name: string; price_paise: number; restaurantId: string; restaurantName: string }[] = [];
      menus.forEach((m, i) => {
        if (!m) return;
        const all = [...(m.categories ?? []).flatMap((c) => c.items), ...(m.uncategorised ?? [])];
        for (const item of all) {
          if (!item.is_available) continue;
          if (item.name.toLowerCase().includes(term) || (item.description ?? "").toLowerCase().includes(term)) {
            dishes.push({
              id: String(item.id), name: item.name, price_paise: item.price_paise,
              restaurantId: String(restaurants[i].id), restaurantName: restaurants[i].name,
            });
          }
        }
      });
      return dishes.slice(0, 8);
    },
    enabled: Boolean(q.trim()) && (query.data ?? []).length > 0,
    staleTime: 30_000,
  });
  const dishes = dishQuery.data ?? [];

  const results = useMemo(() => {
    let list = query.data ?? [];
    if (openOnly) list = list.filter((r) => r.is_open && r.accepts_orders);
    if (vegOnly) list = list.filter((r) => r.is_veg);
    if (sort === "rating") list = [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    if (sort === "pickup") list = [...list].sort((a, b) => (a.avg_pickup_minutes ?? 999) - (b.avg_pickup_minutes ?? 999));
    if (sort === "price") list = [...list].sort((a, b) => (a.min_price_paise ?? Number.MAX_SAFE_INTEGER) - (b.min_price_paise ?? Number.MAX_SAFE_INTEGER));
    return list;
  }, [query.data, openOnly, vegOnly, sort]);

  const submit = () => {
    addHistory(q);
    void query.refetch();
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: C.text }}>Search</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, marginTop: 14 }}>
          <SearchIcon size={18} color={C.textSecondary} />
          <TextInput
            style={{ flex: 1, paddingVertical: 12, fontSize: 15, color: C.text }}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={submit}
            returnKeyType="search"
            placeholder="Restaurants, dishes or cuisines…"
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
          <Chip label="Open now" selected={openOnly} onPress={() => setOpenOnly(!openOnly)} />
          <Chip label="Veg" selected={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
          {cuisine ? <Chip label={`${cuisine} ✕`} selected onPress={() => setCuisine(null)} /> : null}
        </ScrollView>
        {vegOnly ? (
          <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8 }}>
            Veg filter shows fully-veg restaurants; veg dishes at other restaurants are marked on the menu page.
          </Text>
        ) : null}
      </View>

      {!q ? (
        <ScrollView style={{ paddingHorizontal: 16 }}>
          {history.length > 0 ? (
            <View style={{ paddingBottom: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>Recent searches</Text>
                <Pressable onPress={clearHistory}>
                  <Text style={{ fontSize: 13, color: C.royalPurple, fontWeight: "700" }}>Clear</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                {history.map((h) => (
                  <Pressable
                    key={h}
                    onPress={() => {
                      setQ(h);
                      addHistory(h);
                    }}
                    style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9999, backgroundColor: C.lavender }}
                  >
                    <Text style={{ fontSize: 13, color: C.primaryPurple, fontWeight: "600" }}>{h}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          <Text style={{ fontSize: 14, fontWeight: "700", color: C.text, marginTop: 12 }}>Suggested searches</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            {SUGGESTED.map((s) => (
              <Pressable
                key={s}
                onPress={() => {
                  setQ(s);
                  addHistory(s);
                }}
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9999, borderWidth: 1, borderColor: C.border }}
              >
                <Text style={{ fontSize: 13, color: C.text, fontWeight: "600" }}>{s}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ListHeaderComponent={
            dishes.length > 0 ? (
              <View style={{ marginBottom: 16 }}>
                <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, marginBottom: 10 }}>Dishes</Text>
                {dishes.map((d) => (
                  <Pressable
                    key={`${d.restaurantId}-${d.id}`}
                    onPress={() => router.push(`/restaurant/${d.restaurantId}`)}
                    style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>{d.name}</Text>
                      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>{d.restaurantName}</Text>
                    </View>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: C.text }}>{inr(d.price_paise)}</Text>
                  </Pressable>
                ))}
                <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, marginTop: 16 }}>Restaurants</Text>
              </View>
            ) : undefined
          }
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
                  router.push("/(tabs)");
                }}
              />
            )
          }
          renderItem={({ item }) => <RestaurantCard restaurant={item} />}
        />
      )}
    </View>
  );
}
