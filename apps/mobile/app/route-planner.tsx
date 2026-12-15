import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, MapPin } from "lucide-react-native";
import { api, errorMessage } from "../src/lib/api";
import { CHENNAI_AREAS, CHENNAI_AREA_COORDS, CHENNAI_DEFAULT_COORDS } from "../src/lib/chennai";
import { useLocation, type GeoCoords } from "../src/store/location";
import { LeafletMap, type MapMarker } from "../src/components/LeafletMap";
import { RestaurantCard } from "../src/components/RestaurantCard";
import { C, Chip, EmptyState, ErrorView, LoadingView, SectionHeader } from "../src/components/ui";

const CORRIDORS = [0.5, 1, 2] as const;

/**
 * Route planner: pick a start and an end, see the route on the map and
 * how many restaurants sit along the way (within the corridor).
 * Origin defaults to your current location; destination is an area pick.
 */
export default function RoutePlannerScreen() {
  const coords = useLocation((s) => s.coords);
  const label = useLocation((s) => s.label);
  const [originArea, setOriginArea] = useState<string | null>(null);
  const [destArea, setDestArea] = useState<string>("Anna Nagar");
  const [corridor, setCorridor] = useState<number>(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const origin: { coords: GeoCoords; label: string } = useMemo(() => {
    if (originArea) return { coords: CHENNAI_AREA_COORDS[originArea], label: originArea };
    if (coords) return { coords, label: label ?? "My location" };
    return { coords: CHENNAI_DEFAULT_COORDS, label: "T Nagar" };
  }, [originArea, coords, label]);
  const dest = useMemo(
    () => ({ coords: CHENNAI_AREA_COORDS[destArea], label: destArea }),
    [destArea],
  );

  const query = useQuery({
    queryKey: ["along-route", origin.coords.latitude, origin.coords.longitude, dest.coords.latitude, dest.coords.longitude, corridor],
    queryFn: () =>
      api.restaurantsAlongRoute(
        origin.coords.latitude, origin.coords.longitude,
        dest.coords.latitude, dest.coords.longitude, corridor,
      ),
    enabled: origin.coords.latitude !== dest.coords.latitude ||
      origin.coords.longitude !== dest.coords.longitude,
  });

  const restaurants = query.data?.restaurants ?? [];
  // Phase 3 — route planner is pickup-point aware: zone pickup points on
  // the route's restaurants' zones are shown as map markers + a list.
  const zonesQuery = useQuery({
    queryKey: ["zones", "route-planner"],
    queryFn: () => api.listZones(),
    staleTime: 60_000,
  });
  const pickupPointsQuery = useQuery({
    queryKey: ["zone-pickup-points", "route-planner", (zonesQuery.data ?? []).map((z) => z.id).join(",")],
    queryFn: async () => {
      const lists = await Promise.all(
        (zonesQuery.data ?? []).map(async (z) => {
          const pts = await api.listZonePickupPoints(z.id).catch(() => []);
          return pts.map((pt) => ({ ...pt, zoneName: z.name }));
        }),
      );
      return lists.flat();
    },
    enabled: (zonesQuery.data ?? []).length > 0,
    staleTime: 60_000,
  });
  const pickupPoints = pickupPointsQuery.data ?? [];
  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = [
      { id: "origin", latitude: origin.coords.latitude, longitude: origin.coords.longitude, title: origin.label, subtitle: "Start", kind: "user" },
      { id: "dest", latitude: dest.coords.latitude, longitude: dest.coords.longitude, title: dest.label, subtitle: "Destination", kind: "user" },
    ];
    for (const r of restaurants) {
      if (r.latitude != null && r.longitude != null) {
        list.push({
          id: String(r.id), latitude: r.latitude, longitude: r.longitude,
          title: r.name, subtitle: `${r.distance_from_route_km.toFixed(1)} km off route`, kind: "restaurant",
        });
      }
    }
    for (const pt of pickupPoints) {
      if (pt.latitude != null && pt.longitude != null) {
        list.push({ id: `pp-${pt.id}`, latitude: pt.latitude, longitude: pt.longitude, title: pt.name, subtitle: `Pickup point · ${pt.zoneName}`, kind: "user" });
      }
    }
    return list;
  }, [origin, dest, restaurants, pickupPoints]);

  const route = query.data?.route_geometry ?? null;
  const pickupPointsSection = pickupPoints.length > 0 ? (
    <View style={{ marginTop: 16 }}>
      <SectionHeader title="Zone pickup points" />
      {pickupPoints.slice(0, 6).map((pt) => (
        <Text key={pt.id} style={{ fontSize: 13, color: C.textSecondary, marginTop: 6 }}>
          {pt.name} · {pt.zoneName}{pt.instructions ? ` — ${pt.instructions}` : ""}
        </Text>
      ))}
    </View>
  ) : null;
  const centre = {
    latitude: (origin.coords.latitude + dest.coords.latitude) / 2,
    longitude: (origin.coords.longitude + dest.coords.longitude) / 2,
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 56 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: C.text }}>Restaurants on the way</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
          Pick where you start and where you are going — we show what you pass.
        </Text>

        <Text style={[stylesLabel, { marginTop: 18 }]}>From</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          <Chip
            label={coords ? `My location (${label ?? "current"})` : "My location"}
            selected={originArea === null}
            onPress={() => setOriginArea(null)}
          />
          {CHENNAI_AREAS.map((a) => (
            <Chip key={a} label={a} selected={originArea === a} onPress={() => setOriginArea(a)} />
          ))}
        </View>

        <Text style={[stylesLabel, { marginTop: 18 }]}>To</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {CHENNAI_AREAS.map((a) => (
            <Chip key={a} label={a} selected={destArea === a} onPress={() => setDestArea(a)} />
          ))}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 18 }}>
          <MapPin size={16} color={C.primaryPurple} />
          <Text style={{ fontWeight: "700", color: C.text }}>{origin.label}</Text>
          <ArrowRight size={16} color={C.textSecondary} />
          <Text style={{ fontWeight: "700", color: C.text }}>{dest.label}</Text>
        </View>

        <View style={{ marginTop: 14 }}>
          <LeafletMap
            center={centre}
            markers={markers}
            route={route}
            height={320}
            onMarkerPress={(id) => {
              if (id === "origin" || id === "dest") return;
              setSelectedId(id);
            }}
          />
        </View>

        {pickupPointsSection}

        <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
          {CORRIDORS.map((c) => (
            <Chip key={c} label={`Within ${c} km of route`} selected={corridor === c} onPress={() => setCorridor(c)} />
          ))}
        </View>

        {query.isPending ? (
          <LoadingView />
        ) : query.isError ? (
          <ErrorView message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <View style={{ marginTop: 18, marginBottom: 12 }}>
              <SectionHeader
                title={`${query.data?.count ?? 0} restaurant${(query.data?.count ?? 0) === 1 ? "" : "s"} along this route`}
                actionLabel={
                  query.data
                    ? `${query.data.route_distance_km.toFixed(1)} km • ~${query.data.route_duration_minutes} min`
                    : undefined
                }
              />
            </View>
            {query.data?.mode === "straight_line" ? (
              <Text style={{ fontSize: 12, color: C.textSecondary, marginBottom: 12 }}>
                Road routing was unreachable, so this is a straight-line route. Distances are approximate.
              </Text>
            ) : null}
            {restaurants.length === 0 ? (
              <EmptyState
                title="Nothing on this route yet"
                body={`No restaurants within ${corridor} km of the ${origin.label} → ${dest.label} route. Try a wider corridor.`}
              />
            ) : (
              <>
                {restaurants
                  .filter((r) => r.id === selectedId)
                  .map((r) => (
                    <RestaurantCard
                      key={r.id}
                      restaurant={r}
                      distanceKm={r.distance_km}
                      etaMinutes={r.eta_minutes}
                      distanceFromRouteKm={r.distance_from_route_km}
                    />
                  ))}
                {restaurants.map((r) => (
                  <Pressable key={r.id} onPress={() => setSelectedId(r.id)}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
                      <MapPin size={16} color={selectedId === r.id ? C.primaryPurple : C.textSecondary} />
                      <Text style={{ flex: 1, fontWeight: selectedId === r.id ? "700" : "500", color: C.text }} numberOfLines={1}>
                        {r.name}
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: "700", color: C.primaryPurple }}>
                        {r.distance_from_route_km.toFixed(1)} km off route
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </>
            )}
          </>
        )}
        <View style={{ height: 24 }} />
      </View>
    </ScrollView>
  );
}

const stylesLabel = { fontSize: 13, fontWeight: "700", color: C.text } as const;
