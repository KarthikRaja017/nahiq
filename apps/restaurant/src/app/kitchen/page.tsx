"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { apiFetch, authedApi, errMsg, type KitchenCapacity } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { Button, Card, Empty, ErrorBox, Input, Label, Spinner, Toggle } from "@/components/ui";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Hours = { open: string; close: string; closed: boolean };
const DEFAULT_HOURS: Record<string, Hours> = Object.fromEntries(DAYS.map(d => [d, { open: "10:00", close: "22:00", closed: false }]));
type RestaurantHour = { day_of_week: number; open_time: string; close_time: string; is_closed: boolean };

export default function KitchenPage() {
  const [rid, setRid] = useState("");
  const [hours, setHours] = useState<Record<string, Hours>>(DEFAULT_HOURS);
  const [cap, setCap] = useState<KitchenCapacity | null>(null);
  const [prepRules, setPrepRules] = useState<{ id: number; menu_item_id?: number | null; category?: string | null; base_prep_minutes: number }[]>([]);
  const [newRule, setNewRule] = useState({ category: "", base_prep_minutes: "15" });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    async function load() {
      let id = restaurantId();
      if (!id) {
        try { id = String((await authedApi().getMyScope()).my_restaurants?.[0]?.id ?? ""); } catch { /* ignore */ }
      }
      if (!id) { setLoading(false); setErr("No restaurant selected yet — open the dashboard first."); return; }
      setRid(id);
      try {
        const [res, capacity, rules] = await Promise.all([
          apiFetch<{ hours: RestaurantHour[] }>(`/restaurants/${id}/hours`),
          authedApi().getKitchenCapacity(id),
          authedApi().listPrepTimeRules(id),
        ]);
        const next = { ...DEFAULT_HOURS };
        for (const h of res.hours ?? []) {
          const day = DAYS[h.day_of_week];
          if (day) next[day] = { open: h.open_time, close: h.close_time, closed: h.is_closed };
        }
        setHours(next);
        setCap(capacity);
        setPrepRules(rules);
      } catch (e) { setErr(errMsg(e)); }
      setLoading(false);
    }
    void load();
  }, []);

  async function saveHours() {
    if (!rid) return;
    setMsg(""); setErr("");
    try {
      const payload = DAYS.map((d, i) => ({ day_of_week: i, open_time: hours[d].open, close_time: hours[d].close, is_closed: hours[d].closed }));
      await apiFetch(`/restaurants/${rid}/hours`, { method: "PUT", body: JSON.stringify({ hours: payload }) });
      setMsg("Operating hours saved.");
    } catch (e) { setErr(errMsg(e)); }
  }

  async function saveCapacity() {
    if (!rid || !cap) return;
    setMsg(""); setErr("");
    try {
      const saved = await authedApi().updateKitchenCapacity(rid, cap);
      setCap(saved);
      setMsg("Kitchen capacity saved — the ready-time engine uses these numbers live.");
    } catch (e) { setErr(errMsg(e)); }
  }

  async function addRule() {
    if (!rid) return;
    setMsg(""); setErr("");
    try {
      await authedApi().createPrepTimeRule(rid, { category: newRule.category || undefined, base_prep_minutes: parseInt(newRule.base_prep_minutes || "15", 10) });
      setNewRule({ category: "", base_prep_minutes: "15" });
      setPrepRules(await authedApi().listPrepTimeRules(rid));
      setMsg("Prep-time rule added.");
    } catch (e) { setErr(errMsg(e)); }
  }

  function setDay(d: string, patch: Partial<Hours>) {
    setHours({ ...hours, [d]: { ...hours[d], ...patch } });
  }

  if (loading) return <Spinner />;
  if (!rid) return <Empty title="No restaurant selected" hint="Open the dashboard first so your restaurant is picked." />;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Kitchen &amp; Pickup</h1>
      {err && <ErrorBox message={err} onRetry={() => location.reload()} />}
      {msg && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">Operating hours</h2>
          <div className="space-y-2">{DAYS.map(d => (
            <div key={d} className="flex items-center gap-2 text-sm">
              <span className="w-24 font-semibold">{d}</span>
              <Input type="time" value={hours[d].open} disabled={hours[d].closed} onChange={e => setDay(d, { open: e.target.value })} className="w-32" />
              <span>–</span>
              <Input type="time" value={hours[d].close} disabled={hours[d].closed} onChange={e => setDay(d, { close: e.target.value })} className="w-32" />
              <label className="ml-auto flex items-center gap-2 text-muted"><Toggle checked={!hours[d].closed} onChange={v => setDay(d, { closed: !v })} label={`${d} open`} /> Open</label>
            </div>))}</div>
          <Button className="mt-4" onClick={() => void saveHours()}>Save hours</Button>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <h2 className="font-extrabold">Kitchen capacity</h2>
            {cap ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Max concurrent orders</Label><Input type="number" min="1" value={cap.max_concurrent_orders} onChange={e => setCap({ ...cap, max_concurrent_orders: parseInt(e.target.value || "1", 10) })} /></div>
                  <div><Label>Max orders per 15 min</Label><Input type="number" min="1" value={cap.max_orders_per_15min} onChange={e => setCap({ ...cap, max_orders_per_15min: parseInt(e.target.value || "1", 10) })} /></div>
                  <div><Label>Staff on shift</Label><Input type="number" min="1" value={cap.staff_count} onChange={e => setCap({ ...cap, staff_count: parseInt(e.target.value || "1", 10) })} /></div>
                  <div><Label>Pickup counters</Label><Input type="number" min="1" value={cap.counter_count} onChange={e => setCap({ ...cap, counter_count: parseInt(e.target.value || "1", 10) })} /></div>
                </div>
                <label className="flex items-center justify-between text-sm font-semibold">Busy mode (longer ready times shown)<Toggle checked={cap.busy_mode} onChange={v => setCap({ ...cap, busy_mode: v })} label="Busy mode" /></label>
                <label className="flex items-center justify-between text-sm font-semibold">Pause ordering (Quick Pickup refused)<Toggle checked={cap.ordering_paused} onChange={v => setCap({ ...cap, ordering_paused: v })} label="Pause ordering" /></label>
                <p className="text-xs text-muted">When the kitchen is at capacity the ready-time engine disables Quick Pickup and suggests a scheduled time instead.</p>
                <Button onClick={() => void saveCapacity()}>Save capacity</Button>
              </>
            ) : <p className="text-sm text-muted">Capacity not loaded yet.</p>}
          </Card>

          <Card className="space-y-3 p-4">
            <h2 className="font-extrabold">Item prep times</h2>
            {prepRules.length ? (
              <ul className="space-y-1 text-sm">
                {prepRules.map(r => (
                  <li key={r.id} className="flex justify-between">
                    <span>{r.category ?? `Item #${r.menu_item_id}`}</span>
                    <b>{r.base_prep_minutes} min</b>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">No overrides — menu items use their own prep time.</p>}
            <div className="flex gap-2">
              <Input value={newRule.category} onChange={e => setNewRule({ ...newRule, category: e.target.value })} placeholder="Category (e.g. Biryani)" />
              <Input type="number" min="1" value={newRule.base_prep_minutes} onChange={e => setNewRule({ ...newRule, base_prep_minutes: e.target.value })} className="w-24" />
              <Button variant="outline" onClick={() => void addRule()}>Add rule</Button>
            </div>
            <p className="text-xs text-muted">Prep-time rules override the menu item&apos;s prep time in the ready-time engine. Scheduled pickup availability follows the 15-minute window limit above.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
