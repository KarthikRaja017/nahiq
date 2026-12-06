"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, errMsg, getToken } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { API_URL } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";
import { selectedOutletId } from "@/app/outlets/page";

type SalesRow = { period: string; orders: number; paid_orders: number; revenue_paise: number; avg_order_value_paise: number };

const REPORTS = [
  { value: "sales", label: "Sales (daily / weekly / monthly)" },
  { value: "items", label: "Item performance" },
  { value: "peak_hours", label: "Peak hours" },
  { value: "zones", label: "Zone performance" },
  { value: "cohorts", label: "Customer cohorts & repeat" },
  { value: "discount_funding", label: "Discount funding (restaurant vs NahiQ)" },
] as const;

function inr(p: number) { return `₹${(p / 100).toLocaleString("en-IN")}`; }

/** Authenticated CSV download (a plain link would not carry the token). */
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

export default function ReportsPage() {
  const [rid, setRid] = useState("");
  const [report, setReport] = useState<string>("sales");
  const [granularity, setGranularity] = useState("daily");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [outlet, setOutlet] = useState("");
  const [outlets, setOutlets] = useState<{ id: number; name: string }[]>([]);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportsList, setExportsList] = useState<{ id: number; report_type: string; frequency: string; email: string | null; email_status: string; email_note: string | null }[]>([]);
  const [expForm, setExpForm] = useState({ report_type: "sales", frequency: "weekly", email: "" });

  const query = useCallback(() => {
    const q = new URLSearchParams();
    if (start) q.set("start_date", start);
    if (end) q.set("end_date", end);
    if (outlet) q.set("outlet_id", outlet);
    if (report === "sales") q.set("granularity", granularity);
    return q.toString() ? `?${q}` : "";
  }, [start, end, outlet, report, granularity]);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const d = await apiFetch<Record<string, unknown>>(`/reports/restaurant/${id}/${report}${query()}`);
      setData(d); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [report, query]);

  const loadExports = useCallback(async (id: string) => {
    try { setExportsList(await apiFetch<typeof exportsList>(`/reports/restaurant/${id}/scheduled-exports`)); } catch { /* exports are optional */ }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    setOutlet(selectedOutletId());
    void apiFetch<{ outlets?: { id: number; name: string }[] }>(`/restaurants/${id}`).then(r => setOutlets(r.outlets ?? [])).catch(() => undefined);
    void load(id); void loadExports(id);
  }, [load, loadExports]);

  useEffect(() => { if (rid) void load(rid); }, [report, granularity, start, end, outlet, rid, load]);

  async function createExport() {
    try {
      await apiFetch(`/reports/restaurant/${rid}/scheduled-exports`, { method: "POST", body: JSON.stringify(expForm) });
      setExpForm({ report_type: "sales", frequency: "weekly", email: "" });
      void loadExports(rid);
    } catch (e) { setError(errMsg(e)); }
  }

  const rows = (data?.rows as Record<string, unknown>[] | undefined) ?? [];
  const csvPath = rid ? `/reports/restaurant/${rid}/${report}?format=csv${query() ? `&${query().slice(1)}` : ""}` : "";

  if (loading && !data) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Reports</h1>
      <p className="text-sm text-muted">Every figure comes from live orders in the database — no demo numbers. Pick a date range; every report downloads as CSV.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label>Report</Label><Select value={report} onValueChange={setReport} options={REPORTS.map(r => ({ value: r.value, label: r.label }))} /></div>
          {report === "sales" && <div><Label>Granularity</Label><Select value={granularity} onValueChange={setGranularity} options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }]} /></div>}
          <div><Label>From</Label><Input type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
          <div><Label>To</Label><Input type="date" value={end} onChange={e => setEnd(e.target.value)} /></div>
          <div><Label>Outlet</Label><Select value={outlet} placeholder="All outlets" onValueChange={setOutlet} options={[{ value: "", label: "All outlets" }, ...outlets.map(o => ({ value: String(o.id), label: o.name }))]} /></div>
          <Button onClick={() => void downloadCsv(csvPath, `${report}-${rid}.csv`, setError)}>Download CSV</Button>
        </div>
      </Card>

      {data && report === "sales" && (
        <Card className="p-4">
          <div className="mb-3 flex gap-6 text-sm"><span>Orders: <b>{(data.totals as { orders: number }).orders}</b></span><span>Paid: <b>{(data.totals as { paid_orders: number }).paid_orders}</b></span><span>Revenue: <b>{inr((data.totals as { revenue_paise: number }).revenue_paise)}</b></span></div>
          <Table head={["Period", "Orders", "Paid", "Revenue", "Avg order value"]}>
            {(rows as unknown as SalesRow[]).map(r => (
              <tr key={r.period} className="border-b border-line"><td className="px-3 py-2">{r.period}</td><td className="px-3 py-2">{r.orders}</td><td className="px-3 py-2">{r.paid_orders}</td><td className="px-3 py-2">{inr(r.revenue_paise)}</td><td className="px-3 py-2">{inr(r.avg_order_value_paise)}</td></tr>
            ))}
          </Table>
          {!rows.length && <Empty title="No orders in this range" />}
        </Card>
      )}

      {data && report === "items" && (
        <Card className="p-4">
          <Table head={["Item", "Quantity", "Revenue", "Cost (if set)", "Margin"]}>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{String(r.item_name)}</td>
                <td className="px-3 py-2">{String(r.quantity)}</td>
                <td className="px-3 py-2">{inr(Number(r.revenue_paise))}</td>
                <td className="px-3 py-2">{r.cost_price_paise == null ? "Not set" : inr(Number(r.cost_price_paise))}</td>
                <td className="px-3 py-2">{r.margin_paise == null ? "— (no cost data)" : inr(Number(r.margin_paise))}</td>
              </tr>
            ))}
          </Table>
          {!rows.length && <Empty title="No items sold in this range" />}
        </Card>
      )}

      {data && report === "peak_hours" && (
        <Card className="p-4">
          <Table head={["Hour", "Orders", "Revenue"]}>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line"><td className="px-3 py-2">{String(r.hour)}:00</td><td className="px-3 py-2">{String(r.orders)}</td><td className="px-3 py-2">{inr(Number(r.revenue_paise))}</td></tr>
            ))}
          </Table>
          {!rows.length && <Empty title="No orders in this range" />}
        </Card>
      )}

      {data && report === "zones" && (
        <Card className="p-4">
          <p className="mb-2 text-sm text-muted">Impressions/clicks come from real ad events; attributed orders are orders from customers who interacted with a campaign in that zone.</p>
          <Table head={["Zone", "Type", "Impressions", "Clicks", "Attributed orders", "Attributed revenue"]}>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line"><td className="px-3 py-2 font-bold">{String(r.zone_name)}</td><td className="px-3 py-2">{String(r.zone_type)}</td><td className="px-3 py-2">{String(r.impressions)}</td><td className="px-3 py-2">{String(r.clicks)}</td><td className="px-3 py-2">{String(r.attributed_orders)}</td><td className="px-3 py-2">{inr(Number(r.attributed_revenue_paise))}</td></tr>
            ))}
          </Table>
          {!rows.length && <Empty title="No zones linked to this restaurant yet" hint="Link zones from the Zones section." />}
        </Card>
      )}

      {data && report === "cohorts" && (
        <Card className="p-4">
          <div className="mb-3 flex gap-6 text-sm"><span>Customers: <b>{String(data.total_customers)}</b></span><span>Repeat customers: <b>{String(data.repeat_customers)}</b></span><span>Repeat rate: <b>{data.repeat_rate == null ? "—" : `${(Number(data.repeat_rate) * 100).toFixed(1)}%`}</b></span></div>
          <Table head={["Cohort", "Customers"]}>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line"><td className="px-3 py-2">{String(r.cohort).replaceAll("_", " ")}</td><td className="px-3 py-2">{String(r.customers)}</td></tr>
            ))}
          </Table>
        </Card>
      )}

      {data && report === "discount_funding" && (
        <Card className="p-4">
          <div className="mb-3 text-sm">Total discount in range: <b>{inr(Number(data.total_discount_paise ?? 0))}</b></div>
          <Table head={["Funded by", "Redemptions", "Discount"]}>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line"><td className="px-3 py-2 font-bold">{String(r.funding_source)}</td><td className="px-3 py-2">{String(r.redemptions)}</td><td className="px-3 py-2">{inr(Number(r.discount_paise))}</td></tr>
            ))}
          </Table>
          {!rows.length && <Empty title="No discounts applied in this range" />}
        </Card>
      )}

      <Card className="p-4">
        <h2 className="font-extrabold">Scheduled exports</h2>
        <p className="text-sm text-muted">CSV download works now. Email delivery is available only when an email provider is configured on the platform — otherwise the export is marked clearly and stays CSV-only.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div><Label>Report</Label><Select value={expForm.report_type} onValueChange={v => setExpForm({ ...expForm, report_type: v })} options={REPORTS.map(r => ({ value: r.value, label: r.label }))} /></div>
          <div><Label>Frequency</Label><Select value={expForm.frequency} onValueChange={v => setExpForm({ ...expForm, frequency: v })} options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }]} /></div>
          <div><Label>Email (optional)</Label><Input value={expForm.email} onChange={e => setExpForm({ ...expForm, email: e.target.value })} placeholder="owner@example.com" /></div>
          <Button onClick={() => void createExport()}>Schedule export</Button>
        </div>
        {exportsList.length > 0 && (
          <Table head={["Report", "Frequency", "Email", "Email status", "CSV"]}>
            {exportsList.map(e => (
              <tr key={e.id} className="border-b border-line">
                <td className="px-3 py-2">{e.report_type}</td><td className="px-3 py-2">{e.frequency}</td><td className="px-3 py-2">{e.email ?? "—"}</td>
                <td className="px-3 py-2">{e.email_status === "not_configured" ? "Email not configured — CSV only" : e.email_status}</td>
                <td className="px-3 py-2"><Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void downloadCsv(`/reports/scheduled-exports/${e.id}/download`, `${e.report_type}-${e.id}.csv`, setError)}>Download</Button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
