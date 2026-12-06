"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { authedApi, errMsg, type GrowthAnalytics, type Order } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr, todayISO } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorBox,
  Select,
  Spinner,
  Stat,
  Table,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";

type RangeKey = "all" | "today" | "7d" | "30d";

type BackendAnalytics = {
  total_orders?: number;
  paid_orders?: number;
  revenue_paise?: number;
  avg_order_value_paise?: number;
  cancellations?: number;
  daily_sales?: { date: string; orders: number; sales_paise: number }[];
  popular_items?: { item_name: string; quantity: number; sales_paise: number }[];
};

const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

const STATUS_COLORS: Record<string, string> = {
  COLLECTED: "#16A34A",
  READY: "#10B981",
  PREPARING: "#792EFF",
  ACCEPTED: "#0EA5E9",
  PENDING_ACCEPTANCE: "#F59E0B",
  CANCELLED: "#EF4444",
  REJECTED: "#DC2626",
  REFUND_PENDING: "#F97316",
  REFUNDED: "#64748B",
};

const CHART_PALETTE = ["#5725C8", "#FF6A00", "#10B981", "#0EA5E9", "#F59E0B", "#EC4899"];

function cutoffIso(range: RangeKey): string | null {
  if (range === "all") return null;
  if (range === "today") return todayISO();
  const days = range === "7d" ? 6 : 29;
  const d = new Date(`${todayISO()}T00:00:00`);
  d.setDate(d.getDate() - days);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function AnalyticsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [analytics, setAnalytics] = useState<BackendAnalytics | null>(null);
  const [growth, setGrowth] = useState<GrowthAnalytics | null>(null);
  const [range, setRange] = useState<RangeKey>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const rid = restaurantId();

  const load = useCallback(async () => {
    if (!rid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [os, an, gr] = await Promise.allSettled([
      authedApi().listOrders({ restaurant_id: rid }),
      authedApi().restaurantAnalytics(rid),
      authedApi().growthAnalytics(rid),
    ]);
    if (os.status === "fulfilled") {
      setOrders(os.value);
      setError("");
    } else {
      setError(errMsg(os.reason));
    }
    if (an.status === "fulfilled") {
      setAnalytics(an.value as BackendAnalytics);
    }
    if (gr.status === "fulfilled") {
      setGrowth(gr.value);
    }
    setLoading(false);
  }, [rid]);

  const downloadCsv = useCallback(async () => {
    if (!rid) return;
    try {
      const text = await authedApi().getAnalyticsCsv(rid);
      const blob = new Blob([text], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nahiq-analytics-${rid}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [rid]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredOrders = useMemo(() => {
    const minDay = cutoffIso(range);
    if (!minDay) return orders;
    return orders.filter((o) => {
      const day = (o.created_at ?? "").slice(0, 10);
      return day >= minDay;
    });
  }, [orders, range]);

  const metrics = useMemo(() => {
    const totalOrders = filteredOrders.length;
    const paidOrders = filteredOrders.filter((o) => o.payment_status === "PAID");
    const collectedOrders = filteredOrders.filter((o) => o.status === "COLLECTED");
    const cancelledOrders = filteredOrders.filter((o) => ["CANCELLED", "REJECTED"].includes(o.status));
    const activeOrders = filteredOrders.filter((o) => !["CANCELLED", "REJECTED"].includes(o.status));

    const grossSalesPaise = activeOrders.reduce((s, o) => s + (o.total_paise || 0), 0);
    const paidRevenuePaise = paidOrders.reduce((s, o) => s + (o.total_paise || 0), 0);
    const subtotalPaise = activeOrders.reduce((s, o) => s + (o.subtotal_paise ?? o.total_paise ?? 0), 0);
    const gstPaise = activeOrders.reduce((s, o) => s + (o.gst_paise ?? 0), 0);
    const discountPaise = activeOrders.reduce((s, o) => s + (o.discount_paise ?? 0), 0);
    const aovPaise = activeOrders.length ? Math.round(grossSalesPaise / activeOrders.length) : 0;

    // Daily aggregation
    const dayMap = new Map<
      string,
      {
        isoDate: string;
        day: string;
        sales: number;
        salesPaise: number;
        orders: number;
        paid: number;
        cancelled: number;
      }
    >();
    for (const o of filteredOrders) {
      const isoDate = (o.created_at ?? "").slice(0, 10);
      if (!isoDate) continue;
      const cur = dayMap.get(isoDate) ?? {
        isoDate,
        day: isoDate.slice(5),
        sales: 0,
        salesPaise: 0,
        orders: 0,
        paid: 0,
        cancelled: 0,
      };
      cur.orders += 1;
      if (o.payment_status === "PAID") cur.paid += 1;
      if (["CANCELLED", "REJECTED"].includes(o.status)) {
        cur.cancelled += 1;
      } else {
        cur.salesPaise += o.total_paise || 0;
        cur.sales = Math.round(cur.salesPaise / 100);
      }
      dayMap.set(isoDate, cur);
    }
    const daily = [...dayMap.values()].sort((a, b) => a.isoDate.localeCompare(b.isoDate));

    // Item-level aggregation (uses active orders; falls back to backend popular_items for all-time if needed)
    const itemMap = new Map<string, { name: string; qty: number; salesPaise: number; ordersCount: number; imageUrl?: string | null }>();
    for (const o of activeOrders) {
      const seenInOrder = new Set<string>();
      for (const it of o.items ?? []) {
        const label = it.name ?? it.item_name;
        if (!label) continue;
        const linePaise = it.line_total_paise ?? (it.unit_price_paise || 0) * it.quantity;
        const cur = itemMap.get(label) ?? { name: label, qty: 0, salesPaise: 0, ordersCount: 0, imageUrl: it.image_url ?? null };
        cur.qty += it.quantity;
        cur.salesPaise += linePaise;
        if (!cur.imageUrl && it.image_url) cur.imageUrl = it.image_url;
        if (!seenInOrder.has(label)) {
          cur.ordersCount += 1;
          seenInOrder.add(label);
        }
        itemMap.set(label, cur);
      }
    }
    if (itemMap.size === 0 && range === "all" && analytics?.popular_items?.length) {
      for (const p of analytics.popular_items) {
        itemMap.set(p.item_name, {
          name: p.item_name,
          qty: p.quantity,
          salesPaise: p.sales_paise,
          ordersCount: 0,
          imageUrl: (p as { image_url?: string | null }).image_url ?? null,
        });
      }
    }
    const items = [...itemMap.values()]
      .sort((a, b) => b.qty - a.qty || b.salesPaise - a.salesPaise)
      .map((it) => ({
        ...it,
        shortName: it.name.length > 18 ? `${it.name.slice(0, 17)}…` : it.name,
        sales: Math.round(it.salesPaise / 100),
        avgPricePaise: it.qty ? Math.round(it.salesPaise / it.qty) : 0,
      }));
    const totalUnits = items.reduce((s, it) => s + it.qty, 0);

    // Status breakdown
    const statusMap = new Map<string, { status: string; count: number; valuePaise: number }>();
    for (const o of filteredOrders) {
      const cur = statusMap.get(o.status) ?? { status: o.status, count: 0, valuePaise: 0 };
      cur.count += 1;
      cur.valuePaise += o.total_paise || 0;
      statusMap.set(o.status, cur);
    }
    const byStatus = [...statusMap.values()].sort((a, b) => b.count - a.count);

    // Peak hours breakdown (local hour from created_at)
    const hourBuckets = Array.from({ length: 24 }, (_, h) => ({
      hour: `${String(h).padStart(2, "0")}:00`,
      orders: 0,
      sales: 0,
      salesPaise: 0,
    }));
    for (const o of filteredOrders) {
      if (!o.created_at) continue;
      const dt = new Date(o.created_at);
      if (Number.isNaN(dt.getTime())) continue;
      const h = dt.getHours();
      hourBuckets[h].orders += 1;
      if (!["CANCELLED", "REJECTED"].includes(o.status)) {
        hourBuckets[h].salesPaise += o.total_paise || 0;
        hourBuckets[h].sales = Math.round(hourBuckets[h].salesPaise / 100);
      }
    }
    const peakHours = hourBuckets.filter((b) => b.orders > 0);

    // Payment status & method breakdown
    const payStatusMap = new Map<string, { label: string; count: number; totalPaise: number }>();
    const payMethodMap = new Map<string, { label: string; count: number; totalPaise: number }>();
    for (const o of filteredOrders) {
      const ps = payStatusMap.get(o.payment_status) ?? { label: o.payment_status, count: 0, totalPaise: 0 };
      ps.count += 1;
      ps.totalPaise += o.total_paise || 0;
      payStatusMap.set(o.payment_status, ps);

      const method = (o.payment_method || "unknown").replace(/_/g, " ");
      const pm = payMethodMap.get(method) ?? { label: method, count: 0, totalPaise: 0 };
      pm.count += 1;
      pm.totalPaise += o.total_paise || 0;
      payMethodMap.set(method, pm);
    }

    return {
      totalOrders,
      paidCount: paidOrders.length,
      collectedCount: collectedOrders.length,
      cancelledCount: cancelledOrders.length,
      grossSalesPaise,
      paidRevenuePaise,
      subtotalPaise,
      gstPaise,
      discountPaise,
      aovPaise,
      daily,
      items,
      totalUnits,
      byStatus,
      peakHours,
      byPayStatus: [...payStatusMap.values()].sort((a, b) => b.count - a.count),
      byPayMethod: [...payMethodMap.values()].sort((a, b) => b.count - a.count),
    };
  }, [filteredOrders, analytics, range]);

  if (loading) return <Spinner />;
  if (!rid) return <Empty title="No restaurant selected" hint="Pick a restaurant on the dashboard first." />;

  const completionRate = metrics.totalOrders
    ? `${((metrics.collectedCount / metrics.totalOrders) * 100).toFixed(0)}% collected`
    : undefined;
  const cancelRate = metrics.totalOrders
    ? `${((metrics.cancelledCount / metrics.totalOrders) * 100).toFixed(1)}% of orders`
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Analytics</h1>
          <p className="text-sm text-muted">Sales, menu item performance, order status, peak hours, and payments.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-44">
            <Select value={range} onValueChange={(v) => setRange(v as RangeKey)} options={RANGE_OPTIONS} />
          </div>
          <Button variant="outline" onClick={() => void load()}>
            Refresh
          </Button>
          <Button variant="outline" onClick={() => void downloadCsv()}>
            Export CSV
          </Button>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total orders" value={String(metrics.totalOrders)} sub={completionRate} />
        <Stat
          label="Gross sales"
          value={inr(metrics.grossSalesPaise)}
          sub={`${inr(metrics.paidRevenuePaise)} settled`}
        />
        <Stat label="Avg order value" value={inr(metrics.aovPaise)} sub={`${metrics.totalUnits} items sold`} />
        <Stat
          label="Paid / Cancelled"
          value={`${metrics.paidCount} / ${metrics.cancelledCount}`}
          sub={cancelRate}
        />
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="daily">Daily sales</TabsTrigger>
          <TabsTrigger value="items">Item sales</TabsTrigger>
          <TabsTrigger value="orders">Orders &amp; peak hours</TabsTrigger>
          <TabsTrigger value="payments">Payments &amp; tax</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns &amp; growth</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Sales trend (₹)</h2>
              {metrics.daily.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={metrics.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="day" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip formatter={(v: unknown) => `₹${v}`} />
                    <Area type="monotone" dataKey="sales" stroke="#5725C8" fill="#E9DFFF" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No sales data yet" hint="Orders placed in this range will chart here." />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Top dishes by quantity</h2>
              {metrics.items.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={metrics.items.slice(0, 6)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="shortName" fontSize={11} />
                    <YAxis fontSize={11} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="qty" name="Units sold" fill="#FF6A00" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No item sales yet" hint="Items sold appear once orders are placed." />
              )}
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-3 font-extrabold">Order status mix</h2>
              {metrics.byStatus.length ? (
                <div className="space-y-2">
                  {metrics.byStatus.map((s) => (
                    <div key={s.status} className="flex items-center justify-between text-sm">
                      <Badge status={s.status} />
                      <span className="font-semibold text-ink">
                        {s.count} order{s.count === 1 ? "" : "s"} · {inr(s.valuePaise)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title="No orders in range" />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 font-extrabold">Top revenue generators</h2>
              {metrics.items.length ? (
                <div className="space-y-2">
                  {[...metrics.items]
                    .sort((a, b) => b.salesPaise - a.salesPaise)
                    .slice(0, 5)
                    .map((it) => (
                      <div key={it.name} className="flex items-center justify-between text-sm">
                        <span className="font-medium text-ink">
                          {it.name} <span className="text-xs text-muted">({it.qty}×)</span>
                        </span>
                        <span className="font-bold text-ink">{inr(it.salesPaise)}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <Empty title="No item revenue yet" />
              )}
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="daily" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Daily revenue (₹)</h2>
              {metrics.daily.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={metrics.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="day" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip formatter={(v: unknown) => `₹${v}`} />
                    <Bar dataKey="sales" name="Revenue (₹)" fill="#5725C8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No daily sales yet" />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Daily order count</h2>
              {metrics.daily.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={metrics.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="day" fontSize={11} />
                    <YAxis fontSize={11} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="orders" name="Orders" stroke="#FF6A00" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No order trend yet" />
              )}
            </Card>
          </div>

          <Card className="p-4">
            <h2 className="mb-3 font-extrabold">Daily breakdown</h2>
            {metrics.daily.length ? (
              <Table head={["Date", "Orders", "Paid", "Cancelled", "Gross sales", "Avg order"]}>
                {[...metrics.daily].reverse().map((d) => {
                  const activeCount = d.orders - d.cancelled;
                  const dayAov = activeCount > 0 ? Math.round(d.salesPaise / activeCount) : 0;
                  return (
                    <tr key={d.isoDate} className="border-b border-line">
                      <td className="px-3 py-2 font-semibold">{d.isoDate}</td>
                      <td className="px-3 py-2">{d.orders}</td>
                      <td className="px-3 py-2">{d.paid}</td>
                      <td className="px-3 py-2">{d.cancelled}</td>
                      <td className="px-3 py-2 font-bold">{inr(d.salesPaise)}</td>
                      <td className="px-3 py-2">{inr(dayAov)}</td>
                    </tr>
                  );
                })}
              </Table>
            ) : (
              <Empty title="No daily records in this range" />
            )}
          </Card>
        </TabsContent>

        <TabsContent value="items" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Units sold by item</h2>
              {metrics.items.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={metrics.items.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="shortName" fontSize={11} />
                    <YAxis fontSize={11} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="qty" name="Qty sold" fill="#FF6A00" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No item data yet" />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Revenue by item (₹)</h2>
              {metrics.items.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={[...metrics.items].sort((a, b) => b.salesPaise - a.salesPaise).slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="shortName" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip formatter={(v: unknown) => `₹${v}`} />
                    <Bar dataKey="sales" name="Revenue (₹)" fill="#5725C8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No item revenue yet" />
              )}
            </Card>
          </div>

          <Card className="p-4">
            <h2 className="mb-3 font-extrabold">All item sales</h2>
            {metrics.items.length ? (
              <Table head={["", "Item", "Qty sold", "Share of units", "Avg unit price", "Total revenue"]}>
                {metrics.items.map((it) => {
                  const share = metrics.totalUnits ? `${((it.qty / metrics.totalUnits) * 100).toFixed(1)}%` : "—";
                  return (
                    <tr key={it.name} className="border-b border-line">
                      <td className="px-3 py-2">
                        {it.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt={it.name} className="h-10 w-10 rounded-lg object-cover" />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-lavender text-sm font-extrabold text-primary">{it.name.slice(0, 1)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-semibold">{it.name}</td>
                      <td className="px-3 py-2">{it.qty}</td>
                      <td className="px-3 py-2">{share}</td>
                      <td className="px-3 py-2">{inr(it.avgPricePaise)}</td>
                      <td className="px-3 py-2 font-bold">{inr(it.salesPaise)}</td>
                    </tr>
                  );
                })}
              </Table>
            ) : (
              <Empty title="No item sales in this range" />
            )}
          </Card>
        </TabsContent>

        <TabsContent value="orders" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Orders by status</h2>
              {metrics.byStatus.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie
                      data={metrics.byStatus}
                      dataKey="count"
                      nameKey="status"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label={(e) => `${e.name} (${e.value})`}
                    >
                      {metrics.byStatus.map((entry, idx) => (
                        <Cell
                          key={entry.status}
                          fill={STATUS_COLORS[entry.status] ?? CHART_PALETTE[idx % CHART_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No orders in this range" />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-2 font-extrabold">Peak ordering hours</h2>
              {metrics.peakHours.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={metrics.peakHours}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFF5" />
                    <XAxis dataKey="hour" fontSize={11} />
                    <YAxis fontSize={11} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="orders" name="Orders" fill="#5725C8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="No hourly data yet" />
              )}
            </Card>
          </div>

          <Card className="p-4">
            <h2 className="mb-3 font-extrabold">Status summary</h2>
            {metrics.byStatus.length ? (
              <Table head={["Status", "Orders", "Share", "Order value"]}>
                {metrics.byStatus.map((s) => (
                  <tr key={s.status} className="border-b border-line">
                    <td className="px-3 py-2">
                      <Badge status={s.status} />
                    </td>
                    <td className="px-3 py-2 font-semibold">{s.count}</td>
                    <td className="px-3 py-2">
                      {metrics.totalOrders ? `${((s.count / metrics.totalOrders) * 100).toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-3 py-2 font-bold">{inr(s.valuePaise)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty title="No orders in this range" />
            )}
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Item subtotal" value={inr(metrics.subtotalPaise)} />
            <Stat label="Discounts given" value={inr(metrics.discountPaise)} />
            <Stat label="GST collected" value={inr(metrics.gstPaise)} />
            <Stat label="Net bill total" value={inr(metrics.grossSalesPaise)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-3 font-extrabold">By payment status</h2>
              {metrics.byPayStatus.length ? (
                <Table head={["Payment status", "Orders", "Amount"]}>
                  {metrics.byPayStatus.map((p) => (
                    <tr key={p.label} className="border-b border-line">
                      <td className="px-3 py-2">
                        <Badge status={p.label} />
                      </td>
                      <td className="px-3 py-2 font-semibold">{p.count}</td>
                      <td className="px-3 py-2 font-bold">{inr(p.totalPaise)}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty title="No payment data yet" />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 font-extrabold">By payment method</h2>
              {metrics.byPayMethod.length ? (
                <Table head={["Method", "Orders", "Amount"]}>
                  {metrics.byPayMethod.map((m) => (
                    <tr key={m.label} className="border-b border-line">
                      <td className="px-3 py-2 font-semibold capitalize">{m.label}</td>
                      <td className="px-3 py-2">{m.count}</td>
                      <td className="px-3 py-2 font-bold">{inr(m.totalPaise)}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty title="No payment methods recorded yet" />
              )}
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="campaigns" className="space-y-4">
          {growth ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Repeat customers" value={String(growth.repeat_customers)} sub={`${(growth.repeat_rate * 100).toFixed(1)}% repeat rate`} />
                <Stat label="Discount funded" value={inr(growth.campaigns.total_discount_funded_paise)} sub={`Restaurant ${inr(growth.discount_funding.restaurant_funded_paise)} · NahiQ ${inr(growth.discount_funding.nahiq_funded_paise)}`} />
                <Stat label="Campaign orders" value={String(growth.campaigns.orders_generated)} sub={`${(growth.campaigns.conversion_rate * 100).toFixed(1)}% conversion`} />
                <Stat label="Campaign revenue" value={inr(growth.campaigns.campaign_revenue_paise)} sub={`${growth.campaigns.total_redemptions} redemptions`} />
              </div>
              <Card className="p-4">
                <h2 className="mb-3 font-extrabold">Offer &amp; coupon performance</h2>
                {growth.campaigns.by_campaign.length ? (
                  <Table head={["Campaign", "Type", "Redemptions", "Discount given", "Funded by"]}>
                    {growth.campaigns.by_campaign.map(c => (
                      <tr key={`${c.type}-${c.id}`} className="border-b border-line">
                        <td className="px-3 py-2 font-semibold">{c.name}</td>
                        <td className="px-3 py-2">{c.type}</td>
                        <td className="px-3 py-2">{c.redemptions}</td>
                        <td className="px-3 py-2 font-bold">{inr(c.discount_paise)}</td>
                        <td className="px-3 py-2">{c.funding_source === "nahiq_funded" ? "NahiQ" : "Restaurant"}</td>
                      </tr>
                    ))}
                  </Table>
                ) : <Empty title="No campaign activity yet" />}
              </Card>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="p-4">
                  <h2 className="mb-3 font-extrabold">Prep-time trend (avg minutes of items ordered)</h2>
                  {growth.prep_time_trend.length ? (
                    <Table head={["Date", "Avg prep (min)"]}>
                      {growth.prep_time_trend.slice(-14).map(p => (
                        <tr key={p.date} className="border-b border-line">
                          <td className="px-3 py-2">{p.date}</td>
                          <td className="px-3 py-2 font-bold">{p.avg_prep_minutes}</td>
                        </tr>
                      ))}
                    </Table>
                  ) : <Empty title="No prep data yet" />}
                </Card>
                <Card className="p-4">
                  <h2 className="mb-3 font-extrabold">Zone performance</h2>
                  {growth.zone_performance.length ? (
                    <Table head={["Zone", "Orders", "Revenue"]}>
                      {growth.zone_performance.map(z => (
                        <tr key={z.zone_id} className="border-b border-line">
                          <td className="px-3 py-2 font-semibold">{z.zone_name}</td>
                          <td className="px-3 py-2">{z.orders}</td>
                          <td className="px-3 py-2 font-bold">{inr(z.revenue_paise)}</td>
                        </tr>
                      ))}
                    </Table>
                  ) : <Empty title="No zones mapped" hint="Map this restaurant to zones from Kitchen & Pickup." />}
                </Card>
              </div>
              <Card className="p-4">
                <h2 className="mb-3 font-extrabold">Advertising performance (real events)</h2>
                {growth.ads.length ? (
                  <Table head={["Campaign", "Status", "Impressions", "Clicks", "Menu visits"]}>
                    {growth.ads.map(a => (
                      <tr key={a.id} className="border-b border-line">
                        <td className="px-3 py-2 font-semibold">{a.package_code}</td>
                        <td className="px-3 py-2">{a.status}{a.is_live ? " · LIVE" : ""}</td>
                        <td className="px-3 py-2">{a.impressions}</td>
                        <td className="px-3 py-2">{a.clicks}</td>
                        <td className="px-3 py-2">{a.menu_visits}</td>
                      </tr>
                    ))}
                  </Table>
                ) : <Empty title="No ad campaigns yet" hint="Create one from the Advertising page." />}
              </Card>
            </>
          ) : <Empty title="Growth analytics unavailable" hint="Try refreshing." />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
