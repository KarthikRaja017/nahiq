"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { authedApi, errMsg, type Order, type OrderStatus } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { beep } from "@/lib/format";
import OrderCard from "@/components/OrderCard";
import { Button, Empty, ErrorBox, Select, Spinner, Toggle } from "@/components/ui";

const FILTERS: { value: string; label: string }[] = [
  { value: "ALL", label: "All orders" }, { value: "PENDING_ACCEPTANCE", label: "Pending acceptance" },
  { value: "ACCEPTED", label: "Accepted" }, { value: "PREPARING", label: "Preparing" },
  { value: "READY", label: "Ready" }, { value: "COLLECTED", label: "Collected" },
  { value: "REJECTED", label: "Rejected" }, { value: "CANCELLED", label: "Cancelled" },
];

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [sound, setSound] = useState(false);
  const prevPending = useRef(0);
  const rid = restaurantId();

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await authedApi().listOrders(rid ? { restaurant_id: rid } : {});
      const pending = list.filter(o => o.status === "PENDING_ACCEPTANCE").length;
      if (sound && pending > prevPending.current && prevPending.current > 0) beep();
      prevPending.current = pending;
      setOrders(list); setError("");
    } catch (e) { if (!silent) setError(errMsg(e)); } finally { if (!silent) setLoading(false); }
  }, [rid, sound]);

  useEffect(() => { setSound(localStorage.getItem("nahiq_order_sound") === "1"); void load(); }, [load]);
  useEffect(() => { const t = setInterval(() => void load(true), 15000); return () => clearInterval(t); }, [load]);

  const shown = filter === "ALL" ? orders : orders.filter(o => o.status === filter);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Orders</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-muted">
            <Toggle checked={sound} onChange={v => { setSound(v); localStorage.setItem("nahiq_order_sound", v ? "1" : "0"); }} label="Audible new-order alert" />
            Audible alert <span className="font-normal">(beep on new pending order, off by default)</span></label>
          <Button variant="outline" onClick={() => void load()}>Refresh</Button>
        </div>
      </div>
      <p className="text-xs text-muted">Auto-refreshes every 15s. Only the transitions the backend state machine allows are offered on each card.</p>
      <div className="w-64"><Select value={filter} onValueChange={setFilter} options={FILTERS} /></div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {loading ? <Spinner /> : shown.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map(o => <OrderCard key={o.id} order={o} onChanged={() => void load(true)} />)}
        </div>
      ) : <Empty title="No orders match this filter" hint="New orders appear here as customers place them." />}
    </div>
  );
}
