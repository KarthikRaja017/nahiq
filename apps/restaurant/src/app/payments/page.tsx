"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Invoice, type Subscription } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

export default function PaymentsPage() {
  const [rid, setRid] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const [sub, inv] = await Promise.allSettled([
        authedApi().getRestaurantSubscription(id),
        authedApi().listInvoices(id),
      ]);
      if (sub.status === "fulfilled") setSubscription(sub.value);
      if (inv.status === "fulfilled") setInvoices(inv.value);
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Payments &amp; Billing</h1>
        <p className="mt-0.5 text-xs font-semibold text-muted">
          Your NahiQ subscription and GST invoices. Order earnings live on the{" "}
          <a href="/earnings" className="font-extrabold text-royal hover:underline">Earnings</a> page.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Current subscription</h2>
        {subscription ? (
          <div className="mt-2 space-y-1 text-sm">
            <p>Plan: <b>{subscription.plan?.name ?? subscription.effective_plan ?? "—"}</b> · {subscription.billing_cycle} · Status: <b>{subscription.status}</b></p>
            <p>Current period: {subscription.current_period_start ? new Date(subscription.current_period_start).toLocaleDateString("en-IN") : "—"} → {subscription.current_period_end ? new Date(subscription.current_period_end).toLocaleDateString("en-IN") : "—"}</p>
            {subscription.is_founding_offer && <p className="font-bold text-primary">Founding 50 offer — slot #{subscription.founding_slot_number}</p>}
            <Button variant="outline" className="mt-2" onClick={() => window.location.assign("/subscription")}>Manage subscription</Button>
          </div>
        ) : <p className="mt-2 text-sm text-muted">No active subscription — see the Subscription page to pick a plan.</p>}
      </Card>
      <Card className="p-4">
        <h2 className="font-extrabold">GST invoices</h2>
        {invoices.length ? (
          <Table head={["Invoice", "Type", "Total", "Issued"]}>
            {invoices.map(inv => (
              <tr key={inv.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">{inv.invoice_number}</td>
                <td className="px-3 py-2">{inv.invoice_type}</td>
                <td className="px-3 py-2">{inr(inv.total_paise)}</td>
                <td className="px-3 py-2">{inv.issued_at ? new Date(inv.issued_at).toLocaleDateString("en-IN") : "—"}</td>
              </tr>
            ))}
          </Table>
        ) : <p className="mt-2 text-sm text-muted">No invoices yet. Order invoices are generated when an order is paid; subscription invoices on renewal.</p>}
      </Card>
      {!invoices.length && !subscription && <Empty title="Nothing billed yet" hint="Invoices and subscription details appear here once billing starts." />}
    </div>
  );
}
