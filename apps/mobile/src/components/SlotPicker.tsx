import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { PickupSlot } from "@nahiq/api-client";
import { api } from "../lib/api";
import { dateLabel, slotLabel } from "../lib/format";
import { C, EmptyState, ErrorView, LoadingView } from "./ui";

/**
 * Inline pickup slot picker rendered inside a nested ScrollView so it works
 * cleanly inside Checkout's ScrollView without VirtualizedList nesting warnings.
 */
export function SlotPicker(props: {
  restaurantId: string;
  date: string;
  selectedId: string | null;
  onSelect: (slot: PickupSlot) => void;
}) {
  const { restaurantId, date, selectedId, onSelect } = props;

  const query = useQuery({
    queryKey: ["slots", restaurantId, date],
    queryFn: () => api.listPickupSlots(restaurantId, date),
    enabled: restaurantId.length > 0 && date.length > 0,
  });

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF", paddingTop: 14 }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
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
        <ScrollView
          nestedScrollEnabled
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
        >
          {(query.data ?? []).map((item) => {
            const full = item.remaining <= 0;
            const selected = String(item.id) === String(selectedId);
            return (
              <Pressable
                key={String(item.id)}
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
          })}
        </ScrollView>
      )}
    </View>
  );
}
