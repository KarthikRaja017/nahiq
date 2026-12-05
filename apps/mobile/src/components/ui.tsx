import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { tokens } from "@nahiq/design-system";

export const C = tokens.colors;
export const R = { sm: 8, md: 12, lg: 16, xl: 24, full: 9999 };

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  container: { flex: 1, paddingHorizontal: 16 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { fontSize: 24, fontWeight: "800", color: C.text },
  subtitle: { fontSize: 14, color: C.textSecondary, lineHeight: 20 },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: C.text },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: R.lg,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
  },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: C.text,
    backgroundColor: "#FFFFFF",
  },
  inputError: { borderColor: C.danger },
  fieldLabel: { fontSize: 13, fontWeight: "600", color: C.text, marginBottom: 6 },
  fieldError: { fontSize: 12, color: C.danger, marginTop: 4 },
  divider: { height: 1, backgroundColor: C.border },
});

export function PrimaryButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  variant?: "primary" | "outline" | "orange" | "ghost";
}) {
  const { label, onPress, disabled, loading, style, variant = "primary" } = props;
  const bg =
    variant === "primary"
      ? C.primaryPurple
      : variant === "orange"
        ? C.orange
        : "transparent";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: R.md,
          paddingVertical: 14,
          paddingHorizontal: 18,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: variant === "outline" ? 1 : 0,
          borderColor: variant === "outline" ? C.primaryPurple : "transparent",
          opacity: disabled ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "outline" || variant === "ghost" ? C.primaryPurple : "#FFFFFF"} />
      ) : (
        <Text
          style={{
            color:
              variant === "outline" || variant === "ghost" ? C.primaryPurple : "#FFFFFF",
            fontSize: 15,
            fontWeight: "700",
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Chip(props: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={[
        {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: R.full,
          borderWidth: 1,
          borderColor: props.selected ? C.primaryPurple : C.border,
          backgroundColor: props.selected ? C.lavender : "#FFFFFF",
        },
        props.style,
      ]}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: props.selected ? C.primaryPurple : C.textSecondary,
        }}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

/** Green/red veg / non-veg mark, as used across Indian food apps. */
export function VegMark({ veg, size = 14 }: { veg: boolean; size?: number }) {
  const color = veg ? "#15803D" : "#B45309";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 3,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          width: size * 0.5,
          height: size * 0.5,
          borderRadius: size * 0.25,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function EmptyState(props: { title: string; body: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.centered}>
      <Text style={{ fontSize: 17, fontWeight: "700", color: C.text, textAlign: "center" }}>{props.title}</Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, textAlign: "center", marginTop: 8, lineHeight: 20 }}>
        {props.body}
      </Text>
      {props.actionLabel && props.onAction ? (
        <PrimaryButton label={props.actionLabel} onPress={props.onAction} style={{ marginTop: 18 }} />
      ) : null}
    </View>
  );
}

export function ErrorView(props: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.centered}>
      <Text style={{ fontSize: 17, fontWeight: "700", color: C.text, textAlign: "center" }}>
        Couldn&apos;t load this
      </Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, textAlign: "center", marginTop: 8, lineHeight: 20 }}>
        {props.message}
      </Text>
      {props.onRetry ? (
        <PrimaryButton label="Try again" onPress={props.onRetry} style={{ marginTop: 18 }} />
      ) : null}
    </View>
  );
}

export function LoadingView() {
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={C.primaryPurple} />
      <Text style={{ marginTop: 12, color: C.textSecondary, fontSize: 14 }}>Loading…</Text>
    </View>
  );
}

export function SectionHeader(props: { title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <Text style={styles.sectionTitle}>{props.title}</Text>
      {props.actionLabel && props.onAction ? (
        <Pressable onPress={props.onAction}>
          <Text style={{ color: C.royalPurple, fontWeight: "700", fontSize: 13 }}>{props.actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export type { TextStyle, ViewStyle };
