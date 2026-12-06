"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type PlatformPromotions } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Dialog, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

export default function PromotionsPage() {
  const [data, setData] = useState<PlatformPromotions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"coupon" | "offer" | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [discountType, setDiscountType] = useState("percent");
  const [discountValue, setDiscountValue] = useState("20");
  const [validUntil, setValidUntil] = useState("");
  const [targetAudience, setTargetAudience] = useState("all");
  const [minInactiveDays, setMinInactiveDays] = useState("14");

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await authedApi().listPlatformPromotions()); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create() {
    setBusy(true);
    try {
      if (dialog === "coupon") {
        await authedApi().createPlatformCoupon({
          code, discount_type: discountType, discount_value: parseInt(discountValue || "0", 10),
          valid_until: validUntil || undefined,
        });
      } else {
        await authedApi().createPlatformOffer({
          name, discount_type: discountType === "flat" ? "fixed" : discountType,
          discount_value: parseInt(discountValue || "0", 10),
          valid_until: validUntil || undefined,
          target_audience: targetAudience,
          min_inactive_days: parseInt(minInactiveDays || "14", 10),
        });
      }
      setCode(""); setName(""); setDiscountValue("20"); setValidUntil(""); setTargetAudience("all"); setMinInactiveDays("14"); setDialog(null);
      void load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  const split = data?.funding_split;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Platform Promotions</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setDialog("offer")}>+ NahiQ offer</Button>
          <Button onClick={() => setDialog("coupon")}>+ NahiQ coupon</Button>
        </div>
      </div>
      <p className="text-sm text-muted">NahiQ-funded promotions (funding_source = nahiq_funded) appear to customers as NahiQ promotions, distinct from restaurant offers. Restaurant-funded discounts are tracked separately and never mixed with these.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {split && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="p-4"><p className="text-sm text-muted">NahiQ-funded discount</p><p className="text-xl font-extrabold">{inr(split.nahiq_funded_paise)}</p></Card>
          <Card className="p-4"><p className="text-sm text-muted">Restaurant-funded discount</p><p className="text-xl font-extrabold">{inr(split.restaurant_funded_paise)}</p></Card>
          <Card className="p-4"><p className="text-sm text-muted">Total redemptions</p><p className="text-xl font-extrabold">{split.total_redemptions}</p></Card>
          <Card className="p-4"><p className="text-sm text-muted">Total discount funded</p><p className="text-xl font-extrabold">{inr(split.total_discount_paise)}</p></Card>
        </div>
      )}
      <Card className="p-4">
        <h2 className="mb-3 font-extrabold">Platform coupons (NahiQ-funded)</h2>
        {data?.platform_coupons.length ? (
          <Table head={["Code", "Discount", "Used", "Valid until", "Active"]}>
            {data.platform_coupons.map((c) => {
              const row = c as Record<string, unknown>;
              return (
                <tr key={String(row.id)} className="border-b border-line">
                  <td className="px-3 py-2 font-mono font-bold">{String(row.code)}</td>
                  <td className="px-3 py-2">{row.discount_type === "percent" ? `${row.discount_value}%` : inr(Number(row.discount_value))}</td>
                  <td className="px-3 py-2">{String(row.used_count ?? 0)}{row.max_uses ? ` / ${row.max_uses}` : ""}</td>
                  <td className="px-3 py-2">{row.valid_until ? new Date(String(row.valid_until)).toLocaleDateString("en-IN") : "—"}</td>
                  <td className="px-3 py-2">{row.is_active ? "Yes" : "No"}</td>
                </tr>
              );
            })}
          </Table>
        ) : <Empty title="No platform coupons yet" hint="Create one — it is usable at any restaurant and funded by NahiQ." />}
      </Card>
      <Card className="p-4">
        <h2 className="mb-3 font-extrabold">Platform offers (NahiQ-funded)</h2>
        {data?.platform_offers.length ? (
          <Table head={["Name", "Discount", "Audience", "Valid until", "Active"]}>
            {data.platform_offers.map((o) => {
              const row = o as Record<string, unknown>;
              return (
                <tr key={String(row.id)} className="border-b border-line">
                  <td className="px-3 py-2 font-bold">{String(row.name)}</td>
                  <td className="px-3 py-2">{row.discount_type === "percent" ? `${row.discount_value}%` : inr(Number(row.discount_value))}</td>
                  <td className="px-3 py-2">{String(row.target_audience ?? "all")}{row.target_audience && row.target_audience !== "all" ? ` (${row.min_inactive_days ?? 14}d inactive)` : ""}</td>
                  <td className="px-3 py-2">{row.valid_until ? new Date(String(row.valid_until)).toLocaleDateString("en-IN") : "—"}</td>
                  <td className="px-3 py-2">{row.is_active ? "Yes" : "No"}</td>
                </tr>
              );
            })}
          </Table>
        ) : <Empty title="No platform offers yet" hint="Create one — it shows on Home as a NahiQ promotion." />}
      </Card>

      <Dialog open={dialog !== null} onOpenChange={(v) => { if (!v) setDialog(null); }} title={dialog === "coupon" ? "New NahiQ coupon" : "New NahiQ offer"}>
        <div className="space-y-3">
          {dialog === "coupon" ? (
            <div><Label>Code</Label><Input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="NAHIQ20" /></div>
          ) : (
            <div><Label>Name</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. NahiQ Festive Offer" /></div>
          )}
          <div><Label>Discount type</Label><Select value={discountType} onValueChange={setDiscountType} options={[{ value: "percent", label: "Percent (%)" }, { value: "flat", label: "Flat (₹)" }]} /></div>
          <div><Label>{discountType === "percent" ? "Percent" : "Amount (₹)"}</Label><Input type="number" min="1" value={discountValue} onChange={e => setDiscountValue(e.target.value)} /></div>
          <div><Label>Valid until (optional)</Label><Input type="datetime-local" value={validUntil} onChange={e => setValidUntil(e.target.value)} /></div>
          {dialog === "offer" ? (
            <>
              <div><Label>Target audience</Label><Select value={targetAudience} onValueChange={setTargetAudience} options={[{ value: "all", label: "Everyone" }, { value: "lapsed", label: "Lapsed — ordered before, inactive for a while" }, { value: "inactive", label: "Inactive — no order in a while (incl. never ordered)" }]} /></div>
              {targetAudience !== "all" ? (
                <div><Label>Minimum inactive days</Label><Input type="number" min="0" value={minInactiveDays} onChange={e => setMinInactiveDays(e.target.value)} /></div>
              ) : null}
              <p className="text-xs text-muted">Targeted promotions are enforced server-side: a lapsed/inactive offer only validates for customers who really have been inactive that long.</p>
            </>
          ) : null}
          <p className="text-xs text-muted">Funded by NahiQ — this discount is recorded separately from restaurant-funded discounts in analytics and on invoices.</p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button disabled={busy || (dialog === "coupon" ? !code : !name)} onClick={() => void create()}>Create</Button></div>
        </div>
      </Dialog>
    </div>
  );
}
