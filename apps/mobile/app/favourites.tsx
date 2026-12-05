import React from "react";
import { FlatList, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { usePreferences } from "../src/store/preferences";
import { RestaurantCard } from "../src/components/RestaurantCard";
import { EmptyState, ErrorView, LoadingView } from "../src/components/ui";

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

  if (query.isPending) return <LoadingView />;
  if (query.isError) return <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <FlatList
        data={list}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16 }}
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
