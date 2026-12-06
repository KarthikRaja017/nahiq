"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, type Invoice, type Subscription, type SubscriptionPlan } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function SubscriptionsPage() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  useEffect(() => {
    (async () => {
      try {
        const [ps, ss, ivs] = await Promise.all([
          authedApi().listPlans(),
          authedApi().listSubscriptions(),
          authedApi().listInvoices().catch(() => [] as Invoice[]),
        ]);
        setPlans(ps); setSubs(ss); setInvoices(ivs);
      } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
    })();
  }, []);
  async function openInvoice(id: number) {
    try {
      const html = await authedApi().getSubscriptionInvoiceHtml(id);
      const w = window.open("", "_blank");
      if (w) { w.document.write(html); w.document.close(); }
    } catch (e) { setError(errMsg(e)); }
  }
  async function refreshSubs() {
    try { setSubs(await authedApi().listSubscriptions()); } catch (e) { setError(errMsg(e)); }
  }
  async function renew(id: number) { try { await authedApi().renewSubscription(id); void refreshSubs(); } catch (e) { setError(errMsg(e)); } }
  async function cancel(id: number) {
    if (!window.confirm("Cancel this subscription at the end of its current period? The restaurant keeps access until then.")) return;
    try { await authedApi().cancelSubscription(id); void refreshSubs(); } catch (e) { setError(errMsg(e)); }
  }
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Subscriptions &amp; plans</h1>
      {error && <ErrorBox message={error} />}
      <p className="text-sm text-muted">Launch pricing is read from the plan catalogue (Starter ₹299 / Growth ₹599 / Pro ₹999, monthly or annual). Plan editing stays admin-only via the API — this page is a read-only plan view plus the live subscription list.</p>
      <h2 className="font-extrabold">Plans</h2>
      {plans.length ? (
        <Card className="p-2"><Table head={["Plan", "Monthly", "Annual", "Recommended", "Entitlements"]}>
          {plans.map((p) => (
            <tr key={p.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{p.name}</td>
              <td className="px-3 py-2">{inr(p.monthly_price_paise ?? p.price_paise)}</td>
              <td className="px-3 py-2">{inr(p.annual_price_paise ?? 0)}</td>
              <td className="px-3 py-2">{p.is_recommended ? "Yes" : "—"}</td>
              <td className="px-3 py-2 text-xs text-muted">{p.features.join(", ")}</td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No plans returned" />}
      <h2 className="font-extrabold">Subscriptions</h2>
      {subs.length ? (
        <Card className="p-2"><Table head={["Restaurant", "Plan", "Cycle", "Discount", "Founding", "Status", "Renews", "Actions"]}>
          {subs.map((s) => (
            <tr key={s.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{s.restaurant_name ?? `#${s.restaurant_id}`}</td>
              <td className="px-3 py-2">{s.plan?.name ?? "—"}</td>
              <td className="px-3 py-2">{s.billing_cycle}</td>
              <td className="px-3 py-2">{s.discount_percent ? `${s.discount_percent}% (${s.outlet_count_at_billing} outlets)` : "—"}</td>
              <td className="px-3 py-2">{s.is_founding_offer ? `Slot #${s.founding_slot_number}${s.founding_trial_active ? " · trial" : ""}` : "—"}</td>
              <td className="px-3 py-2">{s.status}{s.cancel_at_period_end ? " · cancels at period end" : ""}</td>
              <td className="px-3 py-2">{fmtDate(s.current_period_end)}</td>
              <td className="px-3 py-2"><div className="flex gap-2">
                <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void renew(s.id)}>Renew</Button>
                {!s.cancel_at_period_end && s.status !== "cancelled" ? <Button variant="danger" className="px-2 py-1 text-xs" onClick={() => void cancel(s.id)}>Cancel</Button> : null}
              </div></td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No subscriptions yet" hint="Subscriptions appear here once a restaurant subscribes." />}
      <h2 className="font-extrabold">Invoices</h2>
      {invoices.length ? (
        <Card className="p-2"><Table head={["Invoice", "Type", "Restaurant", "Total", "Issued", ""]}>
          {invoices.map((inv) => (
            <tr key={inv.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{inv.invoice_number}</td>
              <td className="px-3 py-2">{inv.invoice_type}</td>
              <td className="px-3 py-2 font-mono text-xs">#{inv.restaurant_id}</td>
              <td className="px-3 py-2">{inr(inv.total_paise)}</td>
              <td className="px-3 py-2">{fmtDate(inv.issued_at)}</td>
              <td className="px-3 py-2"><Button variant="outline" className="px-3 py-1 text-xs" onClick={() => void openInvoice(inv.id)}>View / Print</Button></td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No invoices yet" hint="GST invoices are generated on subscribe/renew and when an order is paid." />}
    </div>
  );
}
