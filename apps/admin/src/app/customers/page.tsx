"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, type Order } from "@/lib/api";
import { inr, todayISO } from "@/lib/format";
import { Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

export default function CustomersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  useEffect(() => { authedApi().listOrders().then(setOrders).catch(e => setError(errMsg(e))).finally(() => setLoading(false)); }, []);
  if (loading) return <Spinner />;
  // No customer endpoint exists in the contract, and orders carry no customer
  // id/name. So this page is honest about what it can show: order-derived
  // activity grouped by restaurant, labelled as derived.
  const byRest = new Map<string, { orders: number; spend: number; last: string }>();
  orders.forEach(o => {
    const cur = byRest.get(o.restaurant_id) ?? { orders: 0, spend: 0, last: "" };
    cur.orders += 1; cur.spend += o.total_paise; if (o.created_at > cur.last) cur.last = o.created_at;
    byRest.set(o.restaurant_id, cur);
  });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Customers</h1>
      <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">Derived from orders data — no customer-list endpoint exists in the backend contract, and orders carry no customer id or name, so individual customers cannot be listed. The table below groups order activity by restaurant instead.</p>
      {error && <ErrorBox message={error} />}
      {orders.length ? (
        <Card className="p-2"><Table head={["Restaurant id", "Orders", "Total spend", "Last order"]}>
          {[...byRest.entries()].map(([id, v]) => (
            <tr key={id} className="border-b border-line"><td className="px-3 py-2 font-mono text-xs">{id}</td><td className="px-3 py-2">{v.orders}</td><td className="px-3 py-2">{inr(v.spend)}</td><td className="px-3 py-2">{v.last ? new Date(v.last).toLocaleString("en-IN") : "—"}</td></tr>))}
        </Table></Card>
      ) : <Empty title="No customer activity yet" hint={`No orders found${todayISO() ? "" : ""}.`} />}
    </div>
  );
}
