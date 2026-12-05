import React, { useCallback, useMemo, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import BottomSheet, { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import type { PickupSlot } from "@nahiq/api-client";
import { api } from "../lib/api";
import { dateLabel, slotLabel } from "../lib/format";
import { C, EmptyState, ErrorView, LoadingView } from "./ui";

/**
 * Pickup slot picker rendered as a @gorhom/bottom-sheet.
 * If the bottom-sheet library ever breaks a native build, replace this
 * component with a plain Modal list — the query + selection API stays the same.
 */
export function SlotPicker(props: {
  restaurantId: string;
  date: string;
  selectedId: string | null;
  onSelect: (slot: PickupSlot) => void;
}) {
  const { restaurantId, date, selectedId, onSelect } = props;
  const sheetRef = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => ["55%", "85%"], []);

  const query = useQuery({
    queryKey: ["slots", restaurantId, date],
    queryFn: () => api.listPickupSlots(restaurantId, date),
    enabled: restaurantId.length > 0 && date.length > 0,
  });

  const handleSheetChange = useCallback((_index: number) => undefined, []);

  return (
    <BottomSheet
      ref={sheetRef}
      index={0}
      snapPoints={snapPoints}
      onChange={handleSheetChange}
      enablePanDownToClose={false}
      backgroundStyle={{ backgroundColor: "#FFFFFF" }}
    >
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <Text style={{ fontSize: 17, fontWeight: "700", color: C.text }}>Pickup slots</Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 2 }}>{dateLabel(date)}</Text>
      </View>
      {query.isPending ? (
        <LoadingView />
      ) : query.isError ? (
        <ErrorView
          message="Slots could not be loaded. Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      ) : (query.data ?? []).length === 0 ? (
        <EmptyState
          title="No pickup slots"
          body="There are no pickup slots for this date yet. Try another date, or pick the earliest available slot from the restaurant page."
        />
      ) : (
        <BottomSheetFlatList
          data={query.data ?? []}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          renderItem={({ item }) => {
            const full = item.remaining <= 0;
            const selected = item.id === selectedId;
            return (
              <Pressable
                disabled={full}
                onPress={() => onSelect(item)}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingVertical: 14,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: selected ? C.primaryPurple : C.border,
                  backgroundColor: selected ? C.lavender : full ? "#F8F7FA" : "#FFFFFF",
                  marginBottom: 8,
                  opacity: full ? 0.6 : 1,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: "600", color: C.text }}>{slotLabel(item.start_time, item.end_time)}</Text>
                <Text style={{ fontSize: 13, fontWeight: "600", color: full ? C.danger : C.success }}>
                  {full ? "Fully booked" : `${item.remaining} of ${item.capacity} left`}
                </Text>
              </Pressable>
            );
          }}
        />
      )}
    </BottomSheet>
  );
}
