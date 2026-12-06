import React from "react";
import { FlatList, Image, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { usePreferences } from "../src/store/preferences";
import { RestaurantCard } from "../src/components/RestaurantCard";
import { C, EmptyState, ErrorView, LoadingView } from "../src/components/ui";
import { inr } from "../src/lib/format";

export default function Favourites() {
  const router = useRouter();
  const location = useAuth((s) => s.location);
  const user = useAuth((s) => s.user);
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);

  const query = useQuery({
    queryKey: ["restaurants", location.city],
    queryFn: () => api.listRestaurants({ city: location.city }),
  });

  // Server favourites (GET /customers/me/favourites) when logged in;
  // the local list is the offline fallback.
  const serverQuery = useQuery({
    queryKey: ["my-favourites"],
    queryFn: () => api.listMyFavourites(),
    enabled: !!user,
    retry: false,
  });
  const serverIds = serverQuery.data?.map((f) => String(f.restaurant_id));
  const ids = serverIds ?? favourites;

  const list = (query.data ?? []).filter((r) => ids.includes(r.id));

  const itemsQuery = useQuery({
    queryKey: ["favourite-items"],
    queryFn: () => api.listMyFavouriteItems(),
    enabled: !!user,
    retry: false,
  });
  const favItems = itemsQuery.data ?? [];

  const removeItem = async (menuItemId: number) => {
    try {
      await api.removeMyFavouriteItem(menuItemId);
      void itemsQuery.refetch();
    } catch (err) {
      // Best effort — the list refreshes on next visit.
    }
  };

  if (query.isPending) return <LoadingView />;
  if (query.isError) return <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <FlatList
        data={list}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
        ListHeaderComponent={
          <>
            <Text style={{ fontSize: 15, fontWeight: "800", color: C.text, marginBottom: 10 }}>Favourite dishes</Text>
            {user && itemsQuery.isPending ? (
              <LoadingView />
            ) : favItems.length === 0 ? (
              <Text style={{ fontSize: 13, color: C.textSecondary, marginBottom: 16 }}>
                {user ? "No favourite dishes yet — tap the heart on any dish to save it here." : "Log in to save favourite dishes."}
              </Text>
            ) : (
              favItems.map((f) => (
                <View key={f.menu_item_id} style={{ flexDirection: "row", gap: 12, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 12, marginBottom: 10, alignItems: "center" }}>
                  {f.image_url ? (
                    <Image source={{ uri: f.image_url }} style={{ width: 56, height: 56, borderRadius: 12 }} resizeMode="cover" />
                  ) : (
                    <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: C.lavender, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontSize: 20, fontWeight: "800", color: C.royalPurple }}>{f.name.slice(0, 1)}</Text>
                    </View>
                  )}
                  <Pressable style={{ flex: 1 }} onPress={() => router.push(`/restaurant/${f.restaurant_id}`)}>
                    <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }} numberOfLines={1}>{f.name}</Text>
                    <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }} numberOfLines={1}>{f.restaurant_name ?? ""}</Text>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: C.text, marginTop: 2 }}>
                      {inr(f.price_paise)}{f.is_available ? "" : " · unavailable"}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => void removeItem(f.menu_item_id)} hitSlop={8} accessibilityLabel={`Remove ${f.name} from favourites`}>
                    <Text style={{ fontSize: 20, color: C.danger }}>×</Text>
                  </Pressable>
                </View>
              ))
            )}
            <Text style={{ fontSize: 15, fontWeight: "800", color: C.text, marginBottom: 10, marginTop: 8 }}>Favourite restaurants</Text>
          </>
        }
        ListEmptyComponent={
          <EmptyState
            title="No favourites yet"
            body="Tap the heart on any restaurant to save it here for quick reordering."
            actionLabel="Find restaurants"
            onAction={() => router.push("/(tabs)")}
          />
        }
        renderItem={({ item }) => <RestaurantCard restaurant={item} />}
      />
    </View>
  );
}
