"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, IndianRupee, Landmark, ReceiptText, ShoppingBag } from "lucide-react";
import { authedApi, errMsg } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { fmtDate, fmtTime, inr, localDateISO, parseApiDate, todayISO } from "@/lib/format";
import type { PartnerOrder } from "@/lib/orderTiming";
import { Badge, Card, Empty, ErrorBox, Spinner, cn } from "@/components/ui";

type Period = "today" | "7d" | "30d" | "all";
const PERIODS: { key: Period; label: string; days: number | null }[] = [
  { key: "today", label: "Today", days: 1 },
  { key: "7d", label: "Last 7 days", days: 7 },
  { key: "30d", label: "Last 30 days", days: 30 },
  { key: "all", label: "All time", days: null },
];

/** An order counts as earned when the customer has actually paid for it
 *  (or collected it) — the same rule as the dashboard's revenue. */
const isEarned = (o: PartnerOrder) =>
  ["PAID", "AUTHORIZED"].includes(o.payment_status) || o.status === "COLLECTED";

export default function EarningsPage() {
  const [orders, setOrders] = useState<PartnerOrder[]>([]);
  const [period, setPeriod] = useState<Period>("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const rid = restaurantId();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await authedApi().listOrders(rid ? { restaurant_id: rid } : {});
      setOrders(list as PartnerOrder[]);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [rid]);

  useEffect(() => {
    void load();
  }, [load]);

  const earned = useMemo(() => orders.filter(isEarned), [orders]);

  const inPeriod = useMemo(() => {
    const days = PERIODS.find((p) => p.key === period)!.days;
    if (days == null) return earned;
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    return earned.filter((o) => parseApiDate(o.created_at).getTime() >= cutoff.getTime());
  }, [earned, period]);

  const totalPaise = inPeriod.reduce((s, o) => s + o.total_paise, 0);
  const gstPaise = inPeriod.reduce((s, o) => s + (o.gst_paise ?? 0), 0);
  const discountPaise = inPeriod.reduce((s, o) => s + (o.discount_paise ?? 0), 0);
  const refunded = orders.filter((o) => o.payment_status === "REFUNDED" || o.status === "REFUNDED");
  const weekCutoff = new Date();
  weekCutoff.setHours(0, 0, 0, 0);
  weekCutoff.setDate(weekCutoff.getDate() - 6);
  const weekPaise = earned
    .filter((o) => parseApiDate(o.created_at).getTime() >= weekCutoff.getTime())
    .reduce((s, o) => s + o.total_paise, 0);

  const byDay = useMemo(() => {
    const map = new Map<string, { orders: number; paise: number }>();
    for (const o of inPeriod) {
      const day = localDateISO(o.created_at);
      const cur = map.get(day) ?? { orders: 0, paise: 0 };
      cur.orders += 1;
      cur.paise += o.total_paise;
      map.set(day, cur);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14);
  }, [inPeriod]);
  const maxDayPaise = Math.max(1, ...byDay.map(([, v]) => v.paise));

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Earnings</h1>
          <p className="mt-0.5 text-xs font-semibold text-muted">
            Paid order totals from your live orders — before any fees or taxes are settled.
          </p>
        </div>
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex min-w-max gap-2" role="tablist" aria-label="Earnings period">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                role="tab"
                aria-selected={period === p.key}
                onClick={() => setPeriod(p.key)}
                className={cn(
                  "cursor-pointer rounded-full border px-4 py-2 text-sm font-extrabold transition-[background-color,color,border-color] duration-150",
                  period === p.key
                    ? "border-primary bg-primary text-white shadow-[0_6px_16px_-8px_rgba(53,16,120,0.7)]"
                    : "border-line bg-white text-muted hover:border-royal/40 hover:text-ink"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      {/* Hero total */}
      <div className="overflow-hidden rounded-[20px] bg-gradient-to-br from-primary via-royal to-bright p-5 text-white shadow-[0_18px_36px_-18px_rgba(53,16,120,0.65)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-white/70">
              <IndianRupee size={13} /> {PERIODS.find((p) => p.key === period)!.label} earnings
            </p>
            <p className="mt-2 text-4xl font-extrabold leading-none tracking-tight tabular-nums sm:text-5xl">
              {inr(totalPaise)}
            </p>
            <p className="mt-2 text-sm font-semibold text-white/80">
              {inPeriod.length} paid order{inPeriod.length === 1 ? "" : "s"}
              {inPeriod.length > 0 && ` · avg ${inr(Math.round(totalPaise / inPeriod.length))} per order`}
            </p>
          </div>
          <div className="rounded-2xl bg-white/12 px-4 py-3 ring-1 ring-inset ring-white/20">
            <p className="text-[10.5px] font-extrabold uppercase tracking-widest text-white/70">Last 7 days</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums">{inr(weekPaise)}</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-white/15 pt-4 text-sm">
          <div>
            <p className="text-[10.5px] font-extrabold uppercase tracking-widest text-white/65">GST collected</p>
            <p className="mt-1 font-extrabold tabular-nums">{inr(gstPaise)}</p>
          </div>
          <div>
            <p className="text-[10.5px] font-extrabold uppercase tracking-widest text-white/65">Discounts given</p>
            <p className="mt-1 font-extrabold tabular-nums">{inr(discountPaise)}</p>
          </div>
          <div>
            <p className="text-[10.5px] font-extrabold uppercase tracking-widest text-white/65">Refunded orders</p>
            <p className="mt-1 font-extrabold tabular-nums">{refunded.length}</p>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* Daily breakdown */}
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <CalendarDays size={17} className="text-royal" /> Daily breakdown
          </h2>
          {byDay.length ? (
            <ul className="mt-4 space-y-3">
              {byDay.map(([day, v]) => (
                <li key={day}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-bold text-ink">
                      {day === todayISO() ? "Today" : fmtDate(`${day}T12:00:00Z`)}
                      <span className="ml-2 text-xs font-semibold text-muted">
                        {v.orders} order{v.orders === 1 ? "" : "s"}
                      </span>
                    </span>
                    <span className="font-extrabold tabular-nums text-ink">{inr(v.paise)}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-lavender">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-royal to-accent transition-[width] duration-500"
                      style={{ width: `${Math.max(3, (v.paise / maxDayPaise) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">
              No paid orders in this period yet. Earnings appear here as soon as customers pay.
            </p>
          )}
        </Card>

        <div className="space-y-4">
          {/* Settlements: no payout API exists yet — say so plainly. */}
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-extrabold">
              <Landmark size={17} className="text-royal" /> Settlements &amp; payouts
            </h2>
            <div className="mt-3 rounded-xl border border-dashed border-line bg-[var(--color-surface)] px-4 py-5 text-center">
              <p className="text-sm font-extrabold text-ink">No settlements yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted">
                Bank payouts are not live on NahiQ yet, so there is no settlement history to show.
                The totals on this page are your real paid-order amounts; once payouts launch, each
                settlement will be listed here with its bank reference.
              </p>
            </div>
            <Link
              href="/payments"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-extrabold text-royal hover:underline"
            >
              Subscription &amp; GST invoices <ArrowRight size={14} />
            </Link>
          </Card>

          {/* Recent paid orders */}
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-extrabold">
              <ReceiptText size={17} className="text-royal" /> Recent paid orders
            </h2>
            {inPeriod.length ? (
              <ul className="mt-3 divide-y divide-line/60">
                {[...inPeriod]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at))
                  .slice(0, 8)
                  .map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="font-extrabold text-ink">
                          #{o.order_number ?? o.id}
                          <span className="ml-2 text-xs font-semibold text-muted">
                            {fmtDate(o.created_at)} · {fmtTime(o.created_at)}
                          </span>
                        </p>
                        <p className="truncate text-xs text-muted">
                          {(o.items ?? []).map((i) => `${i.quantity}× ${i.name ?? i.item_name ?? "Item"}`).join(", ") ||
                            "Items unavailable"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge status={o.payment_status}>{o.payment_status}</Badge>
                        <span className="font-extrabold tabular-nums text-ink">{inr(o.total_paise)}</span>
                      </div>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                <ShoppingBag size={15} /> Nothing paid in this period yet.
              </p>
            )}
          </Card>
        </div>
      </div>

      {!earned.length && !error && (
        <Empty
          title="No earnings recorded yet"
          hint="When customers place and pay for pickup orders, their totals build up here day by day."
        />
      )}
    </div>
  );
}
