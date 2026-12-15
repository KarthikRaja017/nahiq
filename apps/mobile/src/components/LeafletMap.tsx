import React, { useMemo } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import type { GeoCoords } from "../store/location";

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  subtitle?: string;
  kind: "user" | "restaurant";
}

/**
 * OpenStreetMap map rendered with Leaflet inside a WebView.
 *
 * Why not react-native-maps: it needs a native dev build (it does not run
 * in Expo Go and needs API keys/config for Google Maps). Leaflet + OSM
 * tiles need no key, work in Expo Go and on web, and are enough for
 * discovery pins and route polylines. Swap in react-native-maps later if
 * the team moves to a dev build and a Google Maps key.
 */
export function LeafletMap({
  center,
  markers,
  route,
  onMarkerPress,
  height = 320,
}: {
  center: GeoCoords;
  markers: MapMarker[];
  /** Polyline points ([lat, lng]) — the route, drawn in orange. */
  route?: [number, number][] | null;
  onMarkerPress?: (id: string) => void;
  height?: number;
}) {
  const html = useMemo(() => {
    const safeMarkers = JSON.stringify(markers);
    const safeRoute = JSON.stringify(route ?? null);
    const safeCenter = JSON.stringify([center.latitude, center.longitude]);
    return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" />
<style>
  html, body, #map { height: 100%; margin: 0; padding: 0; }
  .pin { display:flex; align-items:center; justify-content:center; width:30px; height:30px;
    border-radius:50% 50% 50% 0; transform: rotate(-45deg); border:2px solid #fff;
    box-shadow: 0 2px 6px rgba(0,0,0,.35); color:#fff; font-weight:800; font-size:13px;
    font-family: 'Manrope', sans-serif; }
  .pin span { transform: rotate(45deg); }
  .pin-user { background:#2563eb; border-radius:50%; width:18px; height:18px; border:3px solid #fff; }
  .pin-rest { background:#5725C8; }
  .leaflet-popup-content { font-family: 'Manrope', sans-serif; font-size:13px; }
</style></head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var map = L.map('map').setView(${safeCenter}, 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);
  var markers = ${safeMarkers};
  var bounds = [];
  markers.forEach(function(m) {
    var icon = m.kind === 'user'
      ? L.divIcon({ className: '', html: '<div class="pin-user"></div>', iconSize: [18, 18], iconAnchor: [9, 9] })
      : L.divIcon({ className: '', html: '<div class="pin pin-rest"><span>' + (m.title || 'N').charAt(0) + '</span></div>', iconSize: [30, 30], iconAnchor: [15, 30] });
    var marker = L.marker([m.latitude, m.longitude], { icon: icon }).addTo(map);
    marker.bindPopup('<b>' + m.title + '</b>' + (m.subtitle ? '<br/>' + m.subtitle : ''));
    marker.on('click', function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'marker', id: m.id }));
    });
    bounds.push([m.latitude, m.longitude]);
  });
  var route = ${safeRoute};
  if (route && route.length > 1) {
    var line = L.polyline(route, { color: '#FF6A00', weight: 5, opacity: 0.9 }).addTo(map);
    route.forEach(function(p) { bounds.push(p); });
  }
  if (bounds.length > 1) { map.fitBounds(bounds, { padding: [30, 30] }); }
</script></body></html>`;
  }, [center, markers, route]);

  return (
    <View style={{ height, borderRadius: 16, overflow: "hidden" }}>
      <WebView
        source={{ html }}
        style={{ flex: 1 }}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={["*"]}
        onMessage={(e) => {
          try {
            const data = JSON.parse(e.nativeEvent.data) as { type?: string; id?: string };
            if (data.type === "marker" && data.id && onMarkerPress) onMarkerPress(data.id);
          } catch {
            // Ignore non-JSON messages from the map page.
          }
        }}
      />
    </View>
  );
}
