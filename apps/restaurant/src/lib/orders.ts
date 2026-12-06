import type { OrderStatus } from "@/lib/api";

/** Transitions the backend state machine allows (from the contract). UI only offers these. */
export const ALLOWED: Record<OrderStatus, { status: OrderStatus; label: string; variant?: "primary" | "outline" | "danger" | "orange" }[]> = {
  PENDING_ACCEPTANCE: [
    { status: "ACCEPTED", label: "Accept", variant: "primary" },
    { status: "REJECTED", label: "Reject", variant: "danger" },
  ],
  ACCEPTED: [
    { status: "PREPARING", label: "Start preparing", variant: "primary" },
    { status: "CANCELLED", label: "Cancel", variant: "danger" },
  ],
  PREPARING: [
    { status: "READY", label: "Mark ready", variant: "orange" },
    { status: "CANCELLED", label: "Cancel", variant: "danger" },
  ],
  // READY -> COLLECTED is NOT offered here: the backend only allows it via
  // pickup verification (OTP or QR pass) — see order_service.transition_status.
  READY: [],
  COLLECTED: [], REJECTED: [], CANCELLED: [], REFUND_PENDING: [], REFUNDED: [],
};
export function restaurantId(): string {
  if (typeof window === "undefined") return "";
  return process.env.NEXT_PUBLIC_DEMO_RESTAURANT_ID || localStorage.getItem("nahiq_restaurant_id") || "";
}
export function pickRestaurantId(list: { id: string; name: string }[]): string {
  const env = process.env.NEXT_PUBLIC_DEMO_RESTAURANT_ID;
  if (env && (!list.length || list.some(r => String(r.id) === String(env)))) return env;
  const stored = typeof window !== "undefined" ? localStorage.getItem("nahiq_restaurant_id") : null;
  if (stored && list.some(r => String(r.id) === String(stored))) return stored;
  return list[0]?.id ?? "";
}
