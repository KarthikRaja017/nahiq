"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { authedApi, errMsg, roleLabel, type AnalyticsOverview, type MyScope, type ScopedRestaurant } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Spinner, Stat, Table } from "@/components/ui";

type Tab = "overview" | "city" | "area" | "restaurant";

function csv(rows: Record<string, unknown>[], filename: string) {
  if (!rows.length) return;
  const head = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const text = [head.join(","), ...rows.map(r => head.map(h => esc(r[h])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [mine, setMine] = useState<ScopedRestaurant[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [start, setStart] = useState(""); const [end, setEnd] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (start) params.start_date = start;
      if (end) params.end_date = end;
      const [a, m] = await Promise.all([authedApi().analyticsOverview(params), authedApi().myRestaurants()]);
      setData(a); setMine(m); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [start, end]);
  useEffect(() => { void load(); }, [load]);
  const scope: MyScope | undefined = data?.scope;
  const name = (id: number) => mine.find(r => r.id === id)?.name ?? `#${id}`;
  const byRest = data?.by_restaurant ?? [];
  const byArea = data?.by_area ?? [];
  const byCity = data?.by_city ?? [];
  const daily = data?.daily_series ?? [];
  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" }, { id: "city", label: "By City" },
    { id: "area", label: "By Area" }, { id: "restaurant", label: "By Restaurant" },
  ];
  const exportRows = useMemo(() => {
    if (tab === "city") return byCity.map(r => ({ city: r.city, total_orders: r.total_orders, paid_orders: r.paid_orders, revenue_paise: r.revenue_paise, avg_order_value_paise: r.avg_order_value_paise, cancellations: r.cancellations }));
    if (tab === "area") return byArea.map(r => ({ city: r.city, area: r.area, total_orders: r.total_orders, paid_orders: r.paid_orders, revenue_paise: r.revenue_paise, avg_order_value_paise: r.avg_order_value_paise, cancellations: r.cancellations }));
    if (tab === "restaurant") return byRest.map(r => ({ name: r.name, city: r.city, area: r.area, total_orders: r.total_orders, paid_orders: r.paid_orders, revenue_paise: r.revenue_paise, avg_order_value_paise: r.avg_order_value_paise, cancellations: r.cancellations, completion_rate: r.completion_rate, repeat_customers: r.repeat_customers }));
    return daily.map(r => ({ date: r.date, orders: r.orders, revenue_paise: r.revenue_paise }));
  }, [tab, byCity, byArea, byRest, daily]);

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Analytics</h1>
      {scope && <p className="rounded-xl bg-lavender px-3 py-2 text-sm text-muted">Scoped to you as <b>{roleLabel(scope.role)}</b>{scope.city_name ? ` · ${scope.city_name}` : ""} — GET /analytics/overview. A KAM sees only their mapped restaurants; a City Manager only their city.</p>}
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <div className="flex flex-wrap items-end gap-3">
        <div><Label>From</Label><Input type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
        <div><Label>To</Label><Input type="date" value={end} onChange={e => setEnd(e.target.value)} /></div>
        <Button variant="outline" onClick={() => { setStart(""); setEnd(""); }}>Clear range</Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`cursor-pointer rounded-full px-3 py-1.5 text-sm font-bold ${tab === t.id ? "bg-primary text-white" : "bg-lavender text-primary"}`}>{t.label}</button>
        ))}
        <Button className="ml-auto" variant="outline" onClick={() => csv(exportRows, `nahiq-analytics-${tab}.csv`)}>Export CSV</Button>
      </div>
      {data ? (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="Total orders" value={String(data.total_orders)} />
          <Stat label="Total revenue (paid)" value={inr(data.total_revenue_paise)} />
          <Stat label="Cancellations" value={String(data.total_cancellations)} />
        </div>
        {tab === "overview" && (daily.length ? (
          <Card className="p-2"><Table head={["Date", "Orders", "Revenue"]}>
            {daily.map(d => (<tr key={d.date} className="border-b border-line">
              <td className="px-3 py-2">{d.date}</td><td className="px-3 py-2">{d.orders}</td><td className="px-3 py-2">{inr(d.revenue_paise)}</td></tr>))}
          </Table></Card>
        ) : <Empty title="No daily data" hint="Pick a date range — the daily series defaults to the last 30 days." />)}
        {tab === "city" && (byCity.length ? (
          <Card className="p-2"><Table head={["City", "Orders", "Paid", "Revenue", "Avg order", "Cancellations"]}>
            {byCity.map(r => (<tr key={r.city ?? "?"} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{r.city ?? "—"}</td><td className="px-3 py-2">{r.total_orders}</td><td className="px-3 py-2">{r.paid_orders}</td><td className="px-3 py-2">{inr(r.revenue_paise)}</td><td className="px-3 py-2">{inr(r.avg_order_value_paise)}</td><td className="px-3 py-2">{r.cancellations}</td></tr>))}
          </Table></Card>
        ) : <Empty title="No city data" hint="Nothing in your scope has orders yet." />)}
        {tab === "area" && (byArea.length ? (
          <Card className="p-2"><Table head={["City", "Area", "Orders", "Paid", "Revenue", "Avg order", "Cancellations"]}>
            {byArea.map(r => (<tr key={`${r.city}-${r.area}`} className="border-b border-line">
              <td className="px-3 py-2">{r.city ?? "—"}</td><td className="px-3 py-2 font-semibold">{r.area ?? "—"}</td><td className="px-3 py-2">{r.total_orders}</td><td className="px-3 py-2">{r.paid_orders}</td><td className="px-3 py-2">{inr(r.revenue_paise)}</td><td className="px-3 py-2">{inr(r.avg_order_value_paise)}</td><td className="px-3 py-2">{r.cancellations}</td></tr>))}
          </Table></Card>
        ) : <Empty title="No area data" hint="Nothing in your scope has orders yet." />)}
        {tab === "restaurant" && (byRest.length ? (
          <Card className="p-2"><Table head={["Restaurant", "City", "Orders", "Paid", "Revenue", "Avg order", "Cancellations", "Completion", "Repeat customers"]}>
            {byRest.map(r => (<tr key={r.restaurant_id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{r.name}</td><td className="px-3 py-2">{r.city ?? "—"}</td><td className="px-3 py-2">{r.total_orders}</td><td className="px-3 py-2">{r.paid_orders}</td><td className="px-3 py-2">{inr(r.revenue_paise)}</td><td className="px-3 py-2">{inr(r.avg_order_value_paise)}</td><td className="px-3 py-2">{r.cancellations}</td><td className="px-3 py-2">{Math.round(r.completion_rate * 100)}%</td><td className="px-3 py-2">{r.repeat_customers}</td></tr>))}
          </Table></Card>
        ) : <Empty title="No restaurants in scope" hint="Nothing in your scope has analytics yet." />)}
        {tab === "restaurant" && data.restaurants.length > 0 && (
          <Card className="p-4"><h2 className="font-extrabold">Popular items (all time)</h2>
            {data.restaurants.map(r => r.popular_items.length ? (
              <p key={r.restaurant_id} className="mt-2 text-sm"><b>{name(r.restaurant_id)}:</b> {r.popular_items.map(p => `${p.item_name} ×${p.quantity}`).join(", ")}</p>
            ) : null)}
          </Card>
        )}
      </>) : !error && <p className="text-sm text-muted">No analytics data returned.</p>}
    </div>
  );
}
