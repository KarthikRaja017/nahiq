"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Invoice, type Subscription, type SubscriptionPlan } from "@/lib/api";
import { inr } from "@/lib/format";
import { restaurantId } from "@/lib/orders";
import { Button, Card, Empty, ErrorBox, Select, Spinner } from "@/components/ui";

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

async function openInvoiceHtml(invoiceId: number) {
  const html = await authedApi().getSubscriptionInvoiceHtml(invoiceId);
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(html);
  w.document.close();
}

export default function SubscriptionPage() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [current, setCurrent] = useState<Subscription | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [restaurants, setRestaurants] = useState<{ id: string; name: string }[]>([]);
  const [rid, setRid] = useState("");
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true); setError(""); setMsg("");
    try {
      const [ps, invs] = await Promise.all([
        authedApi().listPlans(),
        authedApi().listInvoices(id).catch(() => [] as Invoice[]),
      ]);
      setPlans(ps);
      setInvoices(invs);
      try {
        const sub = await authedApi().getRestaurantSubscription(id);
        setCurrent(sub);
        setCycle(sub.billing_cycle === "annual" ? "annual" : "monthly");
      } catch {
        setCurrent(null);
      }
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    authedApi().getMyScope().then((sr) => {
      const mine = (sr.my_restaurants ?? []).map((r) => ({ id: String(r.id), name: r.name }));
      setRestaurants(mine);
      const id = restaurantId() || mine[0]?.id || "";
      setRid(id);
      if (id) void load(id);
      else setLoading(false);
    }).catch((e) => { setError(errMsg(e)); setLoading(false); });
  }, [load]);

  async function act(label: string, fn: () => Promise<Subscription>) {
    setBusy(label); setError(""); setMsg("");
    try {
      const sub = await fn();
      setCurrent(sub);
      setMsg(label === "Cancel" ? "Subscription will stay active until the end of the current period." : "Done — payment is simulated until live Razorpay/Cashfree keys are configured.");
      await load(rid);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }

  if (loading) return <Spinner />;
  const curPlan = current?.plan;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Subscription</h1>
      {error && <ErrorBox message={error} />}
      {msg && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
      {restaurants.length > 1 && (
        <div className="w-72"><Select value={rid} onValueChange={(v) => { setRid(v); localStorage.setItem("nahiq_restaurant_id", v); void load(v); }} options={restaurants.map((r) => ({ value: r.id, label: r.name }))} /></div>
      )}
      {!rid ? <Empty title="No restaurant linked yet" hint="Finish onboarding first — then your subscription appears here." /> : (
        <>
          <Card className="p-4"><h2 className="font-extrabold">Current plan</h2>
            {current && curPlan ? (
              <div className="mt-2 space-y-1 text-sm">
                <p className="text-lg font-extrabold">{curPlan.name} — {inr(curPlan.monthly_price_paise ?? curPlan.price_paise)} / month{current.billing_cycle === "annual" ? ` (${inr(curPlan.annual_price_paise ?? 0)} / year)` : ""}</p>
                <p>Status: <strong>{current.status}</strong>{current.cancel_at_period_end ? " (cancels at period end)" : ""} · Billing cycle: <strong>{current.billing_cycle}</strong></p>
                <p>Renewal date: <strong>{fmtDate(current.current_period_end)}</strong> · Outlets at billing: <strong>{current.outlet_count_at_billing}</strong>{current.discount_percent ? ` · Discount: ${current.discount_percent}%` : ""}</p>
                {current.is_founding_offer && (
                  <p className="rounded-xl bg-lavender px-3 py-2 font-semibold text-primary">
                    Founding 50 — slot #{current.founding_slot_number}
                    {current.founding_trial_active ? ` · Free Growth trial until ${fmtDate(current.trial_ends_at)}` : ""}
                    {current.price_locked_until ? ` · Price locked until ${fmtDate(current.price_locked_until)}` : ""}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button disabled={!!busy} onClick={() => void act("Renew", () => authedApi().renewSubscription(current.id))}>{busy === "Renew" ? "…" : "Renew now"}</Button>
                  {!current.cancel_at_period_end && (
                    <Button variant="danger" disabled={!!busy} onClick={() => void act("Cancel", () => authedApi().cancelSubscription(current.id))}>{busy === "Cancel" ? "…" : "Cancel at period end"}</Button>
                  )}
                </div>
              </div>
            ) : <p className="mt-1 text-muted">No subscription yet — choose a plan below.</p>}
          </Card>
          <h2 className="font-extrabold">Plans</h2>
          <div className="flex gap-2">
            {(["monthly", "annual"] as const).map((c) => (
              <Button key={c} variant={cycle === c ? "primary" : "outline"} onClick={() => setCycle(c)}>{c === "monthly" ? "Monthly" : "Annual"}</Button>
            ))}
          </div>
          {plans.length ? (
            <div className="grid gap-3 md:grid-cols-3">{plans.map((p) => {
              const price = cycle === "annual" ? (p.annual_price_paise ?? p.price_paise * 12) : (p.monthly_price_paise ?? p.price_paise);
              const isCurrent = curPlan?.code === p.code;
              return (
                <Card key={p.id} className={isCurrent ? "border-2 border-royal p-4" : "p-4"}>
                  <h3 className="font-extrabold">{p.name}{p.is_recommended ? " · Most popular" : ""}</h3>
                  <p className="mt-1 text-2xl font-extrabold">{inr(price)}<span className="text-sm font-medium text-muted"> / {cycle === "annual" ? "year" : "month"} per outlet</span></p>
                  <p className="text-xs text-muted">+ 18% GST · No per-order commission</p>
                  <ul className="mt-2 space-y-1 text-sm text-muted">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
                  {current ? (
                    <Button className="mt-3 w-full" variant={isCurrent ? "outline" : "primary"} disabled={isCurrent || !!busy}
                      onClick={() => void act("Change plan", () => authedApi().changePlan(current.id, { plan_code: p.code ?? p.name.toLowerCase(), billing_cycle: cycle }))}>
                      {isCurrent ? "Current plan" : "Switch to this plan"}</Button>
                  ) : (
                    <Button className="mt-3 w-full" disabled={!!busy}
                      onClick={() => void act("Subscribe", () => authedApi().subscribe({ restaurant_id: Number(rid), plan_code: p.code ?? p.name.toLowerCase(), billing_cycle: cycle }))}>
                      {busy === "Subscribe" ? "…" : "Subscribe"}</Button>
                  )}
                </Card>);
            })}</div>
          ) : <Empty title="No plans returned" hint="GET /subscriptions/plans returned an empty list." />}
          <Card className="p-4"><h2 className="font-extrabold">Invoices</h2>
            {invoices.length ? (
              <ul className="mt-2 space-y-2 text-sm">{invoices.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <span><strong>{inv.invoice_number}</strong> · {inv.invoice_type} · {inr(inv.total_paise)} · {fmtDate(inv.issued_at)}</span>
                  <Button variant="outline" className="px-3 py-1 text-xs" onClick={() => void openInvoiceHtml(inv.id).catch((e) => setError(errMsg(e)))}>View / Print invoice</Button>
                </li>))}
              </ul>
            ) : <Empty title="No invoices yet" hint="A GST invoice is generated when you subscribe or renew." />}
          </Card>
          <p className="text-xs text-muted">Payment is simulated until live Razorpay/Cashfree keys are configured — no real money is taken. Subscription GST is 18% (CGST 9% + SGST 9%, SAC 998314 — confirm with a CA).</p>
        </>
      )}
    </div>
  );
}
