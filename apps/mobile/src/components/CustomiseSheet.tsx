import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "./typography";
import { X } from "lucide-react-native";
import type { CustomizationGroup, ItemAddon, ItemVariant, MenuItem } from "@nahiq/api-client";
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

/** A group is visible only when ALL its conditions hold against the
 *  customer's current selections (server re-checks at order time). */
function groupVisible(group: CustomizationGroup, selections: Record<string, string[] | string>): boolean {
  for (const cond of group.conditions ?? []) {
    // Option-only condition (no group): the option may live in any group.
    const chosenIds = cond.depends_on_group_id
      ? (() => {
          const chosen = selections[cond.depends_on_group_id];
          return Array.isArray(chosen) ? chosen : chosen != null ? [chosen] : [];
        })()
      : Object.values(selections).flatMap((v) => (Array.isArray(v) ? v : v != null ? [v] : []));
    const selected = !cond.depends_on_option_id || chosenIds.includes(cond.depends_on_option_id);
    if (cond.operator === "not_selected" ? selected : !selected) return false;
  }
  return true;
}

export function CustomiseSheet(props: {
  visible: boolean;
  item: MenuItem | null;
  /** Pre-fill when editing a cart line. */
  initial?: { customisations: CartCustomisations; quantity: number } | null;
  onClose: () => void;
  onAdd: (selection: CustomisedSelection, quantity: number) => void;
}) {
  const { visible, item, initial, onClose, onAdd } = props;
  // Serialised key: the parent builds a fresh `initial` object every render,
  // so the effect must depend on its content, not its identity.
  const initialKey = JSON.stringify(initial ?? null);
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [addons, setAddons] = useState<ItemAddon[]>([]);
  const [groups, setGroups] = useState<CustomizationGroup[]>([]);
  const [loadingOpts, setLoadingOpts] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [spice, setSpice] = useState<string | undefined>(undefined);
  const [selectedAddonIds, setSelectedAddonIds] = useState<number[]>([]);
  const [groupSelections, setGroupSelections] = useState<Record<string, string[] | string>>({});
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !item) return;
    let live = true;
    setLoadingOpts(true);
    setVariants([]);
    setAddons([]);
    setGroups([]);
    setSelectedVariantId(null);
    setSelectedAddonIds([]);
    setSpice(undefined);
    setGroupSelections({});
    setQuantity(initial?.quantity ?? 1);
    setError(null);
    void Promise.all([
      api.listVariants(String(item.id)).catch(() => []),
      api.listAddons(String(item.id)).catch(() => []),
      api.getProductCustomisations(item.id).catch(() => []),
    ]).then(([v, a, g]) => {
      if (!live) return;
      const availV = v.filter((x) => x.is_available);
      const availA = a.filter((x) => x.is_available);
      setVariants(availV);
      setAddons(availA);
      setGroups(g);
      const init = initial?.customisations;
      // Pre-fill from an existing cart line (edit flow).
      const variantName = init?.size;
      const foundVariant = variantName ? availV.find((x) => x.name === variantName) : undefined;
      setSelectedVariantId(foundVariant?.id ?? availV[0]?.id ?? null);
      setSpice(init?.spice);
      setSelectedAddonIds(
        availA.filter((x) => init?.addOns?.includes(x.name)).map((x) => x.id),
      );
      const gs: Record<string, string[] | string> = {};
      for (const grp of g) {
        // Saved answers arrive in several shapes depending on where the cart
        // line came from: a plain string, a one-item array, or an object
        // ({text | answer | value}), keyed by group id OR group name.
        // Normalise all of them so text answers actually pre-fill.
        const rawSaved =
          init?.groups?.[grp.id] ??
          init?.groups?.[grp.name] ??
          (init?.groups
            ? Object.entries(init.groups).find(([k]) => String(k) === String(grp.id))?.[1]
            : undefined);
        if (grp.selection_type === "text") {
          const text =
            typeof rawSaved === "string"
              ? rawSaved
              : Array.isArray(rawSaved)
                ? rawSaved.map((x) => (typeof x === "string" ? x : "")).filter(Boolean).join(" ")
                : rawSaved && typeof rawSaved === "object"
                  ? String((rawSaved as Record<string, unknown>).text ?? (rawSaved as Record<string, unknown>).answer ?? (rawSaved as Record<string, unknown>).value ?? "")
                  : "";
          if (text) gs[grp.id] = text;
          continue;
        }
        if (rawSaved != null) {
          const ids = (Array.isArray(rawSaved) ? rawSaved : [rawSaved])
            .map((x) => (typeof x === "string" ? x : typeof x === "object" && x != null ? String((x as Record<string, unknown>).id ?? (x as Record<string, unknown>).option_id ?? "") : String(x)))
            .filter(Boolean);
          if (ids.length > 0) {
            gs[grp.id] = grp.selection_type === "single" ? [ids[0]] : ids;
            continue;
          }
        }
        const defaults = grp.options.filter((o) => o.is_default && o.is_available);
        if (defaults.length > 0) {
          gs[grp.id] = grp.selection_type === "single" ? [defaults[0].id] : defaults.map((o) => o.id);
        }
      }
      setGroupSelections(gs);
      setLoadingOpts(false);
    });
    return () => { live = false; };
  }, [visible, item, initialKey]);

  const visibleGroups = useMemo(
    () => groups.filter((g) => groupVisible(g, groupSelections)),
    [groups, groupSelections],
  );

  const groupDelta = useMemo(() => {
    let n = 0;
    for (const g of visibleGroups) {
      const sel = groupSelections[g.id];
      if (g.selection_type === "text" || !sel) continue;
      const ids = Array.isArray(sel) ? sel : [sel];
      for (const id of ids) {
        n += g.options.find((o) => o.id === id)?.extra_price_paise ?? 0;
      }
    }
    return n;
  }, [visibleGroups, groupSelections]);

  const delta = useMemo(() => {
    const vDelta = variants.find((v) => v.id === selectedVariantId)?.price_delta_paise ?? 0;
    const aDelta = addons
      .filter((a) => selectedAddonIds.includes(a.id))
      .reduce((n, a) => n + (a.price_paise || 0), 0);
    return vDelta + aDelta + groupDelta;
  }, [variants, addons, selectedVariantId, selectedAddonIds, groupDelta]);

  if (!item) return null;
  const unitPrice = item.price_paise + delta;

  const handleAdd = () => {
    const chosenVariant = variants.find((v) => v.id === selectedVariantId);
    if (variants.length > 0 && !chosenVariant) {
      setError("Please choose a size / variant");
      return;
    }
    // Required-group validation mirrors the server (which re-checks).
    for (const g of visibleGroups) {
      if (!g.required) continue;
      const sel = groupSelections[g.id];
      if (g.selection_type === "text") {
        if (typeof sel !== "string" || !sel.trim()) {
          setError(`Please answer: ${g.name}`);
          return;
        }
      } else if (!sel || (Array.isArray(sel) && sel.length === 0)) {
        setError(`Please choose: ${g.name}`);
        return;
      } else if (Array.isArray(sel) && sel.length < (g.min_selections ?? 0)) {
        setError(`${g.name} needs at least ${g.min_selections} selection(s)`);
        return;
      }
    }
    const chosenAddons = addons.filter((a) => selectedAddonIds.includes(a.id));
    const customisations: CartCustomisations = {};
    if (chosenVariant) customisations.size = chosenVariant.name;
    if (spice) customisations.spice = spice;
    if (chosenAddons.length > 0) customisations.addOns = chosenAddons.map((a) => a.name);
    const groupPayload: Record<string, string[] | string> = {};
    const groupLabels: string[] = [];
    for (const g of visibleGroups) {
      const sel = groupSelections[g.id];
      if (sel == null || (Array.isArray(sel) && sel.length === 0) || sel === "") continue;
      groupPayload[g.id] = sel;
      if (g.selection_type === "text") {
        groupLabels.push(`${g.name}: ${sel}`);
      } else {
        const ids = Array.isArray(sel) ? sel : [sel];
        const names = ids.map((id) => g.options.find((o) => o.id === id)?.name).filter(Boolean);
        if (names.length > 0) groupLabels.push(names.join(", "));
      }
    }
    if (Object.keys(groupPayload).length > 0) customisations.groups = groupPayload;

    const parts = [chosenVariant?.name, spice, ...chosenAddons.map((a) => a.name), ...groupLabels].filter(Boolean);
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

  const toggleGroupOption = (group: CustomizationGroup, optionId: string) => {
    setGroupSelections((prev) => {
      const cur = prev[group.id];
      const ids = Array.isArray(cur) ? cur : cur != null ? [cur] : [];
      if (group.selection_type === "single") {
        return { ...prev, [group.id]: [optionId] };
      }
      const next = ids.includes(optionId) ? ids.filter((x) => x !== optionId) : [...ids, optionId];
      if (group.max_selections != null && next.length > group.max_selections) return prev;
      return { ...prev, [group.id]: next };
    });
  };

  const renderGroup = (group: CustomizationGroup) => {
    const sel = groupSelections[group.id];
    const ids = Array.isArray(sel) ? sel : sel != null ? [sel] : [];
    return (
      <View key={group.id}>
        <Text style={[styles.fieldLabel, { marginTop: 20 }]}>
          {group.name}
          {group.required ? " (required)" : " (optional)"}
          {group.selection_type === "multi" && group.max_selections != null ? ` — up to ${group.max_selections}` : ""}
        </Text>
        {group.description ? (
          <Text style={{ fontSize: 12, color: C.textSecondary, marginBottom: 6 }}>{group.description}</Text>
        ) : null}
        {group.selection_type === "text" ? (
          <TextInput
            style={styles.input}
            value={typeof sel === "string" ? sel : ""}
            onChangeText={(t) => setGroupSelections((prev) => ({ ...prev, [group.id]: t }))}
            placeholder={`Your answer for ${group.name.toLowerCase()}…`}
            placeholderTextColor={C.textSecondary}
          />
        ) : (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {group.options.filter((o) => o.is_available).map((o) => {
              const selected = ids.includes(o.id);
              return (
                <Pressable
                  key={o.id}
                  onPress={() => toggleGroupOption(group, o.id)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: R.md,
                    borderWidth: 1,
                    borderColor: selected ? C.primaryPurple : C.border,
                    backgroundColor: selected ? C.lavender : "#FFFFFF",
                  }}
                >
                  <Text style={{ fontWeight: "600", color: C.text, fontSize: 14 }}>
                    {o.name}
                    {o.extra_price_paise > 0 ? ` (+${inr(o.extra_price_paise)})` : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    );
  };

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
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={{ width: "100%", height: 180, borderRadius: 16, marginBottom: 14 }} resizeMode="cover" />
          ) : null}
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

          {visibleGroups.map(renderGroup)}
          {error ? <Text style={[styles.fieldError, { marginTop: 12 }]}>{error}</Text> : null}
          <View style={{ height: 16 }} />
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
