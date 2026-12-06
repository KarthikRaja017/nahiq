"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type MyRestaurantStatus, type Order } from "@/lib/api";
import { pickRestaurantId } from "@/lib/orders";
import { inr, todayISO } from "@/lib/format";
import { Card, Empty, ErrorBox, Select, Spinner, Stat } from "@/components/ui";
import FssaiRenewalForm from "@/components/FssaiRenewalForm";

export default function DashboardPage() {
  const [restaurants, setRestaurants] = useState<{ id: string; name: string }[]>([]);
  const [statuses, setStatuses] = useState<MyRestaurantStatus[]>([]);
  const [rid, setRid] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [offers, setOffers] = useState<{ code: string; discount_type: string; discount_value: number }[]>([]);
  const [avgPrep, setAvgPrep] = useState<number | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");

  const load = useCallback(async (id: string) => {
    setLoading(true); setError("");
    try {
      const [os, an, cp, menu] = await Promise.allSettled([
        authedApi().listOrders({ restaurant_id: id }),
        authedApi().restaurantAnalytics(id),
        authedApi().listCoupons(id),
        authedApi().getRestaurantMenu(id),
      ]);
      if (os.status === "fulfilled") setOrders(os.value);
      else setError(errMsg(os.reason));
      if (an.status === "fulfilled") setAnalytics(an.value);
      if (cp.status === "fulfilled") setOffers(cp.value.filter(c => c.is_active));
      if (menu.status === "fulfilled") {
        const all = [...(menu.value.categories ?? []).flatMap(c => c.items), ...(menu.value.uncategorised ?? [])];
        const preps = all.map(i => i.prep_time_minutes ?? i.prep_minutes ?? 0).filter(n => n > 0);
        setAvgPrep(preps.length ? Math.round(preps.reduce((a, b) => a + b, 0) / preps.length) : null);
      }
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    // Scope the dashboard to the caller's own restaurants: GET /admin/my-scope
    // returns the shop owner's restaurant ids + approval status (the public
    // list hides pending/unverified restaurants, so it cannot drive this).
    authedApi().getMyScope().then(sr => {
      const mine = (sr.my_restaurants ?? []).map(r => ({ id: String(r.id), name: r.name }));
      setStatuses(sr.my_restaurants ?? []);
      // Super Admin support view has no own restaurants — fall back to the
      // public list so the dashboard still renders.
      if (mine.length) {
        setRestaurants(mine);
        const id = pickRestaurantId(mine);
        setRid(id);
        if (id) { localStorage.setItem("nahiq_restaurant_id", id); localStorage.setItem("nahiq_restaurant_name", mine.find(r => r.id === id)?.name ?? ""); void load(id); }
        else setLoading(false);
      } else {
        authedApi().listRestaurants().then(list => {
          setRestaurants(list);
          const id = pickRestaurantId(list);
          setRid(id);
          if (id) { localStorage.setItem("nahiq_restaurant_id", id); localStorage.setItem("nahiq_restaurant_name", list.find(r => r.id === id)?.name ?? ""); void load(id); }
          else setLoading(false);
        }).catch(e => { setError(errMsg(e)); setLoading(false); });
      }
    }).catch(e => { setError(errMsg(e)); setLoading(false); });
  }, [load]);

  const today = orders.filter(o => o.created_at.slice(0, 10) === todayISO());
  const count = (s: string) => today.filter(o => o.status === s).length;
  const sales = today.filter(o => ["PAID", "AUTHORIZED"].includes(o.payment_status) || o.status === "COLLECTED").reduce((s, o) => s + o.total_paise, 0);
  const popular = new Map<string, number>();
  today.forEach(o => (o.items ?? []).forEach(it => {
    const label = it.name ?? it.item_name;
    if (label) popular.set(label, (popular.get(label) ?? 0) + it.quantity);
  }));
  const topItems = [...popular.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  if (loading) return <Spinner />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">Today at a glance</h1><p className="text-sm text-muted">{todayISO()}</p></div>
        {restaurants.length > 1 && (
          <div className="w-64"><Select value={rid} onValueChange={v => { setRid(v); localStorage.setItem("nahiq_restaurant_id", v); localStorage.setItem("nahiq_restaurant_name", restaurants.find(r => r.id === v)?.name ?? ""); void load(v); }} options={restaurants.map(r => ({ value: r.id, label: r.name }))} /></div>
        )}
      </div>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      {!rid && !error && <Empty title="No restaurant linked yet" hint="Pick a restaurant above, or finish onboarding — then this dashboard fills in from the live API." />}
      {rid && (<>
        {(() => { const st = statuses.find(s => String(s.id) === rid); return st && st.fssai_status !== "valid" ? <FssaiRenewalForm restaurantId={rid} currentExpiry={st.fssai_valid_until} /> : null; })()}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Orders today" value={String(today.length)} />
          <Stat label="Pending acceptance" value={String(count("PENDING_ACCEPTANCE"))} />
          <Stat label="Preparing" value={String(count("PREPARING"))} />
          <Stat label="Ready" value={String(count("READY"))} />
          <Stat label="Collected" value={String(count("COLLECTED"))} />
          <Stat label="Today's sales" value={inr(sales)} />
          <Stat label="Avg prep time" value={avgPrep != null ? `${avgPrep} min` : "—"} />
          <Stat label="Active offers" value={String(offers.length)} />
          <Stat label="Cancellations" value={String(count("CANCELLED") + count("REJECTED"))} />
          <Stat label="Avg order value" value={today.length ? inr(Math.round(today.reduce((s, o) => s + o.total_paise, 0) / today.length)) : "₹0"} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h2 className="font-extrabold">Popular items today</h2>
            {topItems.length ? <ul className="mt-3 space-y-2">{topItems.map(([n, q]) => <li key={n} className="flex justify-between text-sm"><span>{n}</span><b>{q} sold</b></li>)}</ul>
              : <p className="mt-2 text-sm text-muted">No item-level data in today&apos;s orders (the orders payload does not include items yet — see README).</p>}</Card>
          <Card className="p-4"><h2 className="font-extrabold">Recent transactions</h2>
            {today.length ? (
              <ul className="mt-3 space-y-2">
                {[...today].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6).map(o => (
                  <li key={o.id} className="flex justify-between text-sm">
                    <span>#{o.order_number ?? o.id} · {o.status}</span>
                    <span><b>{inr(o.total_paise)}</b> <span className="text-muted">({o.payment_status})</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No orders today yet.</p>}
            {offers.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <h3 className="font-bold">Active offers</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {offers.slice(0, 4).map(o => (
                    <li key={o.code} className="flex justify-between"><span>{o.code}</span><b>{o.discount_type === "percent" ? `${o.discount_value}% off` : `${inr(o.discount_value)} off`}</b></li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h2 className="font-extrabold">Analytics (live endpoint)</h2>
            {analytics ? <pre className="mt-2 overflow-x-auto rounded-xl bg-lavender p-3 text-xs">{JSON.stringify(analytics, null, 2)}</pre>
              : <p className="mt-2 text-sm text-muted">GET /analytics/restaurant/{rid} returned nothing — figures above are computed from the orders list.</p>}</Card>
        </div>
      </>)}
    </div>
  );
}
