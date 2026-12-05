import React, { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Search as SearchIcon, X } from "lucide-react-native";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { usePreferences } from "../../src/store/preferences";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView } from "../../src/components/ui";

type SortKey = "relevance" | "rating" | "pickup";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "relevance", label: "Relevance" },
  { key: "rating", label: "Top rated" },
  { key: "pickup", label: "Fastest pickup" },
];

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

  const results = useMemo(() => {
    let list = query.data ?? [];
    if (openOnly) list = list.filter((r) => r.is_open && r.accepts_orders);
    // Veg-only and dish-level search need menu data the list endpoint does not
    // return; veg-only is applied on the restaurant list as a best-effort
    // note below, and dish search happens on the restaurant page.
    if (sort === "rating") list = [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    if (sort === "pickup") list = [...list].sort((a, b) => (a.avg_pickup_minutes ?? 999) - (b.avg_pickup_minutes ?? 999));
    return list;
  }, [query.data, openOnly, sort]);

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
          <Chip label="Open now" selected={openOnly} onPress={() => setOpenOnly(!openOnly)} />
          <Chip label="Veg" selected={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
          {cuisine ? <Chip label={`${cuisine} ✕`} selected onPress={() => setCuisine(null)} /> : null}
        </ScrollView>
        {vegOnly ? (
          <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 8 }}>
            Veg filter: the restaurant list does not carry menu data, so veg filtering is applied on each
            restaurant&apos;s menu page.
          </Text>
        ) : null}
      </View>

      {history.length > 0 && !q ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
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
                router.push("/(tabs)");
              }}
            />
          )
        }
        renderItem={({ item }) => <RestaurantCard restaurant={item} />}
      />
    </View>
  );
}
