"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Coupon, type GrowthAnalytics, type MenuItem, type Offer } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Stat, Table, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import UploadField from "@/components/UploadField";

const DISCOUNT_TYPES = [
  { value: "percent", label: "Percent (%)" },
  { value: "fixed", label: "Fixed amount (₹)" },
  { value: "bogo", label: "Buy X get Y free (BOGO)" },
  { value: "free_item", label: "Free item" },
];

export default function OffersPage() {
  const [rid, setRid] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [growth, setGrowth] = useState<GrowthAnalytics | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [offerForm, setOfferForm] = useState({
    name: "", description: "", discount_type: "percent", discount_value: "10",
    min_order_paise: "0", max_discount_paise: "", buy_quantity: "2", free_quantity: "1",
    free_item_id: "", product_ids: "", customer_eligibility: "all",
    valid_from: "", valid_until: "", funding_source: "restaurant_funded", image_url: "",
  });
  const [couponForm, setCouponForm] = useState({
    code: "", discount_type: "percent", discount_value: "10", min_order_paise: "0",
    max_discount_paise: "", first_order_only: false, per_customer_limit: "",
    product_ids: "", funding_source: "restaurant_funded", valid_until: "",
  });

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const [o, c, g, menu] = await Promise.all([
        authedApi().listOffers(id),
        authedApi().listCoupons(id),
        authedApi().growthAnalytics(id).catch(() => null),
        authedApi().getRestaurantMenu(id).catch(() => null),
      ]);
      setOffers(o); setCoupons(c); setGrowth(g);
      setMenuItems(menu ? [...menu.categories.flatMap(cat => cat.items), ...menu.uncategorised] : []);
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  function parseIds(s: string): number[] {
    return s.split(",").map(x => parseInt(x.trim(), 10)).filter(n => !Number.isNaN(n));
  }

  async function createOffer() {
    if (!rid) return;
    setBusy(true);
    try {
      await authedApi().createOffer({
        restaurant_id: Number(rid), name: offerForm.name, description: offerForm.description || undefined,
        discount_type: offerForm.discount_type,
        discount_value: offerForm.discount_type === "percent" || offerForm.discount_type === "fixed"
          ? parseInt(offerForm.discount_value || "0", 10) : 0,
        min_order_paise: Math.round(parseFloat(offerForm.min_order_paise || "0") * 100),
        max_discount_paise: offerForm.max_discount_paise ? Math.round(parseFloat(offerForm.max_discount_paise) * 100) : undefined,
        buy_quantity: offerForm.discount_type === "bogo" ? parseInt(offerForm.buy_quantity || "2", 10) : undefined,
        free_quantity: offerForm.discount_type === "bogo" ? parseInt(offerForm.free_quantity || "1", 10) : undefined,
        free_item_id: offerForm.discount_type === "free_item" && offerForm.free_item_id ? parseInt(offerForm.free_item_id, 10) : undefined,
        product_ids: offerForm.product_ids ? parseIds(offerForm.product_ids) : undefined,
        customer_eligibility: offerForm.customer_eligibility,
        valid_from: offerForm.valid_from || undefined,
        valid_until: offerForm.valid_until || undefined,
        funding_source: offerForm.funding_source,
        image_url: offerForm.image_url || undefined,
      });
      setOfferForm({ name: "", description: "", discount_type: "percent", discount_value: "10", min_order_paise: "0", max_discount_paise: "", buy_quantity: "2", free_quantity: "1", free_item_id: "", product_ids: "", customer_eligibility: "all", valid_from: "", valid_until: "", funding_source: "restaurant_funded", image_url: "" });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function createCoupon() {
    if (!rid) return;
    setBusy(true);
    try {
      await authedApi().createCoupon({
        code: couponForm.code, restaurant_id: Number(rid),
        discount_type: couponForm.discount_type as "percent" | "flat",
        discount_value: parseInt(couponForm.discount_value || "0", 10),
        min_order_paise: Math.round(parseFloat(couponForm.min_order_paise || "0") * 100),
        max_discount_paise: couponForm.max_discount_paise ? Math.round(parseFloat(couponForm.max_discount_paise) * 100) : undefined,
        first_order_only: couponForm.first_order_only,
        per_customer_limit: couponForm.per_customer_limit ? parseInt(couponForm.per_customer_limit, 10) : undefined,
        product_ids: couponForm.product_ids ? parseIds(couponForm.product_ids) : undefined,
        funding_source: couponForm.funding_source as "restaurant_funded" | "nahiq_funded",
        valid_until: couponForm.valid_until || undefined,
      });
      setCouponForm({ code: "", discount_type: "percent", discount_value: "10", min_order_paise: "0", max_discount_paise: "", first_order_only: false, per_customer_limit: "", product_ids: "", funding_source: "restaurant_funded", valid_until: "" });
      void load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function toggleOffer(o: Offer) {
    try { await authedApi().updateOffer(o.id, { is_active: !o.is_active }); void load(rid); }
    catch (e) { setError(errMsg(e)); }
  }
  async function toggleCoupon(c: Coupon) {
    try { await authedApi().updateCoupon(c.id, { is_active: !c.is_active }); void load(rid); }
    catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  const campaigns = growth?.campaigns;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Offers &amp; Coupons</h1>
      <p className="text-sm text-muted">Offers are discovered on Home, the restaurant page, the menu and cart — not a separate tab in the app. Coupons are codes customers enter at checkout. All validation is server-side.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Tabs defaultValue="offers" className="space-y-4">
        <TabsList><TabsTrigger value="offers">Offers</TabsTrigger><TabsTrigger value="coupons">Coupons</TabsTrigger><TabsTrigger value="analytics">Analytics</TabsTrigger></TabsList>

        <TabsContent value="offers" className="space-y-4">
          <Card className="p-4">
            <h2 className="font-extrabold">New offer</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div><Label>Name</Label><Input value={offerForm.name} onChange={e => setOfferForm({ ...offerForm, name: e.target.value })} placeholder="e.g. Lunch Rush 20% off" /></div>
              <div><Label>Description</Label><Input value={offerForm.description} onChange={e => setOfferForm({ ...offerForm, description: e.target.value })} placeholder="Short description shown to customers" /></div>
              <div><Label>Discount type</Label><Select value={offerForm.discount_type} onValueChange={v => setOfferForm({ ...offerForm, discount_type: v })} options={DISCOUNT_TYPES} /></div>
              {(offerForm.discount_type === "percent" || offerForm.discount_type === "fixed") && (
                <div><Label>{offerForm.discount_type === "percent" ? "Percent" : "Amount (₹)"}</Label><Input type="number" min="1" value={offerForm.discount_value} onChange={e => setOfferForm({ ...offerForm, discount_value: e.target.value })} /></div>
              )}
              {offerForm.discount_type === "bogo" && (<>
                <div><Label>Buy quantity</Label><Input type="number" min="1" value={offerForm.buy_quantity} onChange={e => setOfferForm({ ...offerForm, buy_quantity: e.target.value })} /></div>
                <div><Label>Free quantity</Label><Input type="number" min="1" value={offerForm.free_quantity} onChange={e => setOfferForm({ ...offerForm, free_quantity: e.target.value })} /></div>
              </>)}
              {offerForm.discount_type === "free_item" && (
                <div><Label>Free item</Label><Select value={offerForm.free_item_id} onValueChange={v => setOfferForm({ ...offerForm, free_item_id: v })} options={menuItems.map(m => ({ value: String(m.id), label: m.name }))} placeholder="Choose an item" /></div>
              )}
              <div><Label>Min order (₹)</Label><Input type="number" min="0" value={offerForm.min_order_paise} onChange={e => setOfferForm({ ...offerForm, min_order_paise: e.target.value })} /></div>
              <div><Label>Max discount (₹, optional)</Label><Input type="number" min="0" value={offerForm.max_discount_paise} onChange={e => setOfferForm({ ...offerForm, max_discount_paise: e.target.value })} placeholder="No cap" /></div>
              <div><Label>Product IDs (optional, comma-separated)</Label><Input value={offerForm.product_ids} onChange={e => setOfferForm({ ...offerForm, product_ids: e.target.value })} placeholder="e.g. 12, 15 — empty = whole order" /></div>
              <div><Label>Customer eligibility</Label><Select value={offerForm.customer_eligibility} onValueChange={v => setOfferForm({ ...offerForm, customer_eligibility: v })} options={[{ value: "all", label: "All customers" }, { value: "first_order", label: "First order only" }, { value: "returning", label: "Returning customers" }]} /></div>
              <div><Label>Valid from (optional)</Label><Input type="datetime-local" value={offerForm.valid_from} onChange={e => setOfferForm({ ...offerForm, valid_from: e.target.value })} /></div>
              <div><Label>Valid until (optional)</Label><Input type="datetime-local" value={offerForm.valid_until} onChange={e => setOfferForm({ ...offerForm, valid_until: e.target.value })} /></div>
              <div><Label>Funded by</Label><Select value={offerForm.funding_source} onValueChange={v => setOfferForm({ ...offerForm, funding_source: v })} options={[{ value: "restaurant_funded", label: "Restaurant funded" }, { value: "nahiq_funded", label: "NahiQ funded (Super Admin only)" }]} /></div>
            </div>
            <div className="mt-3 max-w-md"><UploadField restaurantId={rid} kind="offer" label="Offer banner image" value={offerForm.image_url} onChange={v => setOfferForm({ ...offerForm, image_url: v })} /></div>
            <Button className="mt-3" disabled={!offerForm.name || busy} onClick={() => void createOffer()}>{busy ? "Creating…" : "Create offer"}</Button>
          </Card>
          {offers.length ? (
            <Card className="p-4">
              <Table head={["Offer", "Discount", "Min order", "Eligibility", "Status", "Funded by", ""]}>
                {offers.map(o => (
                  <tr key={o.id} className="border-b border-line">
                    <td className="px-3 py-2"><span className="font-bold">{o.name}</span>{o.image_url ? <span className="ml-2 text-xs text-muted">🖼 banner</span> : null}<br /><span className="text-xs text-muted">{o.description ?? ""}</span></td>
                    <td className="px-3 py-2">{o.discount_type === "percent" ? `${o.discount_value}%` : o.discount_type === "fixed" ? inr(o.discount_value) : o.discount_type === "bogo" ? `Buy ${o.buy_quantity} get ${o.free_quantity} free` : "Free item"}{o.max_discount_paise ? ` (max ${inr(o.max_discount_paise)})` : ""}</td>
                    <td className="px-3 py-2">{inr(o.min_order_paise)}</td>
                    <td className="px-3 py-2">{o.customer_eligibility === "all" ? "All" : o.customer_eligibility === "first_order" ? "First order" : "Returning"}</td>
                    <td className="px-3 py-2">{o.status}{o.valid_until ? ` · until ${new Date(o.valid_until).toLocaleDateString("en-IN")}` : ""}</td>
                    <td className="px-3 py-2">{o.funding_source === "nahiq_funded" ? "NahiQ" : "Restaurant"}</td>
                    <td className="px-3 py-2"><Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void toggleOffer(o)}>{o.is_active ? "Deactivate" : "Activate"}</Button></td>
                  </tr>
                ))}
              </Table>
            </Card>
          ) : <Empty title="No offers yet" hint="Create your first offer above — it shows on Home, your restaurant page and in the cart." />}
        </TabsContent>

        <TabsContent value="coupons" className="space-y-4">
          <Card className="p-4">
            <h2 className="font-extrabold">New coupon</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div><Label>Code</Label><Input value={couponForm.code} onChange={e => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} placeholder="e.g. WELCOME10" /></div>
              <div><Label>Discount type</Label><Select value={couponForm.discount_type} onValueChange={v => setCouponForm({ ...couponForm, discount_type: v })} options={[{ value: "percent", label: "Percent (%)" }, { value: "flat", label: "Flat (₹)" }]} /></div>
              <div><Label>{couponForm.discount_type === "percent" ? "Percent" : "Amount (₹)"}</Label><Input type="number" min="1" value={couponForm.discount_value} onChange={e => setCouponForm({ ...couponForm, discount_value: e.target.value })} /></div>
              <div><Label>Min order (₹)</Label><Input type="number" min="0" value={couponForm.min_order_paise} onChange={e => setCouponForm({ ...couponForm, min_order_paise: e.target.value })} /></div>
              <div><Label>Max discount (₹, optional)</Label><Input type="number" min="0" value={couponForm.max_discount_paise} onChange={e => setCouponForm({ ...couponForm, max_discount_paise: e.target.value })} placeholder="No cap" /></div>
              <div><Label>Per-customer limit (optional)</Label><Input type="number" min="1" value={couponForm.per_customer_limit} onChange={e => setCouponForm({ ...couponForm, per_customer_limit: e.target.value })} placeholder="Unlimited" /></div>
              <div><Label>Product IDs (optional, comma-separated)</Label><Input value={couponForm.product_ids} onChange={e => setCouponForm({ ...couponForm, product_ids: e.target.value })} placeholder="Empty = whole order" /></div>
              <div><Label>Funded by</Label><Select value={couponForm.funding_source} onValueChange={v => setCouponForm({ ...couponForm, funding_source: v })} options={[{ value: "restaurant_funded", label: "Restaurant funded" }, { value: "nahiq_funded", label: "NahiQ funded (Super Admin only)" }]} /></div>
              <div><Label>Valid until (optional)</Label><Input type="datetime-local" value={couponForm.valid_until} onChange={e => setCouponForm({ ...couponForm, valid_until: e.target.value })} /></div>
              <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={couponForm.first_order_only} onChange={e => setCouponForm({ ...couponForm, first_order_only: e.target.checked })} /> First order only</label></div>
            </div>
            <p className="mt-2 text-xs text-muted">Coupons are validated server-side at checkout — the discount is never trusted from the customer&apos;s app. A coupon and an offer can never combine on one order. Coupon creation is a Growth / Pro feature.</p>
            <Button className="mt-3" disabled={!couponForm.code || busy} onClick={() => void createCoupon()}>{busy ? "Creating…" : "Create coupon"}</Button>
          </Card>
          {coupons.length ? (
            <Card className="p-4">
              <Table head={["Code", "Discount", "Min order", "Used", "First-order", "Funded by", "Valid until", "Active", ""]}>
                {coupons.map(c => (
                  <tr key={c.id} className="border-b border-line">
                    <td className="px-3 py-2 font-bold">{c.code}</td>
                    <td className="px-3 py-2">{c.discount_type === "percent" ? `${c.discount_value}%` : inr(c.discount_value)}{c.max_discount_paise ? ` (max ${inr(c.max_discount_paise)})` : ""}</td>
                    <td className="px-3 py-2">{inr(c.min_order_paise)}</td>
                    <td className="px-3 py-2">{c.used_count}{c.max_uses ? ` / ${c.max_uses}` : ""}{c.per_customer_limit ? ` · max ${c.per_customer_limit}/customer` : ""}</td>
                    <td className="px-3 py-2">{c.first_order_only ? "Yes" : "No"}</td>
                    <td className="px-3 py-2">{c.funding_source === "nahiq_funded" ? "NahiQ" : "Restaurant"}</td>
                    <td className="px-3 py-2">{c.valid_until ? new Date(c.valid_until).toLocaleDateString("en-IN") : "—"}</td>
                    <td className="px-3 py-2">{c.is_active ? "Yes" : "No"}</td>
                    <td className="px-3 py-2"><Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void toggleCoupon(c)}>{c.is_active ? "Deactivate" : "Activate"}</Button></td>
                  </tr>
                ))}
              </Table>
            </Card>
          ) : <Empty title="No coupons yet" hint="Create your first coupon above." />}
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          {campaigns ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Total offers" value={String(campaigns.total_offers)} />
                <Stat label="Active coupons" value={String(campaigns.active_coupons)} />
                <Stat label="Total redemptions" value={String(campaigns.total_redemptions)} />
                <Stat label="Orders generated" value={String(campaigns.orders_generated)} />
                <Stat label="Discount funded" value={inr(campaigns.total_discount_funded_paise)} sub={`Restaurant ${inr(growth?.discount_funding.restaurant_funded_paise ?? 0)} · NahiQ ${inr(growth?.discount_funding.nahiq_funded_paise ?? 0)}`} />
                <Stat label="Campaign revenue" value={inr(campaigns.campaign_revenue_paise)} />
                <Stat label="Conversion rate" value={`${(campaigns.conversion_rate * 100).toFixed(1)}%`} sub="orders from redemptions ÷ all orders" />
                <Stat label="Repeat customers" value={String(growth?.repeat_customers ?? 0)} sub={`${((growth?.repeat_rate ?? 0) * 100).toFixed(1)}% repeat rate`} />
              </div>
              <Card className="p-4">
                <h2 className="mb-3 font-extrabold">Campaign performance</h2>
                {campaigns.by_campaign.length ? (
                  <Table head={["Campaign", "Type", "Redemptions", "Discount given", "Funded by"]}>
                    {campaigns.by_campaign.map(c => (
                      <tr key={`${c.type}-${c.id}`} className="border-b border-line">
                        <td className="px-3 py-2 font-semibold">{c.name}</td>
                        <td className="px-3 py-2">{c.type}</td>
                        <td className="px-3 py-2">{c.redemptions}</td>
                        <td className="px-3 py-2 font-bold">{inr(c.discount_paise)}</td>
                        <td className="px-3 py-2">{c.funding_source === "nahiq_funded" ? "NahiQ" : "Restaurant"}</td>
                      </tr>
                    ))}
                  </Table>
                ) : <Empty title="No campaign activity yet" hint="Redemptions appear here once customers use an offer or coupon." />}
              </Card>
              <p className="text-xs text-muted">Discount funding is tracked separately — restaurant-funded and NahiQ-funded discounts are never mixed in these figures or on invoices. Cancelled orders and failed payments release their redemptions, so they never count here.</p>
            </>
          ) : <Empty title="Campaign analytics unavailable" hint="Try refreshing — the growth endpoint may have failed to load." />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
