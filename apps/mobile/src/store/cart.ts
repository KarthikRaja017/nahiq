import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface CartCustomisations {
  size?: string;
  spice?: string;
  addOns?: string[];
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
}

export type AddResult = "added" | "conflict";

interface CartState {
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
  addItem: (restaurantId: string, restaurantName: string, item: Omit<CartItem, "key" | "quantity">, quantity?: number) => AddResult;
  setQuantity: (key: string, quantity: number) => void;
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
        set({ restaurantId, restaurantName, items: [{ ...item, key, quantity }] });
      },

      setQuantity: (key, quantity) =>
        set((s) => ({
          items:
            quantity <= 0
              ? s.items.filter((i) => i.key !== key)
              : s.items.map((i) => (i.key === key ? { ...i, quantity } : i)),
        })),

      removeItem: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key) })),

      clearCart: () => set({ restaurantId: null, restaurantName: null, items: [] }),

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
        items: s.items,
      }),
    },
  ),
);
