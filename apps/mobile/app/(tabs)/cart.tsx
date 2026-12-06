import React from "react";
import { View } from "react-native";
import { CartView } from "../../src/components/CartView";

export default function CartTab() {
  return (
    <View style={{ flex: 1, paddingTop: 56, backgroundColor: "#FFFFFF" }}>
      <CartView />
    </View>
  );
}
