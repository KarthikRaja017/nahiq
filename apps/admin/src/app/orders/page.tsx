"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, type Order, type RefundRow } from "@/lib/api";
import { fmtTime, inr } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorBox, Input, Select, Spinner, Table } from "@/components/ui";

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [status, setStatus] = useState("ALL"); const [pay, setPay] = useState("ALL");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [refundReason, setRefundReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([authedApi().listOrders(), authedApi().listAdminRefunds().catch(() => [] as RefundRow[])])
      .then(([os, rf]) => { setOrders(os); setRefunds(rf); })
      .catch(e => setError(errMsg(e))).finally(() => setLoading(false));
  }, []);
  async function refund(orderId: string) {
    const reason = refundReason[orderId];
    if (!reason?.trim()) { setError("A reason is required for every refund — it goes into the audit log."); return; }
    setBusy(true);
    try {
      const r = await authedApi().createRefund({ order_id: Number(orderId), reason });
      setRefunds(prev => [{ id: r.id, order_id: Number(orderId), amount_paise: r.amount_paise, status: r.status, reason, created_at: new Date().toISOString() }, ...prev]);
      const os = await authedApi().listOrders(); setOrders(os);
      if (r.status === "PENDING") setError("Refund recorded as PENDING — the live payment provider is not configured, so no money was moved. Complete it manually with the gateway and keep the verification record.");
      else setError("");
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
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
        <Card className="p-2"><Table head={["Order", "Restaurant", "Created", "Total", "Order status", "Payment", "Invoice", "Refund"]}>
          {shown.map(o => (
            <tr key={o.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">#{o.order_number ?? String(o.id)}</td>
              <td className="px-3 py-2 font-mono text-xs">{String(o.restaurant_id).slice(0, 8)}…</td>
              <td className="px-3 py-2">{fmtTime(o.created_at)}</td>
              <td className="px-3 py-2">{inr(o.total_paise)}</td>
              <td className="px-3 py-2"><Badge status={o.status} /></td>
              <td className="px-3 py-2"><Badge status={o.payment_status} /></td>
              <td className="px-3 py-2">{o.payment_status === "PAID" ? <Button variant="outline" className="px-3 py-1 text-xs" onClick={() => void openInvoice(o.id)}>View invoice</Button> : "—"}</td>
              <td className="px-3 py-2">{["PAID", "AUTHORIZED", "PARTIALLY_REFUNDED"].includes(o.payment_status) ? (
                <div className="flex flex-col gap-1">
                  <Input value={refundReason[o.id] ?? ""} onChange={e => setRefundReason({ ...refundReason, [o.id]: e.target.value })} placeholder="Refund reason" />
                  <Button variant="danger" className="px-2 py-1 text-xs" disabled={busy || !(refundReason[o.id] ?? "").trim()} onClick={() => void refund(o.id)}>Refund full amount</Button>
                </div>
              ) : "—"}</td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No orders match these filters" />}
      <Card className="p-4">
        <h2 className="mb-1 font-extrabold">Refunds</h2>
        <p className="mb-3 text-xs text-muted">Refunds are never auto-issued: a refund is either issued by the configured gateway, or recorded as PENDING with the reason in the audit log until a verified manual refund is recorded. Full-order refunds only from this page.</p>
        {refunds.length ? (
          <Table head={["Refund", "Order", "Amount", "Status", "Reason", "Provider ref", "Created"]}>
            {refunds.map(r => (
              <tr key={r.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">#{r.id}</td>
                <td className="px-3 py-2">#{r.order_id}</td>
                <td className="px-3 py-2 font-bold">{inr(r.amount_paise)}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2">{r.reason ?? "—"}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.provider_refund_id ?? "—"}</td>
                <td className="px-3 py-2">{r.created_at ? fmtTime(r.created_at) : "—"}</td>
              </tr>
            ))}
          </Table>
        ) : <Empty title="No refunds yet" />}
      </Card>
    </div>
  );
}
