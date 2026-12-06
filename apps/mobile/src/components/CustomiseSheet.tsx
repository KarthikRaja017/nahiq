import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { X } from "lucide-react-native";
import type { ItemAddon, ItemVariant, MenuItem } from "@nahiq/api-client";
import { api } from "../lib/api";
import { C, PrimaryButton, R, VegMark, styles } from "./ui";
import { inr } from "../lib/format";
import type { CartCustomisations } from "../store/cart";

const SPICES = ["Mild", "Medium", "Hot"] as const;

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
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [addons, setAddons] = useState<ItemAddon[]>([]);
  const [loadingOpts, setLoadingOpts] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [spice, setSpice] = useState<string | undefined>(undefined);
  const [selectedAddonIds, setSelectedAddonIds] = useState<number[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !item) return;
    let live = true;
    setLoadingOpts(true);
    setVariants([]);
    setAddons([]);
    setSelectedVariantId(null);
    setSelectedAddonIds([]);
    setSpice(undefined);
    setQuantity(1);
    setError(null);
    void Promise.all([
      api.listVariants(String(item.id)).catch(() => []),
      api.listAddons(String(item.id)).catch(() => []),
    ]).then(([v, a]) => {
      if (!live) return;
      const availV = v.filter((x) => x.is_available);
      const availA = a.filter((x) => x.is_available);
      setVariants(availV);
      setAddons(availA);
      setSelectedVariantId(availV[0]?.id ?? null);
      setLoadingOpts(false);
    });
    return () => { live = false; };
  }, [visible, item]);

  const delta = useMemo(() => {
    const vDelta = variants.find((v) => v.id === selectedVariantId)?.price_delta_paise ?? 0;
    const aDelta = addons
      .filter((a) => selectedAddonIds.includes(a.id))
      .reduce((n, a) => n + (a.price_paise || 0), 0);
    return vDelta + aDelta;
  }, [variants, addons, selectedVariantId, selectedAddonIds]);

  if (!item) return null;
  const unitPrice = item.price_paise + delta;

  const handleAdd = () => {
    const chosenVariant = variants.find((v) => v.id === selectedVariantId);
    if (variants.length > 0 && !chosenVariant) {
      setError("Please choose a size / variant");
      return;
    }
    const chosenAddons = addons.filter((a) => selectedAddonIds.includes(a.id));
    const customisations: CartCustomisations = {};
    if (chosenVariant) customisations.size = chosenVariant.name;
    if (spice) customisations.spice = spice;
    if (chosenAddons.length > 0) customisations.addOns = chosenAddons.map((a) => a.name);

    const parts = [chosenVariant?.name, spice, ...chosenAddons.map((a) => a.name)].filter(Boolean);
    onAdd(
      {
        customisations,
        label: parts.join(" · "),
        unitPricePaise: unitPrice,
      },
      quantity,
    );
    setError(null);
  };

  const toggleAddOn = (id: number) =>
    setSelectedAddonIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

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

          {loadingOpts ? (
            <View style={{ paddingVertical: 20, alignItems: "center" }}>
              <ActivityIndicator color={C.primaryPurple} />
            </View>
          ) : null}

          {variants.length > 0 ? (
            <>
              <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Size / Variant (required)</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {variants.map((v) => (
                  <Pressable
                    key={v.id}
                    onPress={() => setSelectedVariantId(v.id)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: R.md,
                      borderWidth: 1,
                      borderColor: selectedVariantId === v.id ? C.primaryPurple : C.border,
                      backgroundColor: selectedVariantId === v.id ? C.lavender : "#FFFFFF",
                    }}
                  >
                    <Text style={{ fontWeight: "600", color: C.text, fontSize: 14 }}>
                      {v.name}
                      {v.price_delta_paise > 0 ? ` (+${inr(v.price_delta_paise)})` : ""}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {error ? <Text style={styles.fieldError}>{error}</Text> : null}
            </>
          ) : null}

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

          {addons.length > 0 ? (
            <>
              <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Add-ons (optional)</Text>
              {addons.map((a) => {
                const selected = selectedAddonIds.includes(a.id);
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => toggleAddOn(a.id)}
                    style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}
                  >
                    <Text style={{ fontSize: 14, color: C.text, fontWeight: selected ? "700" : "400" }}>{a.name}</Text>
                    <Text style={{ fontSize: 14, color: C.textSecondary }}>+{inr(a.price_paise)}</Text>
                  </Pressable>
                );
              })}
            </>
          ) : null}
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
            disabled={loadingOpts}
            onPress={handleAdd}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </Modal>
  );
}
