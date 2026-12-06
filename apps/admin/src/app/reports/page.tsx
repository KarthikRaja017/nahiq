"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, errMsg, getToken, API_URL } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Spinner, Stat, Table } from "@/components/ui";

type Platform = {
  gmv_paise: number; total_orders: number; paid_orders: number;
  revenue_by_city: { city: string; orders: number; revenue_paise: number }[];
  revenue_by_zone: { zone: string; orders: number; revenue_paise: number }[];
  restaurant_ranking: { restaurant_id: number; restaurant_name: string; city: string | null; orders: number; paid_orders: number; revenue_paise: number; acceptance_rate: number | null }[];
  subscription_mrr_paise: number; active_subscriptions: number;
  ad_revenue_paise: number; ad_campaigns_paid: number; ad_campaigns_demo: number;
  refund_rate: number | null; refunds: number; acceptance_rate: number | null;
};

async function downloadCsv(path: string, filename: string, onError: (m: string) => void) {
  try {
    const res = await fetch(`${API_URL.replace(/\/$/, "")}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${getToken() ?? ""}` },
    });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const blob = new Blob([await res.text()], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  } catch (e) { onError(errMsg(e)); }
}

export default function AdminReportsPage() {
  const [data, setData] = useState<Platform | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (start) q.set("start_date", start);
      if (end) q.set("end_date", end);
      const s = q.toString() ? `?${q}` : "";
      setData(await apiFetch<Platform>(`/reports/admin/platform${s}`));
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [start, end]);

  useEffect(() => { void load(); }, [load]);

  if (loading && !data) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Platform Reports</h1>
      <p className="text-sm text-muted">GMV, orders, revenue by city/zone, restaurant ranking, subscription MRR, ad revenue, refund and acceptance rates — all from live database figures.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label>From</Label><Input type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
          <div><Label>To</Label><Input type="date" value={end} onChange={e => setEnd(e.target.value)} /></div>
          <Button onClick={() => void downloadCsv(`/reports/admin/platform?format=csv${start ? `&start_date=${start}` : ""}${end ? `&end_date=${end}` : ""}`, "platform-ranking.csv", setError)}>Download ranking CSV</Button>
        </div>
      </Card>
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Stat label="GMV (paid orders)" value={inr(data.gmv_paise)} sub={`${data.paid_orders} paid of ${data.total_orders} orders`} />
            <Stat label="Subscription MRR" value={inr(data.subscription_mrr_paise)} sub={`${data.active_subscriptions} active subscriptions`} />
            <Stat label="Ad revenue (paid campaigns)" value={inr(data.ad_revenue_paise)} sub={`${data.ad_campaigns_paid} paid · ${data.ad_campaigns_demo} demo (not counted)`} />
            <Stat label="Acceptance rate" value={data.acceptance_rate == null ? "—" : `${(data.acceptance_rate * 100).toFixed(1)}%`} sub={`Refund rate: ${data.refund_rate == null ? "—" : `${(data.refund_rate * 100).toFixed(1)}%`} (${data.refunds} refunds)`} />
          </div>
          <Card className="p-4">
            <h2 className="font-extrabold">Restaurant performance ranking</h2>
            <Table head={["Restaurant", "City", "Orders", "Paid", "Revenue", "Acceptance"]}>
              {data.restaurant_ranking.map(r => (
                <tr key={r.restaurant_id} className="border-b border-line">
                  <td className="px-3 py-2 font-bold">{r.restaurant_name}</td><td className="px-3 py-2">{r.city ?? "—"}</td>
                  <td className="px-3 py-2">{r.orders}</td><td className="px-3 py-2">{r.paid_orders}</td>
                  <td className="px-3 py-2">{inr(r.revenue_paise)}</td>
                  <td className="px-3 py-2">{r.acceptance_rate == null ? "—" : `${(r.acceptance_rate * 100).toFixed(1)}%`}</td>
                </tr>
              ))}
            </Table>
            {!data.restaurant_ranking.length && <Empty title="No restaurants yet" />}
          </Card>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="font-extrabold">Revenue by city</h2>
              <Table head={["City", "Orders", "Revenue"]}>
                {data.revenue_by_city.map(c => (
                  <tr key={c.city} className="border-b border-line"><td className="px-3 py-2 font-bold">{c.city}</td><td className="px-3 py-2">{c.orders}</td><td className="px-3 py-2">{inr(c.revenue_paise)}</td></tr>
                ))}
              </Table>
              {!data.revenue_by_city.length && <Empty title="No paid orders yet" />}
            </Card>
            <Card className="p-4">
              <h2 className="font-extrabold">Revenue by zone (campaign-attributed)</h2>
              <Table head={["Zone", "Orders", "Revenue"]}>
                {data.revenue_by_zone.map(z => (
                  <tr key={z.zone} className="border-b border-line"><td className="px-3 py-2 font-bold">{z.zone}</td><td className="px-3 py-2">{z.orders}</td><td className="px-3 py-2">{inr(z.revenue_paise)}</td></tr>
                ))}
              </Table>
              {!data.revenue_by_zone.length && <Empty title="No zone-attributed orders yet" />}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
