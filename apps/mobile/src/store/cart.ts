import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface CartCustomisations {
  size?: string;
  spice?: string;
  addOns?: string[];
  /** Phase 1 customisation groups: {"<group_id>": ["<option_id>", ...] | "text"}. */
  groups?: Record<string, string[] | string>;
}

export interface CartItem {
  key: string;
  menuItemId: string;
  name: string;
  isVeg: boolean;
  /** Unit price in paise INCLUDING customisation deltas. */
  unitPricePaise: number;
  basePricePaise: number;
  quantity: number;
  customisations: CartCustomisations;
  customisationLabel: string;
  imageUrl?: string | null;
}

export type AddResult = "added" | "conflict";

interface CartState {
  restaurantId: string | null;
  restaurantName: string | null;
  /** Phase 4 (Scale) — the outlet this cart belongs to (null = main restaurant). */
  outletId: number | null;
  setOutletId: (outletId: number | null) => void;
  items: CartItem[];
  addItem: (restaurantId: string, restaurantName: string, item: Omit<CartItem, "key" | "quantity">, quantity?: number) => AddResult;
  setQuantity: (key: string, quantity: number) => void;
  /** Replace one line (used when editing customisations — price + total recalculate). */
  updateItem: (key: string, item: Omit<CartItem, "key" | "quantity">, quantity?: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  /** Empties the cart, then re-adds the item (used after the user confirms the switch). */
  replaceWith: (restaurantId: string, restaurantName: string, item: Omit<CartItem, "key" | "quantity">, quantity?: number) => void;
  itemCount: () => number;
  subtotalPaise: () => number;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      restaurantId: null,
      restaurantName: null,
      outletId: null,
      setOutletId: (outletId) => set({ outletId }),
      items: [],

      addItem: (restaurantId, restaurantName, item, quantity = 1) => {
        const s = get();
        if (s.restaurantId && s.restaurantId !== restaurantId && s.items.length > 0) {
          return "conflict";
        }
        const key = `${item.menuItemId}|${item.customisationLabel}`;
        const existing = s.items.find((i) => i.key === key);
        const items = existing
          ? s.items.map((i) => (i.key === key ? { ...i, quantity: i.quantity + quantity } : i))
          : [...s.items, { ...item, key, quantity }];
        set({ restaurantId, restaurantName, items });
        return "added";
      },

      replaceWith: (restaurantId, restaurantName, item, quantity = 1) => {
        const key = `${item.menuItemId}|${item.customisationLabel}`;
        set({ restaurantId, restaurantName, outletId: null, items: [{ ...item, key, quantity }] });
      },

      setQuantity: (key, quantity) =>
        set((s) => ({
          items:
            quantity <= 0
              ? s.items.filter((i) => i.key !== key)
              : s.items.map((i) => (i.key === key ? { ...i, quantity } : i)),
        })),

      updateItem: (key, item, quantity) =>
        set((s) => {
          const newKey = `${item.menuItemId}|${item.customisationLabel}`;
          const next = s.items.filter((i) => i.key !== key);
          const existing = next.find((i) => i.key === newKey);
          if (existing) {
            return {
              items: next.map((i) =>
                i.key === newKey
                  ? { ...i, quantity: i.quantity + (quantity ?? 1) }
                  : i,
              ),
            };
          }
          const old = s.items.find((i) => i.key === key);
          return {
            items: [...next, { ...item, key: newKey, quantity: quantity ?? old?.quantity ?? 1 }],
          };
        }),

      removeItem: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key) })),

      clearCart: () => set({ restaurantId: null, restaurantName: null, outletId: null, items: [] }),

      itemCount: () => get().items.reduce((n, i) => n + i.quantity, 0),

      subtotalPaise: () =>
        get().items.reduce((n, i) => n + i.unitPricePaise * i.quantity, 0),
    }),
    {
      name: "nahiq.cart",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        restaurantId: s.restaurantId,
        restaurantName: s.restaurantName,
        outletId: s.outletId,
        items: s.items,
      }),
    },
  ),
);
