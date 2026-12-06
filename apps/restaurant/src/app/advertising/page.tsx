"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type AdCampaign, type AdPackage, type Zone } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";
import UploadField from "@/components/UploadField";

export default function AdvertisingPage() {
  const [rid, setRid] = useState("");
  const [packages, setPackages] = useState<AdPackage[]>([]);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ package_code: "featured", zone_id: "", starts_at: "", creative_url: "" });

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const [pkgs, camps, zs] = await Promise.all([
        authedApi().listAdPackages(),
        authedApi().listAdCampaigns(id),
        authedApi().listZones().catch(() => []),
      ]);
      setPackages(pkgs); setCampaigns(camps); setZones(zs); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  const selectedPackage = packages.find(p => p.code === form.package_code);

  async function submit() {
    if (!rid || !selectedPackage) return;
    setBusy(true);
    try {
      await authedApi().createAdCampaign({
        restaurant_id: Number(rid),
        package_code: form.package_code,
        zone_id: form.package_code === "zone_sponsor" && form.zone_id ? form.zone_id : undefined,
        starts_at: form.starts_at || undefined,
        creative_url: form.creative_url || undefined,
        demo_payment: true,
      });
      setForm({ package_code: "featured", zone_id: "", starts_at: "", creative_url: "" });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function cancel(id: number) {
    try { await authedApi().cancelAdCampaign(id); void load(rid); }
    catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Advertising</h1>
      <p className="text-sm text-muted">Featured and sponsored listings put your restaurant at the top of Home and Explore, labelled “Sponsored” in the app. Every campaign is reviewed by NahiQ before it goes live — nothing appears until an admin approves it. No ads ever appear in cart, checkout, payment or order-tracking screens.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {packages.map(p => (
          <Card key={p.code} className={`p-4 ${form.package_code === p.code ? "ring-2 ring-primary" : ""}`}>
            <h2 className="font-extrabold">{p.name}</h2>
            <p className="mt-1 text-sm text-muted">{p.description}</p>
            <p className="mt-2 text-lg font-extrabold">{inr(p.price_paise)} <span className="text-sm font-semibold text-muted">/ {p.duration_days} days</span></p>
            <Button variant={form.package_code === p.code ? "primary" : "outline"} className="mt-3" onClick={() => setForm({ ...form, package_code: p.code })}>Select</Button>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <h2 className="font-extrabold">Create a campaign — {selectedPackage?.name ?? "choose a package above"}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {form.package_code === "zone_sponsor" && (
            <div><Label>Zone</Label><Select value={form.zone_id} onValueChange={v => setForm({ ...form, zone_id: v })} options={zones.map(z => ({ value: z.id, label: `${z.name}${z.area ? ` — ${z.area}` : ""}` }))} placeholder="Choose a zone" /></div>
          )}
          <div><Label>Start date (optional — defaults to now)</Label><Input type="datetime-local" value={form.starts_at} onChange={e => setForm({ ...form, starts_at: e.target.value })} /></div>
          <div className="sm:col-span-2"><UploadField restaurantId={rid} kind="ad" label="Creative (image)" value={form.creative_url} onChange={v => setForm({ ...form, creative_url: v })} /></div>
        </div>
        {selectedPackage && (
          <p className="mt-2 text-sm text-muted">Price: {inr(selectedPackage.price_paise)} for {selectedPackage.duration_days} days. <strong>Demo payment — no real money moves</strong> until a live payment gateway is configured; the campaign is then submitted for NahiQ approval.</p>
        )}
        <Button className="mt-3" disabled={!selectedPackage || busy || (form.package_code === "zone_sponsor" && !form.zone_id)} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit for approval"}</Button>
      </Card>

      {campaigns.length ? (
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">Your campaigns</h2>
          <Table head={["Package", "Status", "Window", "Payment", "Impressions", "Clicks", "Menu visits", ""]}>
            {campaigns.map(c => (
              <tr key={c.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{c.package_name}{c.creative_url ? <span className="ml-2 text-xs text-muted">🖼 creative</span> : null}</td>
                <td className="px-3 py-2">{c.status}{c.is_live ? " · LIVE" : ""}{c.review_reason ? <><br /><span className="text-xs text-muted">{c.review_reason}</span></> : null}</td>
                <td className="px-3 py-2">{c.starts_at ? new Date(c.starts_at).toLocaleDateString("en-IN") : "—"} → {c.ends_at ? new Date(c.ends_at).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-3 py-2">{c.payment_status === "demo" ? "Demo (no money moved)" : c.payment_status}</td>
                <td className="px-3 py-2">{c.impressions}</td>
                <td className="px-3 py-2">{c.clicks}</td>
                <td className="px-3 py-2">{c.menu_visits}</td>
                <td className="px-3 py-2">{["pending_approval", "approved", "active"].includes(c.status) ? <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void cancel(c.id)}>Cancel</Button> : null}</td>
              </tr>
            ))}
          </Table>
          <p className="mt-2 text-xs text-muted">Impressions, clicks and menu visits are real events recorded from the mobile app — never estimated or fabricated.</p>
        </Card>
      ) : <Empty title="No campaigns yet" hint="Pick a package above and submit your first campaign for approval." />}
    </div>
  );
}
