import React, { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { X } from "lucide-react-native";
import { z } from "zod";
import type { MenuItem } from "@nahiq/api-client";
import { C, PrimaryButton, R, VegMark, styles } from "./ui";
import { inr } from "../lib/format";
import type { CartCustomisations } from "../store/cart";

/**
 * Menu customisation sheet.
 *
 * NOTE: the option groups here (sizes / spice / add-ons) are the mobile
 * demo groups. When the restaurant has real server-side variants/add-ons
 * (GET /menu-items/{id}/variants|addons), the server resolves the chosen
 * size/add-on NAMES against them and prices the order from the DB —
 * customisations are sent in the order item's `customisations` field and
 * the server recomputes totals, so the backend total is final.
 */
const SIZES = [
  { label: "Regular", deltaPaise: 0 },
  { label: "Medium", deltaPaise: 2000 },
  { label: "Large", deltaPaise: 4000 },
] as const;
const SPICES = ["Mild", "Medium", "Hot"] as const;
const ADD_ONS = [
  { label: "Extra cheese", deltaPaise: 3000 },
  { label: "Extra topping", deltaPaise: 2500 },
  { label: "Extra sauce", deltaPaise: 1500 },
] as const;

const customisationSchema = z.object({
  size: z.string().min(1, "Please choose a size"),
  spice: z.string().optional(),
  addOns: z.array(z.string()).default([]),
});

export interface CustomisedSelection {
  customisations: CartCustomisations;
  label: string;
  unitPricePaise: number;
}

export function CustomiseSheet(props: {
  visible: boolean;
  item: MenuItem | null;
  onClose: () => void;
  onAdd: (selection: CustomisedSelection, quantity: number) => void;
}) {
  const { visible, item, onClose, onAdd } = props;
  const [size, setSize] = useState<string>("Regular");
  const [spice, setSpice] = useState<string | undefined>(undefined);
  const [addOns, setAddOns] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const delta = useMemo(() => {
    const sizeDelta = SIZES.find((s) => s.label === size)?.deltaPaise ?? 0;
    const addOnDelta = ADD_ONS.filter((a) => addOns.includes(a.label)).reduce(
      (n, a) => n + a.deltaPaise,
      0,
    );
    return sizeDelta + addOnDelta;
  }, [size, addOns]);

  if (!item) return null;
  const unitPrice = item.price_paise + delta;

  const handleAdd = () => {
    const parsed = customisationSchema.safeParse({ size, spice, addOns });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please complete the required options");
      return;
    }
    const parts = [size, spice, ...addOns].filter(Boolean);
    onAdd(
      {
        customisations: { size, spice, addOns },
        label: parts.join(" · "),
        unitPricePaise: unitPrice,
      },
      quantity,
    );
    setSize("Regular");
    setSpice(undefined);
    setAddOns([]);
    setQuantity(1);
    setError(null);
  };

  const toggleAddOn = (label: string) =>
    setAddOns((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]));

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <Text style={{ fontSize: 17, fontWeight: "700", color: C.text }}>Customise</Text>
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close">
            <X size={22} color={C.text} />
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1, padding: 16 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <VegMark veg={item.is_veg} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: "700", color: C.text }}>{item.name}</Text>
              {item.description ? (
                <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>{item.description}</Text>
              ) : null}
              <Text style={{ fontSize: 15, fontWeight: "700", color: C.text, marginTop: 6 }}>{inr(item.price_paise)}</Text>
            </View>
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Size (required)</Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {SIZES.map((s) => (
              <Pressable
                key={s.label}
                onPress={() => setSize(s.label)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: R.md,
                  borderWidth: 1,
                  borderColor: size === s.label ? C.primaryPurple : C.border,
                  backgroundColor: size === s.label ? C.lavender : "#FFFFFF",
                }}
              >
                <Text style={{ fontWeight: "600", color: C.text, fontSize: 14 }}>
                  {s.label}
                  {s.deltaPaise > 0 ? ` (+${inr(s.deltaPaise)})` : ""}
                </Text>
              </Pressable>
            ))}
          </View>
          {error ? <Text style={styles.fieldError}>{error}</Text> : null}

          <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Spice level (optional)</Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {SPICES.map((s) => (
              <Pressable
                key={s}
                onPress={() => setSpice(spice === s ? undefined : s)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: R.md,
                  borderWidth: 1,
                  borderColor: spice === s ? C.primaryPurple : C.border,
                  backgroundColor: spice === s ? C.lavender : "#FFFFFF",
                }}
              >
                <Text style={{ fontWeight: "600", color: C.text, fontSize: 14 }}>{s}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Add-ons (optional)</Text>
          {ADD_ONS.map((a) => {
            const selected = addOns.includes(a.label);
            return (
              <Pressable
                key={a.label}
                onPress={() => toggleAddOn(a.label)}
                style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}
              >
                <Text style={{ fontSize: 14, color: C.text, fontWeight: selected ? "700" : "400" }}>{a.label}</Text>
                <Text style={{ fontSize: 14, color: C.textSecondary }}>+{inr(a.deltaPaise)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: C.border, flexDirection: "row", gap: 12, alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressable onPress={() => setQuantity(Math.max(1, quantity - 1))} style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 18, color: C.text }}>−</Text>
            </Pressable>
            <Text style={{ fontSize: 16, fontWeight: "700", color: C.text }}>{quantity}</Text>
            <Pressable onPress={() => setQuantity(quantity + 1)} style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 18, color: C.text }}>+</Text>
            </Pressable>
          </View>
          <PrimaryButton
            label={`Add — ${inr(unitPrice * quantity)}`}
            onPress={handleAdd}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </Modal>
  );
}
