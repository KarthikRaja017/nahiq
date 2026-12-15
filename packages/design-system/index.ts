/**
 * NahiQ design system — single source of truth for brand tokens.
 * Web apps import the `tokens` object and/or `nahiq.css` (CSS variables).
 * The Expo app reads the same values from `tokens`.
 */
export const tokens = {
  colors: {
    primaryPurple: "#351078",
    royalPurple: "#5725C8",
    brightPurple: "#792EFF",
    orange: "#FF6A00",
    lightOrange: "#FF914D",
    lavender: "#F3EEFF",
    lightLavender: "#E9DFFF",
    white: "#FFFFFF",
    text: "#21133F",
    textSecondary: "#665B79",
    border: "#E7DFF5",
    success: "#15803D",
    warning: "#B45309",
    danger: "#DC2626",
  },
  // Manrope everywhere (licensed match for the requested Okra look; Okra is
  // proprietary). Each app loads it in one place — see its fonts config.
  fontFamily: {
    display: ["Manrope", "system-ui", "sans-serif"],
    body: ["Manrope", "system-ui", "sans-serif"],
  },
  fontWeight: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    extrabold: 800,
  },
  radius: { sm: "8px", md: "12px", lg: "16px", xl: "24px", full: "9999px" },
  shadows: {
    card: "0 1px 2px rgba(33,19,63,0.06), 0 8px 24px rgba(33,19,63,0.08)",
    lift: "0 2px 4px rgba(33,19,63,0.08), 0 16px 32px rgba(33,19,63,0.12)",
  },
} as const;

export type NahiqColor = keyof typeof tokens.colors;

/** Order status → display label + colour key, shared by all apps. */
export const orderStatusMeta: Record<string, { label: string; color: string }> = {
  PENDING_ACCEPTANCE: { label: "Pending acceptance", color: "#B45309" },
  ACCEPTED: { label: "Accepted", color: "#5725C8" },
  PREPARING: { label: "Preparing", color: "#792EFF" },
  READY: { label: "Ready for pickup", color: "#15803D" },
  COLLECTED: { label: "Collected", color: "#15803D" },
  REJECTED: { label: "Rejected", color: "#DC2626" },
  CANCELLED: { label: "Cancelled", color: "#665B79" },
  REFUND_PENDING: { label: "Refund pending", color: "#B45309" },
  REFUNDED: { label: "Refunded", color: "#665B79" },
};

export const paymentStatusMeta: Record<string, { label: string; color: string }> = {
  PENDING: { label: "Pending", color: "#B45309" },
  AUTHORIZED: { label: "Authorized", color: "#5725C8" },
  PAID: { label: "Paid", color: "#15803D" },
  FAILED: { label: "Failed", color: "#DC2626" },
  REFUND_PENDING: { label: "Refund pending", color: "#B45309" },
  PARTIALLY_REFUNDED: { label: "Partially refunded", color: "#B45309" },
  REFUNDED: { label: "Refunded", color: "#665B79" },
};

export const currency = (paise: number): string =>
  `₹${(paise / 100).toFixed(2)}`;
