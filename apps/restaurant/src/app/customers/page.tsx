"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { authedApi, errMsg, type Order } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

type CustomerRow = { user_id: number; orders: number; total_paise: number; last_order: string };

export default function CustomersPage() {
  const [rid, setRid] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try { setOrders(await authedApi().listOrders({ restaurant_id: id })); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  const customers = useMemo<CustomerRow[]>(() => {
    const map = new Map<number, CustomerRow>();
    for (const o of orders) {
      const row = map.get(o.user_id as number) ?? { user_id: o.user_id as number, orders: 0, total_paise: 0, last_order: "" };
      row.orders += 1;
      row.total_paise += o.total_paise;
      if (!row.last_order || o.created_at > row.last_order) row.last_order = o.created_at;
      map.set(o.user_id as number, row);
    }
    return [...map.values()].sort((a, b) => b.orders - a.orders);
  }, [orders]);

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Customers</h1>
      <p className="text-sm text-muted">Customers who have ordered from this restaurant — built from live orders. Names and contact details are not exposed to the portal; use order IDs for support follow-ups.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}
      {customers.length ? (
        <Card className="p-4">
          <Table head={["Customer", "Orders", "Total spent", "Last order"]}>
            {customers.map(c => (
              <tr key={c.user_id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">Customer #{c.user_id}</td>
                <td className="px-3 py-2">{c.orders}</td>
                <td className="px-3 py-2">{inr(c.total_paise)}</td>
                <td className="px-3 py-2">{new Date(c.last_order).toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No customers yet" hint="Customers appear here once they place their first order." />}
    </div>
  );
}
