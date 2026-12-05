"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { authedApi, errMsg, type Order } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Card, Empty, ErrorBox, Spinner, Stat } from "@/components/ui";

export default function AnalyticsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const rid = restaurantId();
  useEffect(() => {
    if (!rid) { setLoading(false); return; }
    Promise.allSettled([authedApi().listOrders({ restaurant_id: rid }), authedApi().restaurantAnalytics(rid)]).then(([os, an]) => {
      if (os.status === "fulfilled") setOrders(os.value); else setError(errMsg(os.reason));
      if (an.status === "fulfilled") setAnalytics(an.value);
      setLoading(false);
    });
  }, [rid]);
  if (loading) return <Spinner />;
  if (!rid) return <Empty title="No restaurant selected" hint="Pick a restaurant on the dashboard first." />;
  // Graceful fallback: compute from the orders list when the analytics endpoint is unavailable.
  const byDay = new Map<string, { day: string; sales: number; orders: number }>();
  orders.forEach(o => {
    const d = o.created_at.slice(0, 10);
    const cur = byDay.get(d) ?? { day: d.slice(5), sales: 0, orders: 0 };
    cur.sales += o.total_paise / 100; cur.orders += 1; byDay.set(d, cur);
  });
  const daily = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  const popular = new Map<string, number>();
  orders.forEach(o => ((o as unknown as { items?: { name: string; quantity: number }[] }).items ?? []).forEach(it => popular.set(it.name, (popular.get(it.name) ?? 0) + it.quantity)));
  const topItems = [...popular.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, qty]) => ({ name: name.slice(0, 18), qty }));
  const paid = orders.filter(o => o.payment_status === "PAID");
  const cancelled = orders.filter(o => ["CANCELLED", "REJECTED"].includes(o.status)).length;
  const aov = orders.length ? orders.reduce((s, o) => s + o.total_paise, 0) / orders.length : 0;
  const chart = (data: unknown[], dataKey: string, color: string, xKey = "day") => (
    <ResponsiveContainer width="100%" height={220}><BarChart data={data as never[]}><CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" /><XAxis dataKey={xKey} fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v: unknown) => String(v)} /><Bar dataKey={dataKey} fill={color} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
  );
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Analytics</h1>
      {error && <ErrorBox message={error} />}
      {!analytics && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">Analytics endpoint unavailable — charts below are computed from the orders list.</p>}
      {analytics && <Card className="p-4"><h2 className="font-extrabold">Live analytics payload</h2><pre className="mt-2 overflow-x-auto text-xs">{JSON.stringify(analytics, null, 2)}</pre></Card>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total orders" value={String(orders.length)} />
        <Stat label="Avg order value" value={inr(Math.round(aov))} />
        <Stat label="Cancellations" value={String(cancelled)} sub={orders.length ? `${((cancelled / orders.length) * 100).toFixed(1)}% of orders` : undefined} />
        <Stat label="Paid orders" value={String(paid.length)} sub="Repeat rate is not derivable — orders carry no customer id yet" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4"><h2 className="mb-2 font-extrabold">Daily sales (₹)</h2>{daily.length ? chart(daily, "sales", "#5725C8") : <Empty title="No sales data yet" />}</Card>
        <Card className="p-4"><h2 className="mb-2 font-extrabold">Weekly order trend</h2>{daily.length ? (
          <ResponsiveContainer width="100%" height={220}><LineChart data={daily}><CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" /><XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Line type="monotone" dataKey="orders" stroke="#FF6A00" strokeWidth={2} /></LineChart></ResponsiveContainer>
        ) : <Empty title="No order trend yet" />}</Card>
        <Card className="p-4 lg:col-span-2"><h2 className="mb-2 font-extrabold">Popular items</h2>{topItems.length ? chart(topItems, "qty", "#FF6A00", "name") : <Empty title="No item data yet" hint="The orders payload does not include items yet, so popularity falls back to empty." />}</Card>
      </div>
    </div>
  );
}
