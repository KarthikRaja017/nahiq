"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Order, type OrderStatus } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { fmtTime, inr, minsAgo } from "@/lib/format";
import { Badge, Button, Empty, ErrorBox, Spinner } from "@/components/ui";

const COLS: { status: OrderStatus; title: string; next?: { status: OrderStatus; label: string } }[] = [
  { status: "PENDING_ACCEPTANCE", title: "New", next: { status: "ACCEPTED", label: "Accept" } },
  { status: "ACCEPTED", title: "Accepted", next: { status: "PREPARING", label: "Start preparing" } },
  { status: "PREPARING", title: "Preparing", next: { status: "READY", label: "Mark ready" } },
  { status: "READY", title: "Ready", next: { status: "COLLECTED", label: "Mark collected" } },
];

export default function KdsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const rid = restaurantId();
  const load = useCallback(async () => {
    try { setOrders(await authedApi().listOrders(rid ? { restaurant_id: rid } : {})); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [rid]);
  useEffect(() => { setNow(Date.now()); void load(); const t = setInterval(() => void load(), 15000); const clock = setInterval(() => setNow(Date.now()), 30000); return () => { clearInterval(t); clearInterval(clock); }; }, [load]);
  async function advance(o: Order, status: OrderStatus) {
    try { await authedApi().updateOrderStatus(o.id, status); window.dispatchEvent(new Event("nahiq:orders-changed")); void load(); } catch (e) { setError(errMsg(e)); }
  }
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Kitchen Display</h1>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <div className="grid gap-3 lg:grid-cols-4">
        {COLS.map(col => {
          const list = orders.filter(o => o.status === col.status);
          return (
            <div key={col.status} className="rounded-2xl border border-line bg-lavender/40 p-3">
              <h2 className="mb-3 flex justify-between font-extrabold">{col.title}<Badge status={col.status}>{String(list.length)}</Badge></h2>
              <div className="space-y-3">
                {list.map(o => {
                  const ageMin = Math.floor((now - new Date(o.created_at).getTime()) / 60000);
                  const delayed = ageMin > 30 && col.status !== "READY";
                  return (
                    <div key={o.id} className="rounded-xl border border-line bg-white p-3">
                      <p className="text-lg font-extrabold">#{o.order_number ?? String(o.id)}</p>
                      <p className="text-sm text-muted">{fmtTime(o.created_at)} · {minsAgo(o.created_at)}</p>
                      <p className="mt-1 text-sm font-bold">Prep timer: {ageMin}m</p>
                      {delayed && <p className="mt-1 rounded-lg bg-red-100 px-2 py-1 text-xs font-bold text-red-800">⚠ Delayed — past 30 min</p>}
                      <p className="mt-1 text-sm">{(o.items ?? []).map(i => `${i.quantity}× ${i.name ?? i.item_name ?? "Item"}`).join(", ") || "Items not in payload"}</p>
                      <p className="mt-1 text-sm font-bold">{inr(o.total_paise)}</p>
                      {col.next && <Button className="mt-2 w-full px-2 py-1.5 text-xs" onClick={() => void advance(o, col.next!.status)}>{col.next.label}</Button>}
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
