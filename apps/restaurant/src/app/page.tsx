"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Flame,
  IndianRupee,
  Tag,
  TrendingUp,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { authedApi, errMsg, type MyRestaurantStatus } from "@/lib/api";
import { pickRestaurantId } from "@/lib/orders";
import { inr, isToday, todayISO } from "@/lib/format";
import { buildPrepMap, type PartnerOrder, type PrepMap } from "@/lib/orderTiming";
import OrderCard from "@/components/OrderCard";
import StatsHeader from "@/components/StatsHeader";
import { Badge, Card, Empty, ErrorBox, Select, Spinner } from "@/components/ui";
import FssaiRenewalForm from "@/components/FssaiRenewalForm";

type AnalyticsSummary = {
  total_orders?: number;
  paid_orders?: number;
  revenue_paise?: number;
  avg_order_value_paise?: number;
  cancellations?: number;
  popular_items?: { item_name: string; quantity: number; sales_paise: number }[];
  daily_sales?: { date: string; orders: number; sales_paise: number }[];
};

export default function DashboardPage() {
  const [restaurants, setRestaurants] = useState<{ id: string; name: string }[]>([]);
  const [statuses, setStatuses] = useState<MyRestaurantStatus[]>([]);
  const [rid, setRid] = useState("");
  const [orders, setOrders] = useState<PartnerOrder[]>([]);
  const [prepMap, setPrepMap] = useState<PrepMap>(new Map());
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [offers, setOffers] = useState<{ code: string; discount_type: string; discount_value: number }[]>([]);
  const [avgPrep, setAvgPrep] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError("");
    try {
      const [os, an, cp, menu] = await Promise.allSettled([
        authedApi().listOrders({ restaurant_id: id }),
        authedApi().restaurantAnalytics(id),
        authedApi().listCoupons(id),
        authedApi().getRestaurantMenu(id),
      ]);
      if (os.status === "fulfilled") setOrders(os.value as PartnerOrder[]);
      else setError(errMsg(os.reason));
      if (an.status === "fulfilled") setAnalytics(an.value as AnalyticsSummary);
      if (cp.status === "fulfilled") setOffers(cp.value.filter((c) => c.is_active));
      if (menu.status === "fulfilled") {
        const all = [...(menu.value.categories ?? []).flatMap((c) => c.items), ...(menu.value.uncategorised ?? [])];
        const preps = all.map((i) => i.prep_time_minutes ?? i.prep_minutes ?? 0).filter((n) => n > 0);
        setAvgPrep(preps.length ? Math.round(preps.reduce((a, b) => a + b, 0) / preps.length) : null);
        setPrepMap(buildPrepMap(menu.value as never).prepMap);
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    authedApi()
      .getMyScope()
      .then((sr) => {
        const mine = (sr.my_restaurants ?? []).map((r) => ({ id: String(r.id), name: r.name }));
        setStatuses(sr.my_restaurants ?? []);
        if (mine.length) {
          setRestaurants(mine);
          const id = pickRestaurantId(mine);
          setRid(id);
          if (id) {
            localStorage.setItem("nahiq_restaurant_id", id);
            localStorage.setItem("nahiq_restaurant_name", mine.find((r) => r.id === id)?.name ?? "");
            void load(id);
          } else setLoading(false);
        } else {
          authedApi()
            .listRestaurants()
            .then((list) => {
              setRestaurants(list);
              const id = pickRestaurantId(list);
              setRid(id);
              if (id) {
                localStorage.setItem("nahiq_restaurant_id", id);
                localStorage.setItem("nahiq_restaurant_name", list.find((r) => r.id === id)?.name ?? "");
                void load(id);
              } else setLoading(false);
            })
            .catch((e) => {
              setError(errMsg(e));
              setLoading(false);
            });
        }
      })
      .catch((e) => {
        setError(errMsg(e));
        setLoading(false);
      });
  }, [load]);

  const today = orders.filter((o) => isToday(o.created_at));
  const count = (s: string) => today.filter((o) => o.status === s).length;
  const popular = new Map<string, number>();
  today.forEach((o) =>
    (o.items ?? []).forEach((it) => {
      const label = it.name ?? it.item_name;
      if (label) popular.set(label, (popular.get(label) ?? 0) + it.quantity);
    })
  );
  const topItems = [...popular.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const activeRestName = restaurants.find((r) => r.id === rid)?.name ?? "Your Kitchen";
  const pendingCount = count("PENDING_ACCEPTANCE");

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      {/* Hero header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-line/90 bg-white p-5 shadow-[0_1px_2px_rgba(33,19,63,0.04),0_8px_24px_-14px_rgba(53,16,120,0.12)] sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary">
              Live Kitchen Overview
            </span>
            <span className="text-xs font-semibold text-muted">{todayISO()}</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">{activeRestName}</h1>
          <p className="mt-1 text-sm text-muted">
            {pendingCount > 0
              ? `${pendingCount} order${pendingCount === 1 ? "" : "s"} waiting for acceptance right now.`
              : "All incoming orders are up to date."}
          </p>
        </div>
        <div className="flex flex-col gap-2.5 sm:items-end">
          {restaurants.length > 1 && (
            <div className="w-full sm:w-64">
              <Select
                value={rid}
                onValueChange={(v) => {
                  setRid(v);
                  localStorage.setItem("nahiq_restaurant_id", v);
                  localStorage.setItem("nahiq_restaurant_name", restaurants.find((r) => r.id === v)?.name ?? "");
                  void load(v);
                }}
                options={restaurants.map((r) => ({ value: r.id, label: r.name }))}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Link
              href="/orders"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-royal"
            >
              <ClipboardList size={14} /> Manage Orders <ArrowRight size={13} />
            </Link>
            <Link
              href="/kds"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-ink transition hover:border-royal/40 hover:bg-lavender/50"
            >
              <ChefHat size={14} /> Open KDS
            </Link>
            <Link
              href="/earnings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-ink transition hover:border-royal/40 hover:bg-lavender/50"
            >
              <IndianRupee size={14} /> Earnings
            </Link>
            <Link
              href="/menu"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-ink transition hover:border-royal/40 hover:bg-lavender/50"
            >
              <UtensilsCrossed size={14} /> Menu
            </Link>
          </div>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      {!rid && !error && (
        <Empty
          title="No restaurant linked yet"
          hint="Pick a restaurant above, or finish onboarding — then this dashboard fills in from the live API."
        />
      )}

      {rid && (
        <>
          {(() => {
            const st = statuses.find((s) => String(s.id) === rid);
            return st && st.fssai_status !== "valid" ? (
              <FssaiRenewalForm restaurantId={rid} currentExpiry={st.fssai_valid_until} />
            ) : null;
          })()}

          {/* Stats header */}
          <StatsHeader orders={orders} avgPrepMinutes={avgPrep} />

          {pendingCount > 0 && (
            <Link
              href="/orders?tab=new"
              className="flex items-center justify-between gap-3 rounded-[18px] border border-red-200 bg-red-50 px-4 py-3.5 transition-colors hover:bg-red-100/70"
            >
              <span className="flex items-center gap-2.5 text-sm font-extrabold text-red-800">
                <span className="animate-live-dot h-2.5 w-2.5 shrink-0 rounded-full bg-red-600" />
                {pendingCount} new order{pendingCount === 1 ? "" : "s"} waiting for acceptance
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm font-extrabold text-red-700">
                Review <ArrowRight size={15} />
              </span>
            </Link>
          )}

          {/* Live orders preview */}
          {(() => {
            const live = orders
              .filter((o) => ["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY"].includes(o.status))
              .sort((a, b) =>
                (a.status === "PENDING_ACCEPTANCE" ? 0 : 1) - (b.status === "PENDING_ACCEPTANCE" ? 0 : 1) ||
                a.created_at.localeCompare(b.created_at)
              )
              .slice(0, 3);
            if (!live.length) return null;
            return (
              <section aria-label="Live orders">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
                    <Flame size={17} className="text-accent" /> Live orders
                  </h2>
                  <Link href="/orders" className="text-xs font-extrabold text-royal hover:underline">
                    Open orders board →
                  </Link>
                </div>
                <div className="grid items-start gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                  {live.map((o) => (
                    <OrderCard
                      key={o.id}
                      order={o}
                      prepMap={prepMap}
                      avgPrepMinutes={avgPrep}
                      onChanged={() => rid && void load(rid)}
                    />
                  ))}
                </div>
              </section>
            );
          })()}

          {/* Pipeline strip */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <h2 className="text-sm font-extrabold text-ink">Today&apos;s order pipeline</h2>
              <Link href="/orders" className="text-xs font-bold text-royal hover:underline">
                View all orders →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {[
                { label: "New", val: count("PENDING_ACCEPTANCE"), tab: "new", cls: "bg-amber-50 border-amber-200/70 text-amber-900" },
                { label: "Preparing", val: count("ACCEPTED") + count("PREPARING"), tab: "preparing", cls: "bg-violet-50 border-violet-200/70 text-violet-900" },
                { label: "Ready", val: count("READY"), tab: "ready", cls: "bg-emerald-50 border-emerald-200/70 text-emerald-900" },
                { label: "Collected", val: count("COLLECTED"), tab: "completed", cls: "bg-green-50 border-green-200/70 text-green-900" },
                { label: "Cancelled", val: count("CANCELLED") + count("REJECTED"), tab: "completed", cls: "bg-red-50 border-red-200/70 text-red-900" },
              ].map((s) => (
                <Link key={s.label} href={`/orders?tab=${s.tab}`} className={`rounded-xl border px-3.5 py-2.5 transition-transform duration-150 hover:-translate-y-0.5 ${s.cls}`}>
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">{s.label}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums">{s.val}</p>
                </Link>
              ))}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Popular items */}
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink">Popular items</h2>
                <span className="text-xs font-semibold text-muted">
                  {topItems.length ? "Today" : "All time"}
                </span>
              </div>
              {topItems.length ? (
                <ul className="mt-4 divide-y divide-line/60">
                  {topItems.map(([n, q], idx) => (
                    <li key={n} className="flex items-center justify-between py-2.5 text-sm">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-lavender text-xs font-extrabold text-primary">
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-ink">{n}</span>
                      </div>
                      <span className="font-extrabold text-ink tabular-nums">{q} sold</span>
                    </li>
                  ))}
                </ul>
              ) : (analytics?.popular_items ?? []).length > 0 ? (
                <ul className="mt-4 divide-y divide-line/60">
                  {(analytics?.popular_items ?? []).map((it, idx) => (
                    <li key={it.item_name} className="flex items-center justify-between py-2.5 text-sm">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-lavender text-xs font-extrabold text-primary">
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-ink">{it.item_name}</span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="font-extrabold text-ink">{it.quantity} sold</span>
                        <span className="ml-2 text-xs text-muted">{inr(it.sales_paise)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">No item sales recorded yet.</p>
              )}
            </Card>

            {/* Recent transactions */}
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink">Recent transactions</h2>
                <Link href="/orders" className="text-xs font-bold text-royal hover:underline">
                  All orders →
                </Link>
              </div>
              {today.length ? (
                <ul className="mt-4 divide-y divide-line/60">
                  {[...today]
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))
                    .slice(0, 6)
                    .map((o) => (
                      <li key={o.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-ink">#{o.order_number ?? o.id}</span>
                          <Badge status={o.status} />
                        </div>
                        <div className="flex items-center gap-2 tabular-nums">
                          <span className="font-extrabold text-ink">{inr(o.total_paise)}</span>
                          <Badge status={o.payment_status} />
                        </div>
                      </li>
                    ))}
                </ul>
              ) : orders.length ? (
                <ul className="mt-4 divide-y divide-line/60">
                  {[...orders]
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))
                    .slice(0, 5)
                    .map((o) => (
                      <li key={o.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-ink">#{o.order_number ?? o.id}</span>
                          <Badge status={o.status} />
                        </div>
                        <div className="flex items-center gap-2 tabular-nums">
                          <span className="font-extrabold text-ink">{inr(o.total_paise)}</span>
                          <Badge status={o.payment_status} />
                        </div>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">No orders placed yet.</p>
              )}
              {offers.length > 0 && (
                <div className="mt-4 border-t border-line pt-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted">
                      <Tag size={13} className="text-accent" /> Active coupons
                    </h3>
                    <Link href="/offers" className="text-xs font-bold text-royal hover:underline">
                      Manage →
                    </Link>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {offers.slice(0, 4).map((o) => (
                      <span
                        key={o.code}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-1 text-xs font-bold text-ink"
                      >
                        <span className="text-accent">{o.code}</span>
                        <span className="text-muted">·</span>
                        <span>{o.discount_type === "percent" ? `${o.discount_value}% off` : `${inr(o.discount_value)} off`}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* All-time store summary (replaces raw JSON dump) */}
          {analytics && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-lavender text-primary">
                    <TrendingUp size={16} />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-ink">Store lifetime performance</h2>
                    <p className="text-xs text-muted">Aggregated across all orders for this restaurant</p>
                  </div>
                </div>
                <Link href="/analytics" className="text-xs font-bold text-royal hover:underline">
                  Full analytics →
                </Link>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-line/80 bg-[var(--color-surface)] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Total orders</p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">{analytics.total_orders ?? 0}</p>
                </div>
                <div className="rounded-xl border border-line/80 bg-[var(--color-surface)] p-3.5">
                  <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                    <CheckCircle2 size={12} className="text-emerald-600" /> Paid orders
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">{analytics.paid_orders ?? 0}</p>
                </div>
                <div className="rounded-xl border border-line/80 bg-[var(--color-surface)] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Paid revenue</p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">
                    {inr(analytics.revenue_paise ?? 0)}
                  </p>
                </div>
                <div className="rounded-xl border border-line/80 bg-[var(--color-surface)] p-3.5">
                  <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                    <XCircle size={12} className="text-red-500" /> Cancellations
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">{analytics.cancellations ?? 0}</p>
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
