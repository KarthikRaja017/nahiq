"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, errMsg } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

type Campaign = { id: number; name: string; rule_type: string; audience: Record<string, unknown>; status: string; sends: number; queued: number; redemptions: number };
type Send = { id: number; user_id: number; coupon_id: number | null; period_key: string; status: string; created_at: string | null };

const RULES = [
  { value: "lapsed", label: "Lapsed — ordered before, inactive for N days" },
  { value: "first_order", label: "First order — signed up recently, never ordered" },
  { value: "birthday", label: "Birthday month — coupon in their birthday month" },
  { value: "welcome", label: "Welcome — new signup offer" },
];

export default function MarketingPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", rule_type: "lapsed", min_inactive_days: 30, discount_type: "percent", discount_value: 10, valid_days: 14 });
  const [sends, setSends] = useState<Send[]>([]);
  const [sendsFor, setSendsFor] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setCampaigns(await apiFetch<Campaign[]>("/admin/marketing-campaigns")); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create() {
    try {
      await apiFetch("/admin/marketing-campaigns", {
        method: "POST",
        body: JSON.stringify({
          name: form.name || `${form.rule_type} campaign`,
          rule_type: form.rule_type,
          audience: {
            min_inactive_days: form.min_inactive_days,
            discount_type: form.discount_type,
            discount_value: form.discount_value,
            valid_days: form.valid_days,
          },
        }),
      });
      setForm({ name: "", rule_type: "lapsed", min_inactive_days: 30, discount_type: "percent", discount_value: 10, valid_days: 14 });
      void load();
    } catch (e) { setError(errMsg(e)); }
  }

  async function run(id: number) {
    try {
      const r = await apiFetch<{ queued: number }>(`/admin/marketing-campaigns/${id}/run`, { method: "POST" });
      void load();
      if (r.queued === 0) setError("No new sends — audience empty or the 7-day frequency cap applies.");
    } catch (e) { setError(errMsg(e)); }
  }

  async function toggle(id: number, status: string) {
    try { await apiFetch(`/admin/marketing-campaigns/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); void load(); }
    catch (e) { setError(errMsg(e)); }
  }

  async function showSends(id: number) {
    setSendsFor(id);
    try { setSends(await apiFetch<Send[]>(`/admin/marketing-campaigns/${id}/sends`)); }
    catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Automated Marketing Campaigns</h1>
      <p className="text-sm text-muted">Campaigns evaluate real customer data and queue a coupon + in-app notification per customer. Frequency cap: at most 1 message per customer per campaign per 7 days. Sends are <b>queued</b> — with no email/SMS provider configured, nothing is claimed as sent.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Create campaign</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div><Label>Name</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Win back 30 days" /></div>
          <div><Label>Rule</Label><Select value={form.rule_type} onValueChange={v => setForm({ ...form, rule_type: v })} options={RULES} /></div>
          {form.rule_type === "lapsed" && <div><Label>Inactive at least (days)</Label><Input type="number" value={form.min_inactive_days} onChange={e => setForm({ ...form, min_inactive_days: Number(e.target.value) })} /></div>}
          <div><Label>Discount type</Label><Select value={form.discount_type} onValueChange={v => setForm({ ...form, discount_type: v })} options={[{ value: "percent", label: "% off" }, { value: "flat", label: "Flat paise off" }]} /></div>
          <div><Label>Discount value</Label><Input type="number" value={form.discount_value} onChange={e => setForm({ ...form, discount_value: Number(e.target.value) })} /></div>
          <div><Label>Coupon valid (days)</Label><Input type="number" value={form.valid_days} onChange={e => setForm({ ...form, valid_days: Number(e.target.value) })} /></div>
          <Button onClick={() => void create()}>Create campaign</Button>
        </div>
      </Card>
      {campaigns.length ? (
        <Card className="p-4">
          <Table head={["Campaign", "Rule", "Status", "Sends", "Redemptions", "Actions"]}>
            {campaigns.map(c => (
              <tr key={c.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{c.name}</td>
                <td className="px-3 py-2">{c.rule_type}</td>
                <td className="px-3 py-2">{c.status}</td>
                <td className="px-3 py-2">{c.sends} ({c.queued} queued)</td>
                <td className="px-3 py-2">{c.redemptions}</td>
                <td className="px-3 py-2">
                  <Button className="px-2 py-1 text-xs" onClick={() => void run(c.id)}>Run now</Button>{" "}
                  <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void showSends(c.id)}>Sends</Button>{" "}
                  {c.status === "active"
                    ? <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void toggle(c.id, "paused")}>Pause</Button>
                    : <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void toggle(c.id, "active")}>Resume</Button>}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No campaigns yet" hint="Create one above — lapsed, first-order, birthday or welcome." />}
      {sendsFor !== null && (
        <Card className="p-4">
          <h2 className="font-extrabold">Sends for campaign #{sendsFor}</h2>
          <Table head={["User", "Coupon", "Period", "Status"]}>
            {sends.map(s => (
              <tr key={s.id} className="border-b border-line">
                <td className="px-3 py-2">User #{s.user_id}</td><td className="px-3 py-2">{s.coupon_id ?? "—"}</td>
                <td className="px-3 py-2">{s.period_key}</td><td className="px-3 py-2">{s.status}</td>
              </tr>
            ))}
          </Table>
          {!sends.length && <Empty title="No sends yet" />}
        </Card>
      )}
    </div>
  );
}
