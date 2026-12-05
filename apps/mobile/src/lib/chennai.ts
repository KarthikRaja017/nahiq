/** Chennai areas for the manual location picker (no backend endpoint yet).
 * Coordinates are approximate area centres (WGS-84) — used for manual
 * location picks, the route planner, and map defaults. GPS always wins
 * over these when the user shares their live position. */
export const CHENNAI_AREAS = [
  "Adyar",
  "Anna Nagar",
  "Besant Nagar",
  "Chromepet",
  "Egmore",
  "Guindy",
  "Kilpauk",
  "Kodambakkam",
  "Mylapore",
  "Nungambakkam",
  "OMR — Sholinganallur",
  "Porur",
  "T Nagar",
  "Tambaram",
  "Thiruvanmiyur",
  "Velachery",
  "West Mambalam",
] as const;

export const CHENNAI_AREA_COORDS: Record<string, { latitude: number; longitude: number }> = {
  "Adyar": { latitude: 13.0067, longitude: 80.2570 },
  "Anna Nagar": { latitude: 13.0850, longitude: 80.2101 },
  "Besant Nagar": { latitude: 13.0003, longitude: 80.2667 },
  "Chromepet": { latitude: 12.9516, longitude: 80.1462 },
  "Egmore": { latitude: 13.0787, longitude: 80.2607 },
  "Guindy": { latitude: 13.0068, longitude: 80.2206 },
  "Kilpauk": { latitude: 13.0777, longitude: 80.2420 },
  "Kodambakkam": { latitude: 13.05, longitude: 80.228 },
  "Mylapore": { latitude: 13.0339, longitude: 80.2619 },
  "Nungambakkam": { latitude: 13.0569, longitude: 80.2425 },
  "OMR — Sholinganallur": { latitude: 12.901, longitude: 80.2279 },
  "Porur": { latitude: 13.0383, longitude: 80.1565 },
  "T Nagar": { latitude: 13.0419, longitude: 80.2341 },
  "Tambaram": { latitude: 12.9249, longitude: 80.1 },
  "Thiruvanmiyur": { latitude: 12.983, longitude: 80.2594 },
  "Velachery": { latitude: 12.9815, longitude: 80.218 },
  "West Mambalam": { latitude: 13.0381, longitude: 80.2241 },
};

/** Default map centre when no location is known yet (T. Nagar). */
export const CHENNAI_DEFAULT_COORDS = CHENNAI_AREA_COORDS["T Nagar"];

export const CITY = "Chennai";
