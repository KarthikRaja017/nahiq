"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, authedApi, errMsg, type ScopedRestaurant, type StaffUser } from "@/lib/api";
import { Badge, Button, Card, Dialog, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

const PLANS = ["Starter", "Growth", "Premium"];

export default function RestaurantsPage() {
  const [list, setList] = useState<ScopedRestaurant[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [q, setQ] = useState("");
  const [city, setCity] = useState("ALL");
  const [area, setArea] = useState("");
  const [verification, setVerification] = useState("ALL");
  const [fssai, setFssai] = useState("ALL");
  const [active, setActive] = useState("ALL");
  const [plan, setPlan] = useState("ALL");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [sel, setSel] = useState<ScopedRestaurant | null>(null);
  const [kamId, setKamId] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [renewUntil, setRenewUntil] = useState("");
  const [renewDoc, setRenewDoc] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (verification !== "ALL") params.verification_status = verification;
      if (fssai !== "ALL") params.fssai_status = fssai;
      if (active !== "ALL") params.is_active = active === "ACTIVE" ? "true" : "false";
      if (plan !== "ALL") params.plan = plan;
      if (area.trim()) params.area = area.trim();
      const [rows, st] = await Promise.all([
        authedApi().adminRestaurants(params),
        authedApi().listStaff().catch(() => [] as StaffUser[]),
      ]);
      setList(rows); setStaff(st); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [verification, fssai, active, plan, area]);
  useEffect(() => { void load(); }, [load]);

  const cities = useMemo(() => ["ALL", ...new Set(list.map(r => r.city))], [list]);
  const shown = list.filter(r =>
    (city === "ALL" || r.city === city) &&
    (q === "" || `${r.name} ${r.city} ${r.cuisine_type ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const kams = staff.filter(u => u.role === "key_account_manager");

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try { await fn(); setSel(null); setRejectReason(""); await load(); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Restaurants</h1>
      <p className="text-sm text-muted">All restaurants in your scope — GET /admin/restaurants with server-side filters. Quick actions: Approve / Reject, Assign KAM, Activate / Suspend, FSSAI doc &amp; renewal.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Search name, city, cuisine…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="w-40"><Select value={city} onValueChange={setCity} options={cities.map(c => ({ value: c, label: c === "ALL" ? "Any city" : c }))} /></div>
        <div className="w-44"><Select value={verification} onValueChange={setVerification} options={[{ value: "ALL", label: "Any verification" }, { value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }, { value: "suspended_fssai_expired", label: "Suspended (FSSAI)" }]} /></div>
        <div className="w-44"><Select value={fssai} onValueChange={setFssai} options={[{ value: "ALL", label: "Any FSSAI" }, { value: "valid", label: "FSSAI valid" }, { value: "expiring_soon", label: "FSSAI expiring soon" }, { value: "expired", label: "FSSAI expired" }]} /></div>
        <div className="w-36"><Select value={active} onValueChange={setActive} options={[{ value: "ALL", label: "Active / paused" }, { value: "ACTIVE", label: "Active" }, { value: "PAUSED", label: "Paused" }]} /></div>
        <div className="w-40"><Select value={plan} onValueChange={setPlan} options={[{ value: "ALL", label: "Any plan" }, ...PLANS.map(p => ({ value: p, label: p }))]} /></div>
        <Input className="w-36" placeholder="Area…" value={area} onChange={e => setArea(e.target.value)} />
      </div>
      {shown.length ? (
        <Card className="p-2"><Table head={["Restaurant", "City", "Verification", "FSSAI", "Plan", "Active", ""]}>
          {shown.map(r => (
            <tr key={r.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{r.name}<p className="text-xs font-normal text-muted">{r.address ?? r.area ?? ""}</p></td>
              <td className="px-3 py-2">{r.city}</td>
              <td className="px-3 py-2"><Badge status={r.verification_status === "approved" ? "approved" : r.verification_status === "rejected" ? "REJECTED" : "pending"}>{r.verification_status ?? "pending"}</Badge></td>
              <td className="px-3 py-2"><Badge status={r.fssai_status === "valid" ? "approved" : r.fssai_status === "expired" ? "REJECTED" : "pending"}>{r.fssai_status ?? "—"}</Badge><p className="text-xs text-muted">{r.fssai_valid_until ?? ""}</p></td>
              <td className="px-3 py-2">{r.subscription_plan ?? "—"}</td>
              <td className="px-3 py-2">{r.is_active ? "Yes" : "No"}</td>
              <td className="px-3 py-2"><Button variant="outline" className="px-2 py-1 text-xs" onClick={() => { setSel(r); setKamId(""); setRenewUntil(""); setRenewDoc(""); }}>Details</Button></td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No restaurants found" hint="Try a different search or filter — or nothing in your scope matches." />}
      <Dialog open={!!sel} onOpenChange={v => !v && setSel(null)} title={sel?.name ?? ""} wide>
        {sel && <div className="space-y-3 text-sm">
          <p><b>City:</b> {sel.city} · {sel.area ?? ""}</p><p><b>Address:</b> {sel.address ?? "—"}</p>
          <p><b>Cuisine:</b> {sel.cuisine_type ?? "—"}</p><p><b>Description:</b> {sel.description ?? "—"}</p>
          <p><b>Verified:</b> {sel.is_verified ? "Yes" : "No"} · <b>Active:</b> {sel.is_active ? "Yes" : "No"}</p>
          <p><b>FSSAI:</b> {sel.fssai_license_number ?? "—"} · valid until {sel.fssai_valid_until ?? "—"} ({sel.fssai_status ?? "—"})
            {sel.fssai_document_url ? <> · <a className="font-bold text-royal underline" href={sel.fssai_document_url} target="_blank" rel="noreferrer">View certificate</a></> : ""}</p>
          {sel.rejection_reason && <p className="rounded-xl bg-red-50 px-3 py-2 text-red-800"><b>Rejection reason:</b> {sel.rejection_reason}</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void act(() => authedApi().verifyRestaurant(sel.id, true))}>Approve</Button>
            <Button variant="danger" disabled={busy} onClick={() => void act(() => authedApi().verifyRestaurant(sel.id, false, rejectReason || undefined))}>Reject</Button>
            <Button variant="outline" disabled={busy} onClick={() => void act(() => authedApi().setRestaurantActive(sel.id, !sel.is_active))}>{sel.is_active ? "Suspend" : "Activate"}</Button>
          </div>
          <div><Label>Rejection reason (used when rejecting)</Label><Input value={rejectReason} onChange={e => setRejectReason(e.target.value)} placeholder="e.g. FSSAI document unclear" /></div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1"><Label>Assign KAM</Label>
              <Select value={kamId} onValueChange={setKamId} options={[{ value: "", label: "Choose a KAM…" }, ...kams.map(k => ({ value: String(k.id), label: `${k.full_name ?? k.email} (${k.email})` }))]} placeholder="Choose a KAM…" /></div>
            <Button variant="outline" disabled={!kamId || busy} onClick={() => void act(() => authedApi().createKamMapping({ kam_user_id: Number(kamId), restaurant_id: sel.id }))}>Assign</Button>
          </div>
          <div className="rounded-2xl border border-line p-3">
            <p className="font-bold">FSSAI renewal (admin)</p>
            <p className="text-xs text-muted">Renewing sends the restaurant back to the verification queue (pending) — it re-activates only after approval.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div><Label>New valid until</Label><Input type="date" value={renewUntil} onChange={e => setRenewUntil(e.target.value)} /></div>
              <div><Label>Certificate URL</Label><Input value={renewDoc} onChange={e => setRenewDoc(e.target.value)} placeholder="https://…" /></div>
            </div>
            <Button className="mt-2" variant="outline" disabled={!renewUntil || busy} onClick={() => void act(() => apiFetch(`/restaurants/${sel.id}/fssai`, { method: "PATCH", body: JSON.stringify({ fssai_valid_until: renewUntil, fssai_document_url: renewDoc || undefined }) }))}>Submit renewal</Button>
          </div>
        </div>}
      </Dialog>
    </div>
  );
}
