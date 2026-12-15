import React, { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { MapPin, Navigation, Route as RouteIcon } from "lucide-react-native";
import { api, errorMessage } from "../../src/lib/api";
import { CHENNAI_DEFAULT_COORDS } from "../../src/lib/chennai";
import { useLocation, DEFAULT_NEARBY_RADIUS_KM, NEARBY_RADII } from "../../src/store/location";
import { LeafletMap, type MapMarker } from "../../src/components/LeafletMap";
import { RestaurantCard } from "../../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView, PrimaryButton, SectionHeader } from "../../src/components/ui";

/**
 * Map tab: your location pin + nearby restaurant pins on OpenStreetMap.
 * Tapping a pin shows the restaurant card with distance and ETA.
 */
export default function MapScreen() {
  const router = useRouter();
  const coords = useLocation((s) => s.coords);
  const label = useLocation((s) => s.label);
  const locStatus = useLocation((s) => s.status);
  const locHydrated = useLocation((s) => s.hydrated);
  const locError = useLocation((s) => s.error);
  const requestCurrentLocation = useLocation((s) => s.requestCurrentLocation);
  const [radius, setRadius] = useState<number>(DEFAULT_NEARBY_RADIUS_KM);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (locHydrated && coords === null && locStatus === "idle") {
      void requestCurrentLocation();
    }
  }, [locHydrated, coords, locStatus, requestCurrentLocation]);

  const centre = coords ?? CHENNAI_DEFAULT_COORDS;

  const query = useQuery({
    queryKey: ["nearby", "map", centre.latitude, centre.longitude, radius],
    queryFn: () => api.nearbyRestaurants(centre.latitude, centre.longitude, radius),
  });

  const restaurants = query.data?.restaurants ?? [];
  const selected = useMemo(
    () => restaurants.find((r) => r.id === selectedId) ?? null,
    [restaurants, selectedId],
  );

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = [];
    if (coords) {
      list.push({ id: "you", latitude: coords.latitude, longitude: coords.longitude, title: "You", subtitle: label ?? "Current location", kind: "user" });
    }
    for (const r of restaurants) {
      if (r.latitude != null && r.longitude != null) {
        list.push({
          id: String(r.id), latitude: r.latitude, longitude: r.longitude,
          title: r.name, subtitle: `${r.distance_km.toFixed(1)} km • ~${r.eta_minutes} min`, kind: "restaurant",
        });
      }
    }
    return list;
  }, [coords, restaurants, label]);

  const locate = async () => {
    setLocating(true);
    await requestCurrentLocation();
    setLocating(false);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#FFFFFF" }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
    >
      <View style={{ paddingHorizontal: 16, paddingTop: 56 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: C.text }}>Map</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
          {coords ? `Showing places near ${label ?? "you"}` : "Showing T. Nagar — share your location for places near you."}
        </Text>
        {locError ? (
          <Text style={{ fontSize: 12, color: C.danger, marginTop: 6 }}>{locError}</Text>
        ) : null}

        <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
          <Pressable
            onPress={() => void locate()}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.lavender, borderRadius: 12, paddingVertical: 11 }}
          >
            <Navigation size={16} color={C.primaryPurple} />
            <Text style={{ fontWeight: "700", color: C.primaryPurple, fontSize: 13 }}>
              {locating || locStatus === "locating" ? "Locating…" : "Use my location"}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/route-planner")}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.primaryPurple, borderRadius: 12, paddingVertical: 11 }}
          >
            <RouteIcon size={16} color="#FFFFFF" />
            <Text style={{ fontWeight: "700", color: "#FFFFFF", fontSize: 13 }}>Plan a route</Text>
          </Pressable>
        </View>

        <View style={{ marginTop: 16 }}>
          <LeafletMap
            center={centre}
            markers={markers}
            height={340}
            onMarkerPress={(id) => {
              if (id === "you") return;
              setSelectedId(id);
            }}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
          {NEARBY_RADII.map((r) => (
            <Chip key={r} label={`Within ${r} km`} selected={radius === r} onPress={() => setRadius(r)} />
          ))}
        </View>

        {query.isPending ? (
          <LoadingView />
        ) : query.isError ? (
          <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : restaurants.length === 0 ? (
          <EmptyState
            title="No restaurants in this radius"
            body={`Nothing within ${radius} km of here yet. Try a wider radius or another area.`}
          />
        ) : (
          <>
            <View style={{ marginTop: 18, marginBottom: 12 }}>
              <SectionHeader title={`${restaurants.length} restaurant${restaurants.length === 1 ? "" : "s"} within ${radius} km`} />
            </View>
            {selected ? (
              <RestaurantCard
                restaurant={selected}
                distanceKm={selected.distance_km}
                etaMinutes={selected.eta_minutes}
              />
            ) : (
              <Text style={{ fontSize: 13, color: C.textSecondary, marginBottom: 12 }}>
                Tap a purple pin on the map to see that restaurant here.
              </Text>
            )}
            {restaurants.map((r) => (
              <Pressable key={r.id} onPress={() => setSelectedId(r.id)}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
                  <MapPin size={16} color={selectedId === r.id ? C.primaryPurple : C.textSecondary} />
                  <Text style={{ flex: 1, fontWeight: selectedId === r.id ? "700" : "500", color: C.text }} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: C.primaryPurple }}>
                    {r.distance_km.toFixed(1)} km • ~{r.eta_minutes} min
                  </Text>
                </View>
              </Pressable>
            ))}
          </>
        )}
        <View style={{ height: 24 }} />
      </View>
    </ScrollView>
  );
}
