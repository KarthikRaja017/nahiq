/**
 * Curated real food photography fallbacks so customer cards never fall back
 * to blank boxes or single-letter initials. Any uploaded Supabase Storage URL
 * (restaurant cover, category photo, menu item photo, or platform cuisine
 * asset) always takes precedence.
 */

const CUISINE_PHOTOS: Record<string, string> = {
  "south indian": "https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=600&q=80",
  "north indian": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80",
  biryani: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80",
  chinese: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=80",
  continental: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80",
  "fast food": "https://images.unsplash.com/photo-1568901346375-23c9452c58cd?auto=format&fit=crop&w=600&q=80",
  desserts: "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=600&q=80",
  tiffin: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=600&q=80",
  dosa: "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=600&q=80",
  meals: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80",
  starters: "https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=600&q=80",
  beverages: "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=600&q=80",
  coffee: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80",
  veg: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=80",
};

const DEFAULT_RESTAURANT_COVERS = [
  "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=80",
];

const DEFAULT_DISH_PHOTOS = [
  "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=500&q=80",
  "https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?auto=format&fit=crop&w=500&q=80",
  "https://images.unsplash.com/photo-1565958011703-44f9829ba187?auto=format&fit=crop&w=500&q=80",
  "https://images.unsplash.com/photo-1482049016688-2d3e1b311543?auto=format&fit=crop&w=500&q=80",
];

function hashIndex(seed: string, length: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % length;
}

function matchKeyword(text: string): string | null {
  const lower = text.toLowerCase();
  for (const [key, url] of Object.entries(CUISINE_PHOTOS)) {
    if (lower.includes(key)) return url;
  }
  if (/idli|pongal|vada|uttapam|sambar/.test(lower)) return CUISINE_PHOTOS["south indian"];
  if (/paneer|naan|butter|dal|tikka|tandoor/.test(lower)) return CUISINE_PHOTOS["north indian"];
  if (/chicken 65|chukka|kebab|fry/.test(lower)) return CUISINE_PHOTOS.starters;
  if (/lassi|juice|shake|buttermilk|tea|chai/.test(lower)) return CUISINE_PHOTOS.beverages;
  if (/rice|curry|thali/.test(lower)) return CUISINE_PHOTOS.meals;
  if (/burger|pizza|fries|sandwich|wrap/.test(lower)) return CUISINE_PHOTOS["fast food"];
  if (/cake|ice|sweet|gulab|halwa/.test(lower)) return CUISINE_PHOTOS.desserts;
  return null;
}

export function cuisinePhoto(name: string, uploadedUrl?: string | null): string {
  if (uploadedUrl) return uploadedUrl;
  return matchKeyword(name) ?? CUISINE_PHOTOS["south indian"];
}

export function restaurantPhoto(
  name: string,
  cuisines: string[] = [],
  uploadedCover?: string | null,
): string {
  if (uploadedCover) return uploadedCover;
  for (const c of cuisines) {
    const matched = matchKeyword(c);
    if (matched) return matched;
  }
  const byName = matchKeyword(name);
  if (byName) return byName;
  return DEFAULT_RESTAURANT_COVERS[hashIndex(name, DEFAULT_RESTAURANT_COVERS.length)];
}

export function dishPhoto(name: string, uploadedUrl?: string | null): string {
  if (uploadedUrl) return uploadedUrl;
  return matchKeyword(name) ?? DEFAULT_DISH_PHOTOS[hashIndex(name, DEFAULT_DISH_PHOTOS.length)];
}
