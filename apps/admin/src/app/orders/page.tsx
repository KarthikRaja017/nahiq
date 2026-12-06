"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, type Order } from "@/lib/api";
import { fmtTime, inr } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorBox, Select, Spinner, Table } from "@/components/ui";

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [status, setStatus] = useState("ALL"); const [pay, setPay] = useState("ALL");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  useEffect(() => { authedApi().listOrders().then(setOrders).catch(e => setError(errMsg(e))).finally(() => setLoading(false)); }, []);
  const shown = orders.filter(o => (status === "ALL" || o.status === status) && (pay === "ALL" || o.payment_status === pay));
  async function openInvoice(orderId: string) {
    try {
      const html = await authedApi().getOrderInvoiceHtml(orderId);
      const w = window.open("", "_blank");
      if (w) { w.document.write(html); w.document.close(); }
    } catch (e) { setError(errMsg(e)); }
  }
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">All orders</h1>
      <p className="text-sm text-muted">GET /orders, scoped server-side to your restaurants (City Manager: their city; KAM: mapped restaurants only).</p>
      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap gap-2">
        <div className="w-52"><Select value={status} onValueChange={setStatus} options={[{ value: "ALL", label: "Any order status" }, ...["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY", "COLLECTED", "REJECTED", "CANCELLED", "REFUND_PENDING", "REFUNDED"].map(s => ({ value: s, label: s }))]} /></div>
        <div className="w-52"><Select value={pay} onValueChange={setPay} options={[{ value: "ALL", label: "Any payment status" }, ...["PENDING", "AUTHORIZED", "PAID", "FAILED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REFUNDED"].map(s => ({ value: s, label: s }))]} /></div>
      </div>
      {shown.length ? (
        <Card className="p-2"><Table head={["Order", "Restaurant", "Created", "Total", "Order status", "Payment", "Invoice"]}>
          {shown.map(o => (
            <tr key={o.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">#{o.order_number ?? String(o.id)}</td>
              <td className="px-3 py-2 font-mono text-xs">{String(o.restaurant_id).slice(0, 8)}…</td>
              <td className="px-3 py-2">{fmtTime(o.created_at)}</td>
              <td className="px-3 py-2">{inr(o.total_paise)}</td>
              <td className="px-3 py-2"><Badge status={o.status} /></td>
              <td className="px-3 py-2"><Badge status={o.payment_status} /></td>
              <td className="px-3 py-2">{o.payment_status === "PAID" ? <Button variant="outline" className="px-3 py-1 text-xs" onClick={() => void openInvoice(o.id)}>View invoice</Button> : "—"}</td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No orders match these filters" />}
    </div>
  );
}
