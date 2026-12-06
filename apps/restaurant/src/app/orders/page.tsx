"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type Order } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { selectedOutletId } from "@/app/outlets/page";
import { unlockAudio } from "@/lib/format";
import OrderCard from "@/components/OrderCard";
import { isOrderSoundEnabled } from "@/components/PendingOrderAlert";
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
  const [sound, setSound] = useState(true);
  const rid = restaurantId();

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params: Record<string, string> = rid ? { restaurant_id: rid } : {};
      const outlet = selectedOutletId();
      if (outlet) params.outlet_id = outlet;
      const list = await authedApi().listOrders(params);
      setOrders(list); setError("");
    } catch (e) { if (!silent) setError(errMsg(e)); } finally { if (!silent) setLoading(false); }
  }, [rid]);

  useEffect(() => {
    setSound(isOrderSoundEnabled());
    void load();
    const onSound = () => setSound(isOrderSoundEnabled());
    window.addEventListener("nahiq:sound-changed", onSound);
    return () => window.removeEventListener("nahiq:sound-changed", onSound);
  }, [load]);
  useEffect(() => { const t = setInterval(() => void load(true), 5000); return () => clearInterval(t); }, [load]);

  const shown = filter === "ALL" ? orders : orders.filter(o => o.status === filter);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Orders</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-muted">
            <Toggle checked={sound} onChange={v => {
              setSound(v);
              localStorage.setItem("nahiq_order_sound", v ? "1" : "0");
              window.dispatchEvent(new Event("nahiq:sound-changed"));
              if (v) void unlockAudio();
            }} label="Audible new-order alert" />
            Audible alert <span className="font-normal">(repeats until pending orders are accepted)</span></label>
          <Button variant="outline" onClick={() => void load()}>Refresh</Button>
        </div>
      </div>
      <p className="text-xs text-muted">Auto-refreshes every 5s. Only the transitions the backend state machine allows are offered on each card.</p>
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
