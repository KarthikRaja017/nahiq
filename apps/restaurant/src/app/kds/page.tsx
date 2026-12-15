"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { authedApi, errMsg, type OrderStatus } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { fmtTime, inr, beep, unlockAudio } from "@/lib/format";
import { buildPrepMap, formatOverdue, orderTiming, type PartnerOrder, type PrepMap } from "@/lib/orderTiming";
import ElapsedTimer, { useNow } from "@/components/ElapsedTimer";
import Link from "next/link";
import { isOrderSoundEnabled } from "@/components/PendingOrderAlert";
import { selectedOutletId } from "@/app/outlets/page";
import { Badge, Button, Empty, ErrorBox, Spinner, Toggle, cn } from "@/components/ui";

const COLS: { status: OrderStatus; title: string; next?: { status: OrderStatus; label: string } }[] = [
  { status: "PENDING_ACCEPTANCE", title: "New", next: { status: "ACCEPTED", label: "Accept" } },
  { status: "ACCEPTED", title: "Accepted", next: { status: "PREPARING", label: "Start preparing" } },
  { status: "PREPARING", title: "Preparing", next: { status: "READY", label: "Mark ready" } },
  { status: "READY", title: "Ready" },
];

export default function KdsPage() {
  const [orders, setOrders] = useState<PartnerOrder[]>([]);
  const [prepMap, setPrepMap] = useState<PrepMap>(new Map());
  const [avgPrep, setAvgPrep] = useState<number | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const now = useNow(true);
  const [sound, setSound] = useState(true);
  const [printOrder, setPrintOrder] = useState<PartnerOrder | null>(null);
  const knownNew = useRef<Set<string>>(new Set());
  const rid = restaurantId();
  const load = useCallback(async () => {
    try {
      const params: Record<string, string> = rid ? { restaurant_id: rid } : {};
      const outlet = selectedOutletId();
      if (outlet) params.outlet_id = outlet;
      const list = await authedApi().listOrders(params);
      // Audible alert: beep (Web Audio API, no external dependency) when a
      // new order lands in the New column and sound is on.
      const fresh = list.filter(o => o.status === "PENDING_ACCEPTANCE" && !knownNew.current.has(String(o.id)));
      if (fresh.length && knownNew.current.size > 0 && isOrderSoundEnabled()) void beep();
      knownNew.current = new Set(list.filter(o => o.status === "PENDING_ACCEPTANCE").map(o => String(o.id)));
      setOrders(list as PartnerOrder[]); setError("");
    }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [rid]);
  useEffect(() => {
    setSound(isOrderSoundEnabled());
    void load();
    if (rid) authedApi().getRestaurantMenu(rid).then((m) => { const b = buildPrepMap(m as never); setPrepMap(b.prepMap); setAvgPrep(b.avgPrepMinutes); }).catch(() => undefined);
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [load, rid]);
  async function advance(o: PartnerOrder, status: OrderStatus) {
    try { await authedApi().updateOrderStatus(o.id, status); window.dispatchEvent(new Event("nahiq:orders-changed")); void load(); } catch (e) { setError(errMsg(e)); }
  }
  function printTicket(o: PartnerOrder) {
    setPrintOrder(o);
    // Let the ticket render before opening the print dialog.
    setTimeout(() => window.print(), 50);
  }
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <style>{`@media print { body * { visibility: hidden; } .print-ticket, .print-ticket * { visibility: visible; } .print-ticket { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Kitchen Display</h1>
        <label className="flex items-center gap-2 text-sm font-semibold text-muted">
          <Toggle checked={sound} onChange={v => {
            setSound(v);
            localStorage.setItem("nahiq_order_sound", v ? "1" : "0");
            window.dispatchEvent(new Event("nahiq:sound-changed"));
            if (v) void unlockAudio().then(() => void beep());
          }} label="Audible new-order alert" />
          Audible alert
        </label>
      </div>
      {printOrder && (
        <div className="print-ticket rounded-2xl border border-line bg-white p-4">
          <h2 className="text-xl font-extrabold">Order #{printOrder.order_number ?? String(printOrder.id)}</h2>
          <p className="text-sm text-muted">{fmtTime(printOrder.created_at)} · {printOrder.status} · {printOrder.pickup_mode === "scheduled" ? "Scheduled pickup" : "Quick Pickup"}</p>
          <hr className="my-2" />
          {(printOrder.items ?? []).map(i => (
            <p key={i.id ?? i.item_name} className="text-sm">{i.quantity}× {i.name ?? i.item_name ?? "Item"} — {inr((i.unit_price_paise ?? 0) * i.quantity)}</p>
          ))}
          <hr className="my-2" />
          <p className="font-extrabold">Total: {inr(printOrder.total_paise)}</p>
          <p className="text-sm">Payment: {printOrder.payment_status}</p>
        </div>
      )}
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <div className="grid gap-3 lg:grid-cols-4">
        {COLS.map(col => {
          const list = orders.filter(o => o.status === col.status)
            .sort((a, b) => (orderTiming(b, now, prepMap, avgPrep).delayed ? 1 : 0) - (orderTiming(a, now, prepMap, avgPrep).delayed ? 1 : 0) || a.created_at.localeCompare(b.created_at));
          return (
            <div key={col.status} className="rounded-2xl border border-line bg-lavender/40 p-3">
              <h2 className="mb-3 flex justify-between font-extrabold">{col.title}<Badge status={col.status}>{String(list.length)}</Badge></h2>
              <div className="space-y-3">
                {list.map(o => {
                  const timing = orderTiming(o, now, prepMap, avgPrep);
                  return (
                    <div key={o.id} className={cn("rounded-2xl border bg-white p-3.5", timing.delayed ? "border-red-300 shadow-[0_0_0_1px_rgba(217,45,32,0.25)]" : "border-line")}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-lg font-extrabold leading-tight">#{o.order_number ?? String(o.id)}</p>
                        <span className={cn("rounded-lg px-2 py-1", timing.delayed ? "bg-red-600 text-white" : timing.dueSoon ? "bg-amber-100 text-amber-900" : "bg-lavender text-primary")}>
                          <ElapsedTimer elapsedSec={timing.elapsedSec} className="text-base leading-none" />
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-muted">
                        {fmtTime(o.created_at)}
                        {o.status === "PREPARING" && timing.expectedMinutes != null ? ` · expected ${timing.expectedMinutes} min` : ""}
                      </p>
                      {timing.delayed && <p className="mt-2 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-extrabold text-white">Delayed · {formatOverdue(timing.overdueSec)}</p>}
                      {timing.progress != null && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-lavender">
                          <div className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear", timing.delayed ? "bg-red-600" : timing.dueSoon ? "bg-amber-500" : "bg-royal")} style={{ width: `${Math.max(2, timing.progress * 100)}%` }} />
                        </div>
                      )}
                      <ul className="mt-2.5 space-y-1 text-sm">
                        {(o.items ?? []).map((i, ix) => (
                          <li key={ix} className="font-semibold"><span className="font-extrabold text-primary">{i.quantity}×</span> {i.name ?? i.item_name ?? "Item"}</li>
                        ))}
                        {!(o.items ?? []).length && <li className="text-muted">Items not in payload</li>}
                      </ul>
                      <p className="mt-2 text-sm font-extrabold tabular-nums">{inr(o.total_paise)}</p>
                      {col.next && (
                        <Button variant={timing.delayed ? "danger" : "primary"} className={cn("mt-2.5 w-full py-2.5 text-sm", timing.delayed && "animate-attention")} onClick={() => void advance(o, col.next!.status)}>
                          {timing.delayed && col.next.status === "READY" ? "Mark ready now" : col.next.label}
                        </Button>
                      )}
                      {col.status === "READY" && (
                        <Link href="/orders?tab=ready" className="mt-2.5 block rounded-xl bg-accent px-3 py-2.5 text-center text-sm font-extrabold text-white hover:bg-accent-light">
                          Verify pickup OTP
                        </Link>
                      )}
                      <Button variant="outline" className="mt-2 w-full px-2 py-1.5 text-xs" onClick={() => printTicket(o)}>Print ticket</Button>
                    </div>
                  );
                })}
                {!list.length && <Empty title="No orders" />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
