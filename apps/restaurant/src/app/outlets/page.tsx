"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, authedApi, errMsg } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { Button, Card, Empty, ErrorBox, Input, Label, Spinner, Table } from "@/components/ui";

type Outlet = { id: number; name: string; address?: string | null; city?: string | null; phone?: string | null; is_active: boolean };

export default function OutletsPage() {
  const [rid, setRid] = useState("");
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", address: "", city: "", phone: "" });

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const r = await authedApi().getRestaurant(id);
      setOutlets(((r as unknown as { outlets?: Outlet[] }).outlets ?? []) as Outlet[]);
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  async function create() {
    if (!rid) return;
    setBusy(true);
    try {
      await apiFetch(`/restaurants/${rid}/outlets`, { method: "POST", body: JSON.stringify(form) });
      setForm({ name: "", address: "", city: "", phone: "" });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Outlet Management</h1>
      <p className="text-sm text-muted">Extra outlets are plan-gated: Starter allows 1 outlet total (the restaurant itself), Growth 3, Pro 10. A second outlet on Starter is refused by the server with a clear message.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Add outlet</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><Label>Name</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Anna Nagar branch" /></div>
          <div><Label>Phone</Label><Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
          <div><Label>Address</Label><Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
          <div><Label>City</Label><Input value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></div>
        </div>
        <Button className="mt-3" disabled={!form.name || busy} onClick={() => void create()}>{busy ? "Adding…" : "Add outlet"}</Button>
      </Card>
      {outlets.length ? (
        <Card className="p-4">
          <Table head={["Outlet", "Address", "City", "Phone", "Active"]}>
            {outlets.map(o => (
              <tr key={o.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{o.name}</td>
                <td className="px-3 py-2">{o.address ?? "—"}</td>
                <td className="px-3 py-2">{o.city ?? "—"}</td>
                <td className="px-3 py-2">{o.phone ?? "—"}</td>
                <td className="px-3 py-2">{o.is_active ? "Yes" : "No"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No extra outlets" hint="This restaurant is its own outlet. Add a branch above when your plan allows it." />}
    </div>
  );
}
