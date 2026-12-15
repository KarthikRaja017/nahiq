import React from "react";
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from "react-native";
import { fontFamilyForWeight } from "../theme/fonts";

/**
 * App-wide Text/TextInput. Every screen imports these instead of the
 * react-native ones so all text renders in Manrope: the style's
 * fontWeight selects the matching loaded Manrope family (React Native
 * treats each weight as a separate family, so fontWeight itself is
 * dropped to avoid synthetic/fallback bolding). An explicit fontFamily
 * in a style is respected. Font config lives in src/theme/fonts.ts.
 */
function withManrope(style: TextProps["style"]): TextStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const { fontWeight, fontFamily, ...rest } = flat;
  return { ...rest, fontFamily: fontFamily ?? fontFamilyForWeight(fontWeight) };
}

export function Text({ style, ...props }: TextProps) {
  return <RNText {...props} style={withManrope(style)} />;
}

export function TextInput({ style, ...props }: TextInputProps) {
  return <RNTextInput {...props} style={withManrope(style)} />;
}
