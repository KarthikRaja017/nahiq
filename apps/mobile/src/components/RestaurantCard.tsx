import React from "react";
import { Image, Pressable, Text, View } from "react-native";
import { Heart, MapPin, Star } from "lucide-react-native";
import { useRouter } from "expo-router";
import type { Restaurant } from "@nahiq/api-client";
import { C, R } from "./ui";
import { usePreferences } from "../store/preferences";

export function RestaurantCard({
  restaurant,
  onPress,
  distanceKm,
  etaMinutes,
  distanceFromRouteKm,
  breakFitLabel,
}: {
  restaurant: Restaurant;
  onPress?: () => void;
  /** Phase 3 break-time fit line, e.g. "Ready in ~18 min — fits your 30-min break". */
  breakFitLabel?: string | null;
  /** Server-computed distance from the customer (km) — shown when present. */
  distanceKm?: number;
  /** Server-computed travel time from the customer (minutes). */
  etaMinutes?: number;
  /** For route results: how far the restaurant sits off the route (km). */
  distanceFromRouteKm?: number;
}) {
  const router = useRouter();
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);
  const toggleFavourite = usePreferences((s) => s.toggleFavourite);
  const restId = String(restaurant.id);
  const isFav = favourites.includes(restId);
  const open = restaurant.is_open && restaurant.accepts_orders;

  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/restaurant/${restaurant.id}`))}
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: R.lg,
        borderWidth: 1,
        borderColor: C.border,
        overflow: "hidden",
        marginBottom: 14,
      }}
    >
      {restaurant.cover_url ? (
        <Image source={{ uri: restaurant.cover_url }} style={{ width: "100%", height: 150 }} resizeMode="cover" />
      ) : (
        <View style={{ width: "100%", height: 120, backgroundColor: C.lavender, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 28, fontWeight: "800", color: C.royalPurple }}>
            {restaurant.name.slice(0, 1)}
          </Text>
        </View>
      )}
      {restaurant.sponsored ? (
        <View style={{ position: "absolute", top: 10, left: 10, backgroundColor: C.orange, borderRadius: 9999, paddingHorizontal: 9, paddingVertical: 4 }}>
          <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>Sponsored</Text>
        </View>
      ) : null}
      <View style={{ padding: 14 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: C.text }} numberOfLines={1}>
              {restaurant.name}
            </Text>
            <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 3 }} numberOfLines={1}>
              {restaurant.cuisines.join(" • ") || "Restaurant"}
            </Text>
          </View>
          <Pressable
            onPress={() => toggleFavourite(restId)}
            hitSlop={8}
            accessibilityLabel={isFav ? "Remove from favourites" : "Save to favourites"}
          >
            <Heart size={20} color={isFav ? C.orange : C.textSecondary} fill={isFav ? C.orange : "transparent"} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 10, gap: 12, flexWrap: "wrap" }}>
          {restaurant.rating != null ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Star size={14} color={C.orange} fill={C.orange} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>{restaurant.rating.toFixed(1)}</Text>
            </View>
          ) : null}
          {restaurant.area ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <MapPin size={14} color={C.textSecondary} />
              <Text style={{ fontSize: 13, color: C.textSecondary }}>{restaurant.area}</Text>
            </View>
          ) : null}
          {restaurant.avg_pickup_minutes != null ? (
            <Text style={{ fontSize: 13, color: C.textSecondary }}>
              Pickup in ~{restaurant.avg_pickup_minutes} min
            </Text>
          ) : null}
          {distanceKm != null ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <MapPin size={14} color={C.primaryPurple} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: C.primaryPurple }}>
                {distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${distanceKm.toFixed(1)} km`}
                {etaMinutes != null ? ` • ~${etaMinutes} min away` : ""}
              </Text>
            </View>
          ) : null}
          {distanceFromRouteKm != null ? (
            <Text style={{ fontSize: 13, color: C.textSecondary }}>
              {distanceFromRouteKm < 0.1 ? "Right on your route" : `${distanceFromRouteKm.toFixed(1)} km off your route`}
            </Text>
          ) : null}
        </View>
        {breakFitLabel ? (
          <Text style={{ fontSize: 13, fontWeight: "700", color: C.success, marginTop: 10 }} numberOfLines={2}>
            {breakFitLabel}
          </Text>
        ) : null}
        <View style={{ marginTop: 10 }}>
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: open ? C.success : C.danger,
            }}
          >
            {open ? "Open — accepting pickup orders" : "Currently closed"}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
