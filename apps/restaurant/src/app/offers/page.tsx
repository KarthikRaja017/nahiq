"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Coupon } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

export default function OffersPage() {
  const [rid, setRid] = useState("");
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ code: "", discount_type: "percent", discount_value: "10", min_order_paise: "0", funding_source: "restaurant_funded", valid_until: "" });

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try { setCoupons(await authedApi().listCoupons(id)); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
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
      await authedApi().createCoupon({
        code: form.code, restaurant_id: Number(rid), discount_type: form.discount_type as "percent" | "flat",
        discount_value: parseInt(form.discount_value || "0", 10),
        min_order_paise: Math.round(parseFloat(form.min_order_paise || "0") * 100),
        funding_source: form.funding_source as "restaurant_funded" | "nahiq_funded",
        valid_until: form.valid_until || undefined,
      });
      setForm({ code: "", discount_type: "percent", discount_value: "10", min_order_paise: "0", funding_source: "restaurant_funded", valid_until: "" });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Offers &amp; Coupons</h1>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Card className="p-4">
        <h2 className="font-extrabold">New coupon</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><Label>Code</Label><Input value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. WELCOME10" /></div>
          <div><Label>Discount type</Label><Select value={form.discount_type} onValueChange={v => setForm({ ...form, discount_type: v })} options={[{ value: "percent", label: "Percent (%)" }, { value: "flat", label: "Flat (₹)" }]} /></div>
          <div><Label>{form.discount_type === "percent" ? "Percent" : "Amount (₹)"}</Label><Input type="number" min="1" value={form.discount_value} onChange={e => setForm({ ...form, discount_value: e.target.value })} /></div>
          <div><Label>Min order (₹)</Label><Input type="number" min="0" value={form.min_order_paise} onChange={e => setForm({ ...form, min_order_paise: e.target.value })} /></div>
          <div><Label>Funded by</Label><Select value={form.funding_source} onValueChange={v => setForm({ ...form, funding_source: v })} options={[{ value: "restaurant_funded", label: "Restaurant funded" }, { value: "nahiq_funded", label: "NahiQ funded" }]} /></div>
          <div><Label>Valid until (optional)</Label><Input type="datetime-local" value={form.valid_until} onChange={e => setForm({ ...form, valid_until: e.target.value })} /></div>
        </div>
        <p className="mt-2 text-xs text-muted">Coupons are validated server-side at checkout — the discount is never trusted from the customer&apos;s app. Coupon creation is a Growth / Pro feature.</p>
        <Button className="mt-3" disabled={!form.code || busy} onClick={() => void create()}>{busy ? "Creating…" : "Create coupon"}</Button>
      </Card>
      {coupons.length ? (
        <Card className="p-4">
          <Table head={["Code", "Discount", "Min order", "Used", "Funded by", "Valid until", "Active"]}>
            {coupons.map(c => (
              <tr key={c.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{c.code}</td>
                <td className="px-3 py-2">{c.discount_type === "percent" ? `${c.discount_value}%` : inr(c.discount_value)}</td>
                <td className="px-3 py-2">{inr(c.min_order_paise)}</td>
                <td className="px-3 py-2">{c.used_count}{c.max_uses ? ` / ${c.max_uses}` : ""}</td>
                <td className="px-3 py-2">{c.funding_source === "nahiq_funded" ? "NahiQ" : "Restaurant"}</td>
                <td className="px-3 py-2">{c.valid_until ? new Date(c.valid_until).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-3 py-2">{c.is_active ? "Yes" : "No"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No coupons yet" hint="Create your first offer above — it shows on the restaurant page and in the mobile app." />}
    </div>
  );
}
