"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, roleLabel, type City, type KamMapping, type ScopedRestaurant, type StaffUser } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

type NewStaffRole = "city_manager" | "key_account_manager" | "super_admin";

export default function StaffPage() {
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [restaurants, setRestaurants] = useState<ScopedRestaurant[]>([]);
  const [mappings, setMappings] = useState<KamMapping[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState(""); const [phone, setPhone] = useState("");
  const [role, setRole] = useState<NewStaffRole>("city_manager"); const [cityId, setCityId] = useState("");
  const [busy, setBusy] = useState(false); const [formError, setFormError] = useState("");
  const [mapKam, setMapKam] = useState(""); const [mapRest, setMapRest] = useState("");
  const [mapBusy, setMapBusy] = useState(false); const [mapError, setMapError] = useState(""); const [mapDone, setMapDone] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c, r, m] = await Promise.all([
        authedApi().listStaff(), authedApi().listCities(),
        authedApi().myRestaurants(), authedApi().listKamMappings(),
      ]);
      setStaff(s); setCities(c); setRestaurants(r); setMappings(m); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function createStaff(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setFormError("");
    try {
      await authedApi().createStaff({
        email: email.trim(), password, full_name: fullName.trim() || undefined,
        phone: phone.trim() || undefined, role,
        city_id: role === "city_manager" ? Number(cityId) : undefined,
      });
      setEmail(""); setPassword(""); setFullName(""); setPhone(""); setCityId(""); void load();
    } catch (e2) { setFormError(errMsg(e2)); } finally { setBusy(false); }
  }
  async function createMapping(e: React.FormEvent) {
    e.preventDefault(); setMapBusy(true); setMapError(""); setMapDone("");
    try {
      await authedApi().createKamMapping({ kam_user_id: Number(mapKam), restaurant_id: Number(mapRest) });
      setMapDone("Restaurant mapped to the KAM."); void load();
    } catch (e2) { setMapError(errMsg(e2)); } finally { setMapBusy(false); }
  }
  async function unmap(m: KamMapping) {
    try { await authedApi().deleteKamMapping(m.id); void load(); }
    catch (e) { setMapError(errMsg(e)); }
  }
  const kams = staff.filter(s => s.role === "key_account_manager");
  const kamName = (id: number) => staff.find(s => s.id === id)?.email ?? `#${id}`;
  const restName = (id: number) => restaurants.find(r => r.id === id)?.name ?? `#${id}`;

  if (loading) return <Spinner />;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Staff &amp; Roles</h1>
        <p className="text-sm text-muted">Super Admin only. Only a Super Admin creates City Managers, KAMs and other Super Admins (POST /admin/staff) — staff roles cannot self-register.</p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      <Card className="p-5">
        <h2 className="font-extrabold">Create staff account</h2>
        <form onSubmit={createStaff} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Email</Label><Input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="manager.madurai@nahiq.demo" /></div>
            <div><Label>Password</Label><Input type="password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} placeholder="min. 6 characters" /></div>
            <div><Label>Full name</Label><Input value={fullName} onChange={e => setFullName(e.target.value)} /></div>
            <div><Label>Phone</Label><Input type="tel" value={phone} onChange={e => setPhone(e.target.value)} /></div>
            <div><Label>Role</Label><Select value={role} onValueChange={v => setRole(v as NewStaffRole)} options={[{ value: "city_manager", label: "City Manager" }, { value: "key_account_manager", label: "Key Account Manager" }, { value: "super_admin", label: "Super Admin" }]} /></div>
            {role === "city_manager" && <div><Label>City (required for City Manager)</Label><Select value={cityId} onValueChange={setCityId} options={cities.map(c => ({ value: String(c.id), label: c.name }))} placeholder={cities.length ? "Choose a city" : "No cities — add one on /cities first"} /></div>}
          </div>
          {formError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>}
          <Button type="submit" disabled={busy || (role === "city_manager" && !cityId)}>{busy ? "Creating…" : "Create staff account"}</Button>
        </form>
      </Card>

      {staff.length ? (
        <Card className="p-2"><Table head={["Staff", "Role", "City", "Mapped restaurants"]}>
          {staff.map(s => (
            <tr key={s.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{s.full_name ?? "—"}<p className="text-xs font-normal text-muted">{s.email}</p></td>
              <td className="px-3 py-2">{roleLabel(s.role)}</td>
              <td className="px-3 py-2">{s.city_name ?? "—"}</td>
              <td className="px-3 py-2 text-xs">{s.role === "key_account_manager" ? (s.restaurant_ids?.length ? s.restaurant_ids.map(restName).join(", ") : "None mapped") : "—"}</td>
            </tr>))}
        </Table></Card>
      ) : !error && <Empty title="No staff accounts yet" hint="Create the first City Manager or KAM above." />}

      <Card className="p-5">
        <h2 className="font-extrabold">Map restaurants to a KAM</h2>
        <p className="text-sm text-muted">POST / DELETE /admin/kam-mappings (Super Admin only). A KAM sees only the restaurants mapped to them.</p>
        <form onSubmit={createMapping} className="mt-3 flex flex-wrap items-end gap-3">
          <div className="w-64"><Label>KAM</Label><Select value={mapKam} onValueChange={setMapKam} options={kams.map(k => ({ value: String(k.id), label: `${k.full_name ?? k.email} (${k.email})` }))} placeholder={kams.length ? "Choose a KAM" : "No KAMs yet"} /></div>
          <div className="w-64"><Label>Restaurant</Label><Select value={mapRest} onValueChange={setMapRest} options={restaurants.map(r => ({ value: String(r.id), label: `${r.name} — ${r.city}` }))} placeholder="Choose a restaurant" /></div>
          <Button type="submit" disabled={mapBusy || !mapKam || !mapRest}>{mapBusy ? "Mapping…" : "Map restaurant"}</Button>
        </form>
        {mapError && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{mapError}</p>}
        {mapDone && <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{mapDone}</p>}
        {mappings.length ? (
          <div className="mt-4"><Table head={["KAM", "Restaurant", ""]}>
            {mappings.map(m => (
              <tr key={m.id} className="border-b border-line">
                <td className="px-3 py-2">{kamName(m.kam_user_id)}</td>
                <td className="px-3 py-2">{restName(m.restaurant_id)}</td>
                <td className="px-3 py-2"><Button variant="danger" className="px-2 py-1 text-xs" onClick={() => void unmap(m)}>Unmap</Button></td>
              </tr>))}
          </Table></div>
        ) : <p className="mt-4 text-sm text-muted">No KAM mappings yet.</p>}
      </Card>
    </div>
  );
}
