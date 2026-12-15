import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";

/**
 * Single font swap point for the mobile app.
 * Manrope is the licensed match for the requested Okra look (Okra is
 * Zomato's proprietary typeface and is not licensed for NahiQ). If licensed
 * Okra files are ever obtained, replace the imports/assets/family names
 * here — `src/components/typography.tsx` and the root layout read only
 * from this module, so nothing else needs to change.
 *
 * React Native loads each weight as its own family, so `fontWeight` in a
 * style is mapped to the matching family by the typography wrappers.
 */
export const fontAssets = {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
};

export const fonts = {
  regular: "Manrope_400Regular",
  medium: "Manrope_500Medium",
  semibold: "Manrope_600SemiBold",
  bold: "Manrope_700Bold",
  extrabold: "Manrope_800ExtraBold",
} as const;

/** Map a style's fontWeight to the loaded Manrope family for that weight. */
export function fontFamilyForWeight(weight?: string | number): string {
  switch (String(weight ?? "400")) {
    case "500":
      return fonts.medium;
    case "600":
      return fonts.semibold;
    case "700":
    case "bold":
      return fonts.bold;
    case "800":
    case "900":
      return fonts.extrabold;
    default:
      return fonts.regular;
  }
}
