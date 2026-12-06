"use client";
import { useState } from "react";
import type { Order } from "@/lib/api";
import { authedApi, errMsg } from "@/lib/api";
import { ALLOWED } from "@/lib/orders";
import { fmtTime, inr, minsAgo } from "@/lib/format";
import { Badge, Button, Dialog, Input, Label, Textarea } from "./ui";

export default function OrderCard({ order, onChanged, showOtp = true }: { order: Order; onChanged: () => void; showOtp?: boolean }) {
  const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false); const [reason, setReason] = useState("");
  const [otpOpen, setOtpOpen] = useState(false); const [otp, setOtp] = useState("");
  const [qrOpen, setQrOpen] = useState(false); const [qrToken, setQrToken] = useState("");
  async function doStatus(status: import("@/lib/api").OrderStatus, r?: string) {
    setBusy(status); setError("");
    try { await authedApi().updateOrderStatus(order.id, status, r); window.dispatchEvent(new Event("nahiq:orders-changed")); onChanged(); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  async function doVerify() {
    setBusy("verify"); setError("");
    try { await authedApi().verifyPickup(order.id, otp); setOtpOpen(false); setOtp(""); window.dispatchEvent(new Event("nahiq:orders-changed")); onChanged(); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  async function doVerifyQr() {
    setBusy("verify-qr"); setError("");
    try { await authedApi().verifyPickupQr(order.id, qrToken); setQrOpen(false); setQrToken(""); window.dispatchEvent(new Event("nahiq:orders-changed")); onChanged(); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  async function openInvoice() {
    setBusy("invoice"); setError("");
    try {
      const html = await authedApi().getOrderInvoiceHtml(order.id);
      const w = window.open("", "_blank");
      if (w) { w.document.write(html); w.document.close(); }
    } catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  const orderNum = order.order_number ?? String(order.id);
  const items = order.items ?? [];
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="font-extrabold text-ink">#{orderNum}</p><p className="text-xs text-muted">{fmtTime(order.created_at)} · {minsAgo(order.created_at)}</p></div>
        <div className="flex gap-2"><Badge status={order.status} /><Badge status={order.payment_status}>{order.payment_status}</Badge></div>
      </div>
      <div className="mt-3 space-y-1 text-sm">
        {items.length ? items.map((it, i) => {
          const itemName = it.name ?? it.item_name ?? "Item";
          const cust = it.customisations && Object.keys(it.customisations).length
            ? ` (${Object.entries(it.customisations).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`).join(", ")})`
            : "";
          const snaps = (it.customisation_snapshots ?? []).length
            ? ` — ${(it.customisation_snapshots ?? []).map(s => `${s.group_name}: ${s.option_name ?? ""}`).join(", ")}`
            : "";
          return <p key={i} className="flex justify-between"><span>{it.quantity} × {itemName}{cust}{snaps}</span></p>;
        }) : <p className="text-muted">Items not included in this order payload — see order detail via API.</p>}
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-sm">
        <span className="font-extrabold">{inr(order.total_paise)}</span>
        <span className="text-muted">
          {order.pickup_mode === "scheduled" && order.scheduled_pickup_at
            ? `Scheduled · ${fmtTime(order.scheduled_pickup_at)}`
            : `Quick Pickup${order.pickup_slot_id ? ` · Slot ${order.pickup_slot_id}` : ""}`}
        </span>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {ALLOWED[order.status].map(a => (
          <Button key={a.status} variant={a.variant ?? "outline"} disabled={!!busy}
            className="px-3 py-1.5 text-xs"
            onClick={() => a.status === "REJECTED" ? setRejectOpen(true) : void doStatus(a.status)}>
            {busy === a.status ? "…" : a.label}</Button>
        ))}
        {showOtp && order.status === "READY" && (
          <>
            <Button variant="orange" className="px-3 py-1.5 text-xs" onClick={() => setOtpOpen(true)}>Verify pickup (OTP)</Button>
            <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={() => setQrOpen(true)}>Verify pickup (QR)</Button>
          </>
        )}
        {order.payment_status === "PAID" && (
          <Button variant="outline" className="px-3 py-1.5 text-xs" disabled={busy === "invoice"} onClick={() => void openInvoice()}>
            {busy === "invoice" ? "…" : "View / Print invoice"}
          </Button>
        )}
      </div>
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen} title="Reject order">
        <Label>Reason (sent to the customer)</Label>
        <Textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Item out of stock" />
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
          <Button variant="danger" disabled={!reason.trim()} onClick={() => { setRejectOpen(false); void doStatus("REJECTED", reason); }}>Reject order</Button></div>
      </Dialog>
      <Dialog open={otpOpen} onOpenChange={setOtpOpen} title={`Verify pickup — #${orderNum}`}>
        <p className="text-sm text-muted">Ask the customer for the pickup OTP shown in their app, then enter it here. This calls POST /orders/{order.id}/pickup-verify.</p>
        <div className="mt-3"><Label>Pickup OTP</Label><Input inputMode="numeric" value={otp} onChange={e => setOtp(e.target.value)} placeholder="6-digit OTP" /></div>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setOtpOpen(false)}>Cancel</Button>
          <Button disabled={!otp.trim() || !!busy} onClick={() => void doVerify()}>{busy === "verify" ? "Verifying…" : "Verify & mark collected"}</Button></div>
      </Dialog>
      <Dialog open={qrOpen} onOpenChange={setQrOpen} title={`Verify pickup (QR) — #${orderNum}`}>
        <p className="text-sm text-muted">Scan the customer&apos;s Quick Pickup Pass QR code (or paste the token). The pass is single-use — a second verification attempt is rejected. This calls POST /orders/{order.id}/pickup-verify-qr.</p>
        <div className="mt-3"><Label>QR token</Label><Input value={qrToken} onChange={e => setQrToken(e.target.value)} placeholder="Paste the QR token" /></div>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setQrOpen(false)}>Cancel</Button>
          <Button disabled={!qrToken.trim() || !!busy} onClick={() => void doVerifyQr()}>{busy === "verify-qr" ? "Verifying…" : "Verify & mark collected"}</Button></div>
      </Dialog>
    </div>
  );
}
