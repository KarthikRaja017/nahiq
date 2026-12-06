"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type PromotionAddon } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

export default function AdvertisingPage() {
  const [rid, setRid] = useState("");
  const [addons, setAddons] = useState<PromotionAddon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ addon_type: "featured", duration_days: "7", price_paise: "0", sponsored_badge: false });

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try { setAddons(await authedApi().listPromotions(id)); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  async function request() {
    if (!rid) return;
    setBusy(true);
    try {
      await authedApi().requestPromotion(rid, {
        addon_type: form.addon_type,
        duration_days: parseInt(form.duration_days || "7", 10),
        price_paise: Math.round(parseFloat(form.price_paise || "0") * 100),
        sponsored_badge: form.addon_type === "sponsored" || form.sponsored_badge,
      });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Advertising</h1>
      <p className="text-sm text-muted">Featured and sponsored listings put your restaurant at the top of Home and Explore, labelled “Sponsored” in the app. Requests are activated by NahiQ after review.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Request a promotion</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><Label>Type</Label><Select value={form.addon_type} onValueChange={v => setForm({ ...form, addon_type: v })} options={[{ value: "featured", label: "Featured listing" }, { value: "zone", label: "Zone spotlight" }, { value: "sponsored", label: "Sponsored (badge)" }]} /></div>
          <div><Label>Duration (days)</Label><Input type="number" min="1" value={form.duration_days} onChange={e => setForm({ ...form, duration_days: e.target.value })} /></div>
          <div><Label>Budget (₹)</Label><Input type="number" min="0" value={form.price_paise} onChange={e => setForm({ ...form, price_paise: e.target.value })} /></div>
          <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.sponsored_badge} onChange={e => setForm({ ...form, sponsored_badge: e.target.checked })} /> Show “Sponsored” badge</label></div>
        </div>
        <Button className="mt-3" disabled={busy} onClick={() => void request()}>{busy ? "Requesting…" : "Request promotion"}</Button>
        <p className="mt-2 text-xs text-muted">Promotions are disabled platform-wide until NahiQ turns the addons flag on — requests made while disabled are refused with a clear message, not a silent failure.</p>
      </Card>
      {addons.length ? (
        <Card className="p-4">
          <Table head={["Type", "Duration", "Budget", "Status", "Starts", "Ends"]}>
            {addons.map(a => (
              <tr key={a.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{a.addon_type}{a.sponsored_badge ? " · Sponsored" : ""}</td>
                <td className="px-3 py-2">{a.duration_days} days</td>
                <td className="px-3 py-2">{inr(a.price_paise)}</td>
                <td className="px-3 py-2">{a.is_active ? "Active" : "Requested — awaiting activation"}</td>
                <td className="px-3 py-2">{a.starts_at ? new Date(a.starts_at).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-3 py-2">{a.ends_at ? new Date(a.ends_at).toLocaleDateString("en-IN") : "—"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No promotions yet" hint="Request your first featured or sponsored listing above." />}
    </div>
  );
}
