import type { Order } from "@/lib/api";
import { parseApiDate } from "@/lib/format";

/** Order as the backend actually serialises it (serializers.order_out):
 *  updated_at moves on every status transition, so for an order in
 *  PREPARING it is when preparation started. No customer name and no
 *  promised-ready timestamp exist in the payload yet. */
export type PartnerOrder = Order & {
  updated_at?: string | null;
  source?: string | null;
  rejection_reason?: string | null;
  cancellation_reason?: string | null;
};

/** menu_item_id -> prep_time_minutes, from the restaurant's real menu. */
export type PrepMap = Map<string, number>;

export function buildPrepMap(
  menu: { categories?: { items?: unknown[] }[]; uncategorised?: unknown[] } | null | undefined
): { prepMap: PrepMap; avgPrepMinutes: number | null } {
  const prepMap: PrepMap = new Map();
  const all = [
    ...((menu?.categories ?? []).flatMap((c) => c.items ?? []) as Record<string, unknown>[]),
    ...((menu?.uncategorised ?? []) as Record<string, unknown>[]),
  ];
  const preps: number[] = [];
  for (const it of all) {
    const mins = Number(it.prep_time_minutes ?? it.prep_minutes ?? 0);
    if (mins > 0) {
      prepMap.set(String(it.id), mins);
      preps.push(mins);
    }
  }
  return {
    prepMap,
    avgPrepMinutes: preps.length ? Math.round(preps.reduce((a, b) => a + b, 0) / preps.length) : null,
  };
}

/** Expected preparation time for an order: the longest item prep on the
 *  ticket (dishes cook in parallel), falling back to the menu average.
 *  Null when the menu carries no prep times at all — then no deadline is
 *  invented and the card shows elapsed time only. */
export function expectedPrepMinutes(
  order: PartnerOrder,
  prepMap: PrepMap,
  fallbackAvg: number | null
): number | null {
  const itemPreps = (order.items ?? [])
    .map((it) => prepMap.get(String(it.menu_item_id)))
    .filter((n): n is number => typeof n === "number" && n > 0);
  if (itemPreps.length) return Math.max(...itemPreps);
  return fallbackAvg;
}

/** When the current stage started. */
export function stageStartedAt(order: PartnerOrder): number {
  const iso =
    order.status === "PENDING_ACCEPTANCE" ? order.created_at : order.updated_at ?? order.created_at;
  return parseApiDate(iso).getTime();
}

export type OrderTiming = {
  /** Seconds in the current stage (waiting / preparing / ready-waiting). */
  elapsedSec: number;
  expectedMinutes: number | null;
  /** 0..1 progress against the expected prep time (preparing only). */
  progress: number | null;
  /** Past the expected prep time, or past a scheduled pickup time. */
  delayed: boolean;
  /** Within the last 20% of the expected prep time. */
  dueSoon: boolean;
  /** Seconds past the deadline when delayed. */
  overdueSec: number;
};

export function orderTiming(
  order: PartnerOrder,
  nowMs: number,
  prepMap: PrepMap,
  fallbackAvg: number | null
): OrderTiming {
  const started = stageStartedAt(order);
  const elapsedSec = Number.isNaN(started) ? 0 : Math.max(0, Math.floor((nowMs - started) / 1000));
  const expectedMinutes = expectedPrepMinutes(order, prepMap, fallbackAvg);
  const active = ["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING"].includes(order.status);

  let delayed = false;
  let overdueSec = 0;
  if (order.status === "PREPARING" && expectedMinutes != null && elapsedSec > expectedMinutes * 60) {
    delayed = true;
    overdueSec = elapsedSec - expectedMinutes * 60;
  }
  if (active && order.scheduled_pickup_at) {
    const pickupAt = parseApiDate(order.scheduled_pickup_at).getTime();
    if (!Number.isNaN(pickupAt) && nowMs > pickupAt) {
      delayed = true;
      overdueSec = Math.max(overdueSec, Math.floor((nowMs - pickupAt) / 1000));
    }
  }

  const progress =
    order.status === "PREPARING" && expectedMinutes
      ? Math.min(1, elapsedSec / (expectedMinutes * 60))
      : null;
  return {
    elapsedSec,
    expectedMinutes,
    progress,
    delayed,
    dueSoon: !delayed && progress != null && progress >= 0.8,
    overdueSec,
  };
}

/** mm:ss under an hour, h:mm:ss beyond — the animated counter format. */
export function formatElapsed(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export function formatOverdue(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  if (m < 1) return "just overdue";
  if (m < 60) return `${m} min late`;
  return `${Math.floor(m / 60)}h ${m % 60}m late`;
}
