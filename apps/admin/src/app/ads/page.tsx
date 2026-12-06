"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type AdCampaign, type AdPackage, type CampaignAnalytics } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

export default function AdsPage() {
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [packages, setPackages] = useState<AdPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<Record<number, string>>({});
  const [pkgEdit, setPkgEdit] = useState({ code: "featured", price_paise: "", duration_days: "" });
  const [platform, setPlatform] = useState<{ campaigns: CampaignAnalytics[]; totals: Record<string, number>; attribution_rule: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [camps, pkgs, plat] = await Promise.all([authedApi().adminListAds(), authedApi().listAdPackages(), authedApi().adminCampaignAnalytics().catch(() => null)]);
      setCampaigns(camps); setPackages(pkgs); setPlatform(plat); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function review(id: number, approved: boolean) {
    setBusy(true);
    try {
      await authedApi().reviewAdCampaign(id, approved, approved ? undefined : reason[id] || undefined);
      void load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function savePackage() {
    setBusy(true);
    try {
      await authedApi().updateAdPackage(pkgEdit.code, {
        price_paise: pkgEdit.price_paise ? Math.round(parseFloat(pkgEdit.price_paise) * 100) : undefined,
        duration_days: pkgEdit.duration_days ? parseInt(pkgEdit.duration_days, 10) : undefined,
      });
      setPkgEdit({ code: "featured", price_paise: "", duration_days: "" });
      void load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  const pending = campaigns.filter(c => c.status === "pending_approval");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Ad Management</h1>
      <p className="text-sm text-muted">No campaign goes live without approval here. Approved campaigns appear on Home and Explore labelled “Sponsored”. Performance numbers are real events recorded from the mobile app.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      {platform ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="p-4"><p className="text-sm text-muted">Campaigns</p><p className="text-xl font-extrabold">{platform.totals.campaigns}</p></Card>
          <Card className="p-4"><p className="text-sm text-muted">Impressions / Clicks</p><p className="text-xl font-extrabold">{platform.totals.impressions} / {platform.totals.clicks}</p></Card>
          <Card className="p-4"><p className="text-sm text-muted">Attributed orders</p><p className="text-xl font-extrabold">{platform.totals.attributed_orders}</p></Card>
          <Card className="p-4"><p className="text-sm text-muted">Attributed revenue / Spend</p><p className="text-xl font-extrabold">{inr(platform.totals.attributed_revenue_paise)} / {inr(platform.totals.spend_paise)}</p></Card>
        </div>
      ) : null}
      {platform ? (
        <Card className="p-4">
          <h2 className="font-extrabold">Performance across restaurants</h2>
          <p className="mt-1 text-xs text-muted">{platform.attribution_rule}</p>
          {platform.campaigns.length ? (
            <Table head={["Campaign", "Restaurant", "CTR", "Attributed orders", "Revenue", "Spend"]}>
              {platform.campaigns.map(a => (
                <tr key={a.campaign_id} className="border-b border-line">
                  <td className="px-3 py-2 font-bold">{a.package_name}</td>
                  <td className="px-3 py-2">#{a.restaurant_id}</td>
                  <td className="px-3 py-2">{a.ctr_percent}% ({a.clicks}/{a.impressions})</td>
                  <td className="px-3 py-2">{a.attributed_orders}</td>
                  <td className="px-3 py-2">{inr(a.attributed_revenue_paise)}</td>
                  <td className="px-3 py-2">{inr(a.spend_paise)}</td>
                </tr>
              ))}
            </Table>
          ) : <p className="mt-2 text-sm text-muted">No campaigns yet.</p>}
        </Card>
      ) : null}

      <Card className="p-4">
        <h2 className="font-extrabold">Pending approval ({pending.length})</h2>
        {pending.length ? (
          <Table head={["Campaign", "Restaurant", "Window", "Payment", "Creative", "Decision"]}>
            {pending.map(c => (
              <tr key={c.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{c.package_name}</td>
                <td className="px-3 py-2">#{c.restaurant_id}</td>
                <td className="px-3 py-2">{c.starts_at ? new Date(c.starts_at).toLocaleDateString("en-IN") : "—"} → {c.ends_at ? new Date(c.ends_at).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-3 py-2">{c.payment_status === "demo" ? "Demo (no money moved)" : c.payment_status}</td>
                <td className="px-3 py-2">{c.creative_url ? <a className="text-primary underline" href={c.creative_url} target="_blank" rel="noreferrer">Preview creative</a> : "—"}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-2">
                    <Input value={reason[c.id] ?? ""} onChange={e => setReason({ ...reason, [c.id]: e.target.value })} placeholder="Rejection reason (required to reject)" />
                    <div className="flex gap-2">
                      <Button className="px-3 py-1.5 text-xs" disabled={busy} onClick={() => void review(c.id, true)}>Approve</Button>
                      <Button variant="danger" className="px-3 py-1.5 text-xs" disabled={busy || !(reason[c.id] ?? "").trim()} onClick={() => void review(c.id, false)}>Reject</Button>
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        ) : <Empty title="Nothing pending" hint="New campaigns from restaurants appear here for review." />}
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 font-extrabold">All campaigns</h2>
        {campaigns.length ? (
          <Table head={["Package", "Restaurant", "Status", "Impressions", "Clicks", "Menu visits"]}>
            {campaigns.map(c => (
              <tr key={c.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{c.package_name}</td>
                <td className="px-3 py-2">#{c.restaurant_id}</td>
                <td className="px-3 py-2">{c.status}{c.is_live ? " · LIVE" : ""}{c.review_reason ? <><br /><span className="text-xs text-muted">{c.review_reason}</span></> : null}</td>
                <td className="px-3 py-2">{c.impressions}</td>
                <td className="px-3 py-2">{c.clicks}</td>
                <td className="px-3 py-2">{c.menu_visits}</td>
              </tr>
            ))}
          </Table>
        ) : <Empty title="No campaigns yet" />}
      </Card>

      <Card className="p-4">
        <h2 className="font-extrabold">Ad packages (pricing &amp; duration)</h2>
        <p className="mt-1 text-sm text-muted">Packages are data — the restaurant app and mobile app read them from this same list, so a price change here flows everywhere.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><Label>Package</Label><Select value={pkgEdit.code} onValueChange={v => setPkgEdit({ ...pkgEdit, code: v })} options={packages.map(p => ({ value: p.code, label: `${p.name} — ${inr(p.price_paise)} / ${p.duration_days}d` }))} /></div>
          <div><Label>New price (₹)</Label><Input type="number" min="0" value={pkgEdit.price_paise} onChange={e => setPkgEdit({ ...pkgEdit, price_paise: e.target.value })} placeholder="Leave blank to keep" /></div>
          <div><Label>New duration (days)</Label><Input type="number" min="1" value={pkgEdit.duration_days} onChange={e => setPkgEdit({ ...pkgEdit, duration_days: e.target.value })} placeholder="Leave blank to keep" /></div>
          <div className="flex items-end"><Button disabled={busy} onClick={() => void savePackage()}>Save package</Button></div>
        </div>
      </Card>
    </div>
  );
}
