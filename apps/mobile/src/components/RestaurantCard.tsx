import React from "react";
import { Image, Pressable, View } from "react-native";
import { Text } from "./typography";
import { Clock, Heart, MapPin, Star, Zap } from "lucide-react-native";
import { useRouter } from "expo-router";
import type { Restaurant } from "@nahiq/api-client";
import { C, R, cardShadow } from "./ui";
import { usePreferences } from "../store/preferences";
import { restaurantPhoto } from "../lib/foodImages";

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
  breakFitLabel?: string | null;
  distanceKm?: number;
  etaMinutes?: number;
  distanceFromRouteKm?: number;
}) {
  const router = useRouter();
  const favourites = usePreferences((s) => s.favouriteRestaurantIds);
  const toggleFavourite = usePreferences((s) => s.toggleFavourite);
  const restId = String(restaurant.id);
  const isFav = favourites.includes(restId);
  const open = restaurant.is_open && restaurant.accepts_orders;
  const coverUri = restaurantPhoto(restaurant.name, restaurant.cuisines, restaurant.cover_url);

  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/restaurant/${restaurant.id}`))}
      style={({ pressed }) => ({
        backgroundColor: "#FFFFFF",
        borderRadius: R.lg,
        borderWidth: 1,
        borderColor: C.border,
        overflow: "hidden",
        marginBottom: 16,
        transform: [{ scale: pressed ? 0.985 : 1 }],
        ...cardShadow,
      })}
    >
      <View style={{ position: "relative" }}>
        <Image source={{ uri: coverUri }} style={{ width: "100%", height: 176 }} resizeMode="cover" />
        {/* Bottom scrim for crisp contrast on overlaid badges */}
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 62,
            backgroundColor: "rgba(21, 11, 42, 0.45)",
          }}
        />

        {/* Top-left badges */}
        <View style={{ position: "absolute", top: 12, left: 12, flexDirection: "row", gap: 6 }}>
          {restaurant.sponsored ? (
            <View
              style={{
                backgroundColor: C.orange,
                borderRadius: 9999,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 }}>
                SPONSORED
              </Text>
            </View>
          ) : null}
          {restaurant.is_veg ? (
            <View
              style={{
                backgroundColor: "rgba(21, 128, 61, 0.92)",
                borderRadius: 9999,
                paddingHorizontal: 9,
                paddingVertical: 4,
              }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 10.5, fontWeight: "800" }}>PURE VEG</Text>
            </View>
          ) : null}
        </View>

        {/* Heart button */}
        <Pressable
          onPress={() => toggleFavourite(restId)}
          hitSlop={8}
          accessibilityLabel={isFav ? "Remove from favourites" : "Save to favourites"}
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: "rgba(255,255,255,0.94)",
            alignItems: "center",
            justifyContent: "center",
            ...cardShadow,
          }}
        >
          <Heart size={18} color={isFav ? C.orange : C.text} fill={isFav ? C.orange : "transparent"} />
        </Pressable>

        {/* Bottom-left quick pickup pill */}
        <View
          style={{
            position: "absolute",
            bottom: 12,
            left: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            backgroundColor: "rgba(255,255,255,0.95)",
            borderRadius: 9999,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <Clock size={12} color={C.primaryPurple} />
          <Text style={{ fontSize: 11.5, fontWeight: "800", color: C.primaryPurple }}>
            {restaurant.avg_pickup_minutes != null ? `${restaurant.avg_pickup_minutes} min pickup` : "Quick pickup"}
          </Text>
        </View>

        {/* Bottom-right Swiggy/Zomato style rating badge */}
        {restaurant.rating != null && restaurant.rating > 0 ? (
          <View
            style={{
              position: "absolute",
              bottom: 12,
              right: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: "#15803D",
              borderRadius: 10,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#FFFFFF" }}>
              {restaurant.rating.toFixed(1)}
            </Text>
            <Star size={11} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        ) : null}
      </View>

      <View style={{ padding: 14 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, fontSize: 17, fontWeight: "800", color: C.text, letterSpacing: -0.2 }} numberOfLines={1}>
            {restaurant.name}
          </Text>
          <View
            style={{
              backgroundColor: open ? "#ECFDF5" : "#FEF2F2",
              borderRadius: 9999,
              paddingHorizontal: 9,
              paddingVertical: 3,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "800", color: open ? C.success : C.danger }}>
              {open ? "Open" : "Closed"}
            </Text>
          </View>
        </View>

        <Text style={{ fontSize: 13.5, color: C.textSecondary, marginTop: 3, fontWeight: "500" }} numberOfLines={1}>
          {restaurant.cuisines.join(" · ") || "Restaurant"}
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 10, gap: 12, flexWrap: "wrap" }}>
          {restaurant.area ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <MapPin size={13} color={C.textSecondary} />
              <Text style={{ fontSize: 12.5, fontWeight: "600", color: C.textSecondary }}>{restaurant.area}</Text>
            </View>
          ) : null}
          {distanceKm != null ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Zap size={13} color={C.orange} />
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: C.text }}>
                {distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${distanceKm.toFixed(1)} km`}
                {etaMinutes != null ? ` · ~${etaMinutes} min` : ""}
              </Text>
            </View>
          ) : null}
          {distanceFromRouteKm != null ? (
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: C.textSecondary }}>
              {distanceFromRouteKm < 0.1 ? "Right on your route" : `${distanceFromRouteKm.toFixed(1)} km off route`}
            </Text>
          ) : null}
          {restaurant.min_price_paise != null ? (
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: C.primaryPurple }}>
              Starts ₹{Math.round(restaurant.min_price_paise / 100)}
            </Text>
          ) : null}
        </View>

        {breakFitLabel ? (
          <View
            style={{
              marginTop: 10,
              backgroundColor: "#ECFDF5",
              borderRadius: 10,
              paddingHorizontal: 10,
              paddingVertical: 6,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: C.success }} numberOfLines={2}>
              {breakFitLabel}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
