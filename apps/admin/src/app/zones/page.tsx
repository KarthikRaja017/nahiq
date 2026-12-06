"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Zone, type ZonePickupPoint } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Dialog, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

const TYPES = ["college", "it_park", "corporate", "food_court", "other"];

/** Phase 3 Admin Zone Management: create/edit zones, manage pickup points,
 * assign/remove restaurants, set zone rules, zone banner image. */
export default function ZonesPage() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [selected, setSelected] = useState<(Zone & { restaurants?: number[] }) | null>(null);
  const [points, setPoints] = useState<ZonePickupPoint[]>([]);
  const [zoneOffers, setZoneOffers] = useState<{ id: number; name: string; discount_type: string; discount_value: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"zone" | "point" | null>(null);
  const [form, setForm] = useState({ name: "", type: "college", city: "Chennai", area: "", hours: "", maxOrders: "", banner_image_url: "" });
  const [pointForm, setPointForm] = useState({ name: "", latitude: "", longitude: "", instructions: "" });
  const [assignRid, setAssignRid] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try { setZones(await authedApi().listZones()); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function selectZone(z: Zone) {
    try {
      const detail = await authedApi().getZone(z.id);
      setSelected(detail);
      const [pts, offers] = await Promise.all([
        authedApi().listZonePickupPoints(z.id),
        authedApi().zoneOffers(z.id).catch(() => []),
      ]);
      setPoints(pts);
      setZoneOffers(offers.map((o) => ({ id: o.id, name: o.name, discount_type: o.discount_type, discount_value: o.discount_value })));
    } catch (e) { setError(errMsg(e)); }
  }

  async function createZone() {
    setBusy(true);
    try {
      const rules: Record<string, unknown> = {};
      if (form.hours) rules.hours = form.hours;
      if (form.maxOrders) rules.max_orders = parseInt(form.maxOrders, 10);
      const z = await authedApi().createZone({
        name: form.name, type: form.type, city: form.city || undefined, area: form.area || undefined,
        operating_rules: Object.keys(rules).length ? rules : undefined,
        banner_image_url: form.banner_image_url || undefined,
      });
      setForm({ name: "", type: "college", city: "Chennai", area: "", hours: "", maxOrders: "", banner_image_url: "" });
      setDialog(null);
      await load();
      await selectZone(z);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function createPoint() {
    if (!selected) return;
    setBusy(true);
    try {
      await authedApi().createZonePickupPoint(selected.id, {
        name: pointForm.name,
        latitude: pointForm.latitude ? parseFloat(pointForm.latitude) : undefined,
        longitude: pointForm.longitude ? parseFloat(pointForm.longitude) : undefined,
        instructions: pointForm.instructions || undefined,
      });
      setPointForm({ name: "", latitude: "", longitude: "", instructions: "" });
      setDialog(null);
      await selectZone(selected);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function assignRestaurant() {
    if (!selected || !assignRid) return;
    setBusy(true);
    try {
      await authedApi().mapRestaurantToZone(selected.id, Number(assignRid));
      setAssignRid("");
      await selectZone(selected);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function removeRestaurant(rid: number) {
    if (!selected) return;
    try { await authedApi().unmapRestaurantFromZone(selected.id, rid); await selectZone(selected); }
    catch (e) { setError(errMsg(e)); }
  }

  async function deletePoint(pid: string) {
    if (!selected) return;
    try { await authedApi().deleteZonePickupPoint(selected.id, pid); await selectZone(selected); }
    catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Zones</h1>
        <Button onClick={() => setDialog("zone")}>+ New zone</Button>
      </div>
      <p className="text-sm text-muted">Zones are discovery scopes (college, IT park, food court…). Each zone has named pickup points, operating rules, assigned restaurants and zone-specific offers.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">All zones</h2>
          {zones.length ? (
            <Table head={["Name", "Type", "City / Area", ""]}>
              {zones.map((z) => (
                <tr key={z.id} className={`border-b border-line ${selected?.id === z.id ? "bg-lavender/50" : ""}`}>
                  <td className="px-3 py-2 font-bold">{z.name}</td>
                  <td className="px-3 py-2">{z.type}</td>
                  <td className="px-3 py-2">{[z.city, z.area].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="px-3 py-2"><Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void selectZone(z)}>Manage</Button></td>
                </tr>
              ))}
            </Table>
          ) : <Empty title="No zones yet" hint="Create your first zone — e.g. a college campus or IT park." />}
        </Card>

        {selected ? (
          <Card className="space-y-4 p-4">
            <h2 className="font-extrabold">{selected.name}</h2>
            {selected.banner_image_url ? <img src={selected.banner_image_url} alt={`${selected.name} banner`} className="h-28 w-full rounded-xl object-cover" /> : null}
            <p className="text-sm text-muted">
              Rules: {JSON.stringify(selected.operating_rules ?? {})} · Restaurants in zone: {selected.restaurants?.length ?? "—"}
            </p>
            <div>
              <h3 className="font-bold">Pickup points</h3>
              {points.length ? (
                <ul className="mt-2 space-y-1 text-sm">
                  {points.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span><b>{p.name}</b>{p.instructions ? ` — ${p.instructions}` : ""}{p.latitude != null ? ` (${p.latitude.toFixed(4)}, ${p.longitude?.toFixed(4)})` : ""}</span>
                      <Button variant="outline" className="px-2 py-0.5 text-xs" onClick={() => void deletePoint(p.id)}>Remove</Button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-muted">No pickup points yet.</p>}
              <Button variant="outline" className="mt-2 px-3 py-1 text-xs" onClick={() => setDialog("point")}>+ Add pickup point</Button>
            </div>
            <div>
              <h3 className="font-bold">Assign a restaurant</h3>
              <div className="mt-2 flex gap-2">
                <Input type="number" value={assignRid} onChange={(e) => setAssignRid(e.target.value)} placeholder="Restaurant ID" />
                <Button disabled={busy || !assignRid} onClick={() => void assignRestaurant()}>Assign</Button>
              </div>
              {selected.restaurants?.length ? (
                <ul className="mt-2 space-y-1 text-sm">
                  {selected.restaurants.map((rid) => (
                    <li key={rid} className="flex items-center justify-between"><span>Restaurant #{rid}</span>
                      <Button variant="outline" className="px-2 py-0.5 text-xs" onClick={() => void removeRestaurant(rid)}>Remove</Button></li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div>
              <h3 className="font-bold">Zone offers</h3>
              {zoneOffers.length ? (
                <ul className="mt-2 space-y-1 text-sm">
                  {zoneOffers.map((o) => (
                    <li key={o.id}>{o.name} — {o.discount_type === "percent" ? `${o.discount_value}% off` : `${inr(o.discount_value)} off`}</li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-muted">No zone-specific offers yet — create an offer scoped to this zone.</p>}
            </div>
          </Card>
        ) : <Empty title="Select a zone" hint="Pick a zone on the left to manage its pickup points, restaurants and rules." />}
      </div>

      <Dialog open={dialog === "zone"} onOpenChange={(v) => { if (!v) setDialog(null); }} title="New zone">
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. SRM Campus" /></div>
          <div><Label>Type</Label><Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })} options={TYPES.map((t) => ({ value: t, label: t }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>City</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div><Label>Area</Label><Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Hours (e.g. 08:00-21:00)</Label><Input value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></div>
            <div><Label>Max orders (per zone rule)</Label><Input type="number" min="1" value={form.maxOrders} onChange={(e) => setForm({ ...form, maxOrders: e.target.value })} /></div>
          </div>
          <div><Label>Banner image URL</Label><Input value={form.banner_image_url} onChange={(e) => setForm({ ...form, banner_image_url: e.target.value })} placeholder="https://…/zone-banner.jpg" /></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button disabled={busy || !form.name.trim()} onClick={() => void createZone()}>Create zone</Button></div>
        </div>
      </Dialog>

      <Dialog open={dialog === "point"} onOpenChange={(v) => { if (!v) setDialog(null); }} title="Add pickup point">
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={pointForm.name} onChange={(e) => setPointForm({ ...pointForm, name: e.target.value })} placeholder="e.g. Gate 2 food court" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Latitude</Label><Input type="number" value={pointForm.latitude} onChange={(e) => setPointForm({ ...pointForm, latitude: e.target.value })} /></div>
            <div><Label>Longitude</Label><Input type="number" value={pointForm.longitude} onChange={(e) => setPointForm({ ...pointForm, longitude: e.target.value })} /></div>
          </div>
          <div><Label>Instructions</Label><Input value={pointForm.instructions} onChange={(e) => setPointForm({ ...pointForm, instructions: e.target.value })} placeholder="e.g. Meet at the Gate 2 food court counter" /></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button disabled={busy || !pointForm.name.trim()} onClick={() => void createPoint()}>Add point</Button></div>
        </div>
      </Dialog>
    </div>
  );
}
