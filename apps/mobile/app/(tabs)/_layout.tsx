import React from "react";
import { Tabs } from "expo-router";
import { Home, Compass, ShoppingCart, ShoppingBag, User } from "lucide-react-native";
import { tokens } from "@nahiq/design-system";
import { useCart } from "../../src/store/cart";

const C = tokens.colors;

export default function TabsLayout() {
  const cartCount = useCart((s) => s.itemCount());
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.primaryPurple,
        tabBarInactiveTintColor: C.textSecondary,
        tabBarStyle: { borderTopColor: C.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }) => <Home size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "Explore",
          tabBarIcon: ({ color, size }) => <Compass size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: "Cart",
          tabBarBadge: cartCount > 0 ? cartCount : undefined,
          tabBarIcon: ({ color, size }) => <ShoppingCart size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: "Orders",
          tabBarIcon: ({ color, size }) => <ShoppingBag size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Account",
          tabBarIcon: ({ color, size }) => <User size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
      {/* Kept as screens, hidden from the tab bar: the tab bar is exactly
          five items (Home, Explore, Cart, Orders, Account). */}
      <Tabs.Screen name="search" options={{ href: null }} />
      <Tabs.Screen name="map" options={{ href: null }} />
    </Tabs>
  );
}
