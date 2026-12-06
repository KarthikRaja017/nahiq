"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, authedApi, errMsg, type MenuItem } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table, Toggle } from "@/components/ui";
import type { RestaurantStaffMember } from "../../../../../packages/api-client/index";

type Outlet = { id: number; name: string; address?: string | null; city?: string | null; phone?: string | null; is_active: boolean; pickup_counter?: string | null; pickup_instructions?: string | null; slot_capacity?: number; max_concurrent_orders?: number; max_orders_per_15min?: number };
type OutletDetail = Outlet & {
  hours: { day_of_week: number; open_time: string; close_time: string; is_closed: boolean }[];
  price_overrides: { menu_item_id: number; price_paise: number | null; is_available: boolean }[];
  staff: { user_id: number; role: string }[];
};

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function selectedOutletId(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("nahiq_outlet_id") || "";
}

export default function OutletsPage() {
  const [rid, setRid] = useState("");
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", address: "", city: "", phone: "", pickup_counter: "", pickup_instructions: "" });
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<OutletDetail | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [staff, setStaff] = useState<RestaurantStaffMember[]>([]);
  const [edit, setEdit] = useState({ pickup_counter: "", pickup_instructions: "", slot_capacity: 10, max_concurrent_orders: 10, max_orders_per_15min: 5 });
  const [hours, setHours] = useState<{ day_of_week: number; open_time: string; close_time: string; is_closed: boolean }[]>([]);
  const [overridePrice, setOverridePrice] = useState<Record<string, string>>({});
  const [assignUser, setAssignUser] = useState("");
  const [assignRole, setAssignRole] = useState("staff");

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const r = await authedApi().getRestaurant(id);
      setOutlets(((r as unknown as { outlets?: Outlet[] }).outlets ?? []) as Outlet[]);
      setMenu(((r as unknown as { menu_items?: MenuItem[] }).menu_items ?? []) as MenuItem[]);
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  const loadDetail = useCallback(async (id: string, oid: number) => {
    try {
      const d = await apiFetch<OutletDetail>(`/restaurants/${id}/outlets/${oid}`);
      setDetail(d);
      setEdit({ pickup_counter: d.pickup_counter ?? "", pickup_instructions: d.pickup_instructions ?? "", slot_capacity: d.slot_capacity ?? 10, max_concurrent_orders: d.max_concurrent_orders ?? 10, max_orders_per_15min: d.max_orders_per_15min ?? 5 });
      const byDay = new Map(d.hours.map(h => [h.day_of_week, h]));
      setHours(DAYS.map((_, i) => byDay.get(i) ?? { day_of_week: i, open_time: "09:00", close_time: "22:00", is_closed: false }));
      setOverridePrice(Object.fromEntries(d.price_overrides.map(o => [o.menu_item_id, o.price_paise == null ? "" : String(o.price_paise / 100)])));
    } catch (e) { setError(errMsg(e)); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
    void apiFetch<RestaurantStaffMember[]>(`/restaurants/${id}/staff`).then(setStaff).catch(() => undefined);
    const stored = Number(localStorage.getItem("nahiq_outlet_id") || "");
    if (stored) { setSelected(stored); void loadDetail(id, stored); }
  }, [load, loadDetail]);

  function select(oid: number | null) {
    setSelected(oid);
    if (oid) { localStorage.setItem("nahiq_outlet_id", String(oid)); void loadDetail(rid, oid); }
    else { localStorage.removeItem("nahiq_outlet_id"); setDetail(null); }
  }

  async function create() {
    if (!rid) return;
    setBusy(true);
    try {
      await apiFetch(`/restaurants/${rid}/outlets`, { method: "POST", body: JSON.stringify(form) });
      setForm({ name: "", address: "", city: "", phone: "", pickup_counter: "", pickup_instructions: "" });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function saveSettings() {
    if (!selected) return;
    setBusy(true);
    try {
      const d = await apiFetch<OutletDetail>(`/restaurants/${rid}/outlets/${selected}`, { method: "PATCH", body: JSON.stringify(edit) });
      setDetail(d); void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function saveHours() {
    if (!selected) return;
    setBusy(true);
    try {
      const d = await apiFetch<OutletDetail>(`/restaurants/${rid}/outlets/${selected}/hours`, { method: "PUT", body: JSON.stringify({ hours }) });
      setDetail(d);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function saveOverride(item: MenuItem, available: boolean) {
    if (!selected) return;
    const raw = (overridePrice[item.id] ?? "").trim();
    try {
      await apiFetch(`/restaurants/${rid}/outlets/${selected}/overrides`, {
        method: "PUT",
        body: JSON.stringify({ menu_item_id: item.id, price_paise: raw === "" ? null : Math.round(Number(raw) * 100), is_available: available }),
      });
      void loadDetail(rid, selected);
    } catch (e) { setError(errMsg(e)); }
  }

  async function assignStaff() {
    if (!selected || !assignUser) return;
    try {
      await apiFetch(`/restaurants/${rid}/outlets/${selected}/staff`, { method: "POST", body: JSON.stringify({ user_id: Number(assignUser), role: assignRole }) });
      void loadDetail(rid, selected);
    } catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Outlet Management</h1>
      <p className="text-sm text-muted">Extra outlets are plan-gated: Starter allows 1 outlet total (the restaurant itself), Growth 3, Pro 10. A second outlet on Starter is refused by the server with a clear message. Select an outlet below to manage its prices, hours, capacity, pickup counter and staff — Orders and Reports scope to the selected outlet.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Add outlet</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><Label>Name</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Anna Nagar branch" /></div>
          <div><Label>Phone</Label><Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
          <div><Label>Address</Label><Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
          <div><Label>City</Label><Input value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></div>
          <div><Label>Pickup counter</Label><Input value={form.pickup_counter} onChange={e => setForm({ ...form, pickup_counter: e.target.value })} placeholder="e.g. Counter 2" /></div>
          <div><Label>Pickup instructions</Label><Input value={form.pickup_instructions} onChange={e => setForm({ ...form, pickup_instructions: e.target.value })} placeholder="e.g. Ask at Counter 2, show OTP" /></div>
        </div>
        <Button className="mt-3" disabled={!form.name || busy} onClick={() => void create()}>{busy ? "Adding…" : "Add outlet"}</Button>
      </Card>
      {outlets.length ? (
        <Card className="p-4">
          <div className="mb-3 flex items-center gap-3">
            <Label>Dashboard outlet scope</Label>
            <Select value={selected ? String(selected) : ""} placeholder="All outlets" onValueChange={v => select(v ? Number(v) : null)} options={[{ value: "", label: "All outlets" }, ...outlets.map(o => ({ value: String(o.id), label: o.name }))]} />
          </div>
          <Table head={["Outlet", "Address", "City", "Phone", "Pickup counter", "Active"]}>
            {outlets.map(o => (
              <tr key={o.id} className="cursor-pointer border-b border-line hover:bg-lavender/40" onClick={() => select(o.id)}>
                <td className="px-3 py-2 font-bold">{o.name}{selected === o.id ? " ✓" : ""}</td>
                <td className="px-3 py-2">{o.address ?? "—"}</td>
                <td className="px-3 py-2">{o.city ?? "—"}</td>
                <td className="px-3 py-2">{o.phone ?? "—"}</td>
                <td className="px-3 py-2">{o.pickup_counter ?? "—"}</td>
                <td className="px-3 py-2">{o.is_active ? "Yes" : "No"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No extra outlets" hint="This restaurant is its own outlet. Add a branch above when your plan allows it." />}

      {detail && selected && (
        <>
          <Card className="p-4">
            <h2 className="font-extrabold">{detail.name} — pickup &amp; capacity</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div><Label>Pickup counter</Label><Input value={edit.pickup_counter} onChange={e => setEdit({ ...edit, pickup_counter: e.target.value })} /></div>
              <div><Label>Pickup instructions</Label><Input value={edit.pickup_instructions} onChange={e => setEdit({ ...edit, pickup_instructions: e.target.value })} /></div>
              <div><Label>Slot capacity (orders per pickup slot)</Label><Input type="number" value={edit.slot_capacity} onChange={e => setEdit({ ...edit, slot_capacity: Number(e.target.value) })} /></div>
              <div><Label>Max concurrent orders</Label><Input type="number" value={edit.max_concurrent_orders} onChange={e => setEdit({ ...edit, max_concurrent_orders: Number(e.target.value) })} /></div>
              <div><Label>Max orders per 15 min (enforced per outlet)</Label><Input type="number" value={edit.max_orders_per_15min} onChange={e => setEdit({ ...edit, max_orders_per_15min: Number(e.target.value) })} /></div>
            </div>
            <Button className="mt-3" disabled={busy} onClick={() => void saveSettings()}>Save outlet settings</Button>
            <p className="mt-2 text-sm text-muted">Outlet analytics: orders, revenue and acceptance for this outlet are on the Reports page (filter by outlet).</p>
          </Card>

          <Card className="p-4">
            <h2 className="font-extrabold">Hours for {detail.name}</h2>
            <p className="text-sm text-muted">When no hours are set for a day, the restaurant hours apply.</p>
            <div className="mt-3 space-y-2">
              {hours.map((h, i) => (
                <div key={h.day_of_week} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-sm font-bold">{DAYS[i]}</span>
                  <Input type="time" className="w-32" value={h.open_time} disabled={h.is_closed} onChange={e => setHours(hours.map((x, j) => j === i ? { ...x, open_time: e.target.value } : x))} />
                  <Input type="time" className="w-32" value={h.close_time} disabled={h.is_closed} onChange={e => setHours(hours.map((x, j) => j === i ? { ...x, close_time: e.target.value } : x))} />
                  <Toggle checked={h.is_closed} onChange={v => setHours(hours.map((x, j) => j === i ? { ...x, is_closed: v } : x))} label="Closed" />
                </div>
              ))}
            </div>
            <Button className="mt-3" disabled={busy} onClick={() => void saveHours()}>Save hours</Button>
          </Card>

          <Card className="p-4">
            <h2 className="font-extrabold">Menu price overrides for {detail.name}</h2>
            <p className="text-sm text-muted">Leave the price blank to use the menu price. Orders from this outlet are charged the override price.</p>
            <Table head={["Item", "Menu price", "Outlet price (₹)", "Available here", ""]}>
              {menu.map(item => {
                const ov = detail.price_overrides.find(o => Number(o.menu_item_id) === Number(item.id));
                return (
                  <tr key={item.id} className="border-b border-line">
                    <td className="px-3 py-2 font-bold">{item.name}</td>
                    <td className="px-3 py-2">₹{(item.price_paise / 100).toFixed(0)}</td>
                    <td className="px-3 py-2"><Input className="w-24" placeholder="—" value={overridePrice[item.id] ?? ""} onChange={e => setOverridePrice({ ...overridePrice, [item.id]: e.target.value })} /></td>
                    <td className="px-3 py-2">{ov ? (ov.is_available ? "Yes" : "No") : "Yes (menu)"}</td>
                    <td className="px-3 py-2">
                      <Button className="px-2 py-1 text-xs" onClick={() => void saveOverride(item, true)}>Save</Button>{" "}
                      <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void saveOverride(item, false)}>Hide here</Button>
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Card>

          <Card className="p-4">
            <h2 className="font-extrabold">Staff at {detail.name}</h2>
            {detail.staff.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {detail.staff.map(s => {
                  const m = staff.find(x => x.user_id === s.user_id);
                  return <li key={s.user_id}>User #{s.user_id}{m ? ` — ${m.full_name ?? m.email}` : ""} · {s.role}</li>;
                })}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No staff assigned to this outlet yet.</p>}
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div><Label>Staff member</Label><Select value={assignUser} placeholder="Choose staff" onValueChange={setAssignUser} options={staff.map(s => ({ value: String(s.user_id), label: `${s.full_name ?? s.email} (${s.role})` }))} /></div>
              <div><Label>Outlet role</Label><Select value={assignRole} onValueChange={setAssignRole} options={[{ value: "staff", label: "Staff" }, { value: "manager", label: "Manager" }, { value: "cashier", label: "Cashier" }, { value: "kds", label: "KDS" }]} /></div>
              <Button disabled={!assignUser} onClick={() => void assignStaff()}>Assign to outlet</Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
