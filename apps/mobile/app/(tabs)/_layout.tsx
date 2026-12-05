import React from "react";
import { Tabs } from "expo-router";
import { Home, Map as MapIcon, Search, ShoppingBag, User } from "lucide-react-native";
import { tokens } from "@nahiq/design-system";

const C = tokens.colors;

export default function TabsLayout() {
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
        name="search"
        options={{
          title: "Search",
          tabBarIcon: ({ color, size }) => <Search size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: "Map",
          tabBarIcon: ({ color, size }) => <MapIcon size={size} color={String(color ?? C.primaryPurple)} />,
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
          title: "Profile",
          tabBarIcon: ({ color, size }) => <User size={size} color={String(color ?? C.primaryPurple)} />,
        }}
      />
    </Tabs>
  );
}
