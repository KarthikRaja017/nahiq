"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { Button, Card, Input, Label, Toggle } from "@/components/ui";
import { apiFetch, authedApi, errMsg } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import type { RestaurantHour } from "../../../../../packages/api-client/index";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Hours = { open: string; close: string; closed: boolean };
const DEFAULT_HOURS: Record<string, Hours> = Object.fromEntries(DAYS.map(d => [d, { open: "10:00", close: "22:00", closed: false }]));

export default function AvailabilityPage() {
  const [rid, setRid] = useState("");
  const [hours, setHours] = useState<Record<string, Hours>>(DEFAULT_HOURS);
  const [isOpen, setIsOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [slotCapacity, setSlotCapacity] = useState(10);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busyBlocked, setBusyBlocked] = useState("");

  useEffect(() => {
    async function load() {
      let id = restaurantId();
      if (!id) {
        try {
          const scope = await authedApi().getMyScope();
          id = String(scope.my_restaurants?.[0]?.id ?? "");
        } catch { /* no scope — page shows the sign-in hint below */ }
      }
      if (!id) { setLoading(false); setErr("No restaurant selected yet — open the dashboard first so your restaurant is picked."); return; }
      setRid(id);
      try {
        const res = await apiFetch<{ hours: RestaurantHour[]; availability: { is_open: boolean; busy_mode: boolean } }>(`/restaurants/${id}/hours`);
        const next = { ...DEFAULT_HOURS };
        for (const h of res.hours ?? []) {
          const day = DAYS[h.day_of_week];
          if (day) next[day] = { open: h.open_time, close: h.close_time, closed: h.is_closed };
        }
        setHours(next);
        setIsOpen(res.availability.is_open);
        setBusy(res.availability.busy_mode);
      } catch (e) { setErr(errMsg(e)); }
      setLoading(false);
    }
    void load();
  }, []);

  async function save() {
    if (!rid) return;
    setMsg(""); setErr(""); setBusyBlocked("");
    try {
      const payload = DAYS.map((d, i) => ({
        day_of_week: i, open_time: hours[d].open, close_time: hours[d].close, is_closed: hours[d].closed,
      }));
      await apiFetch(`/restaurants/${rid}/hours`, { method: "PUT", body: JSON.stringify({ hours: payload }) });
      await apiFetch(`/restaurants/${rid}/availability`, {
        method: "PATCH",
        body: JSON.stringify({
          is_open: isOpen, busy_mode: busy,
          slot_overrides: [{ day_of_week: null, slot_start: null, capacity: slotCapacity }],
        }),
      });
      setMsg("Availability saved to the server.");
    } catch (e) {
      const m = errMsg(e);
      // Busy mode is Growth/Pro-gated: the server 403s on Starter. Keep the
      // hours save (it already succeeded) and show the upgrade note.
      if (/busy/i.test(m)) { setBusyBlocked("Busy mode needs the Growth or Pro plan (or an active Founding trial) — your hours were still saved."); setBusy(false); }
      else setErr(m);
    }
  }

  function setDay(d: string, patch: Partial<Hours>) {
    setHours({ ...hours, [d]: { ...hours[d], ...patch } });
  }

  if (loading) return <p className="text-sm text-muted">Loading availability…</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Availability &amp; hours</h1>
      {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{err}</p>}
      {msg && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
      {busyBlocked && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">{busyBlocked} <a className="underline" href="/subscription">See plans</a></p>}
      {!rid ? null : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h2 className="mb-3 font-extrabold">Opening hours</h2>
            <div className="space-y-2">{DAYS.map(d => (
              <div key={d} className="flex items-center gap-2 text-sm">
                <span className="w-24 font-semibold">{d}</span>
                <Input type="time" value={hours[d].open} disabled={hours[d].closed} onChange={e => setDay(d, { open: e.target.value })} className="w-32" />
                <span>–</span>
                <Input type="time" value={hours[d].close} disabled={hours[d].closed} onChange={e => setDay(d, { close: e.target.value })} className="w-32" />
                <label className="ml-auto flex items-center gap-2 text-muted"><Toggle checked={!hours[d].closed} onChange={v => setDay(d, { closed: !v })} label={`${d} open`} /> Open</label>
              </div>))}</div>
            <p className="mt-3 text-xs text-muted">Closed days (e.g. holidays) are set here — mark the day closed above.</p>
          </Card>
          <div className="space-y-4">
            <Card className="space-y-3 p-4">
              <h2 className="font-extrabold">Status switches</h2>
              <label className="flex items-center justify-between text-sm font-semibold">Accepting orders<Toggle checked={isOpen} onChange={setIsOpen} label="Accepting orders" /></label>
              <label className="flex items-center justify-between text-sm font-semibold">Busy mode (longer prep shown)<Toggle checked={busy} onChange={setBusy} label="Busy mode" /></label>
              <p className="text-xs text-muted">Busy mode is a Growth / Pro feature — on Starter the server refuses it and you will see an upgrade note instead of a crash.</p>
            </Card>
            <Card className="space-y-3 p-4">
              <div><Label>Pickup slot capacity (orders per slot, all days)</Label><Input type="number" min="1" value={slotCapacity} onChange={e => setSlotCapacity(parseInt(e.target.value || "10", 10))} /></div>
              <Button onClick={() => void save()}>Save availability</Button>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
