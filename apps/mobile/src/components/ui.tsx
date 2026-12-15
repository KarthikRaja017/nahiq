import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { Text } from "./typography";
import { AlertCircle, Inbox } from "lucide-react-native";
import { tokens } from "@nahiq/design-system";

export const C = tokens.colors;
export const R = { sm: 8, md: 12, lg: 18, xl: 24, full: 9999 };

export const cardShadow: ViewStyle = {
  shadowColor: "#21133F",
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.06,
  shadowRadius: 12,
  elevation: 2,
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FAF8FF" },
  container: { flex: 1, paddingHorizontal: 16 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { fontSize: 25, fontWeight: "800", color: C.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 14, color: C.textSecondary, lineHeight: 20 },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: C.text, letterSpacing: -0.2 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: R.lg,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    ...cardShadow,
  },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: C.text,
    backgroundColor: "#FFFFFF",
  },
  inputError: { borderColor: C.danger },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: C.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 6,
  },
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
        : variant === "outline"
          ? "#FFFFFF"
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
          borderColor: variant === "outline" ? C.border : "transparent",
          opacity: disabled ? 0.55 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !disabled && !loading ? 0.98 : 1 }],
        },
        variant === "primary" || variant === "orange" ? cardShadow : undefined,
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
      style={({ pressed }) => [
        {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: R.full,
          borderWidth: 1,
          borderColor: props.selected ? C.primaryPurple : C.border,
          backgroundColor: props.selected ? C.primaryPurple : "#FFFFFF",
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        props.style,
      ]}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: "700",
          color: props.selected ? "#FFFFFF" : C.textSecondary,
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
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 20,
          backgroundColor: C.lavender,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 14,
        }}
      >
        <Inbox size={26} color={C.primaryPurple} />
      </View>
      <Text style={{ fontSize: 18, fontWeight: "800", color: C.text, textAlign: "center" }}>{props.title}</Text>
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
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 20,
          backgroundColor: "#FEE2E2",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 14,
        }}
      >
        <AlertCircle size={26} color={C.danger} />
      </View>
      <Text style={{ fontSize: 18, fontWeight: "800", color: C.text, textAlign: "center" }}>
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
      <Text style={{ marginTop: 12, color: C.textSecondary, fontSize: 14, fontWeight: "600" }}>Loading…</Text>
    </View>
  );
}

export function SectionHeader(props: { title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <Text style={styles.sectionTitle}>{props.title}</Text>
      {props.actionLabel && props.onAction ? (
        <Pressable
          onPress={props.onAction}
          style={({ pressed }) => ({
            backgroundColor: C.lavender,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 9999,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Text style={{ color: C.primaryPurple, fontWeight: "700", fontSize: 12 }}>{props.actionLabel} →</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export type { TextStyle, ViewStyle };
