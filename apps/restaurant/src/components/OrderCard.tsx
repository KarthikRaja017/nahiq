"use client";
import { useState } from "react";
import { Clock, QrCode, Receipt, ShieldCheck } from "lucide-react";
import type { Order } from "@/lib/api";
import { authedApi, errMsg } from "@/lib/api";
import { ALLOWED } from "@/lib/orders";
import { fmtTime, inr, minsAgo } from "@/lib/format";
import { Badge, Button, Dialog, Input, Label, Textarea } from "./ui";

export default function OrderCard({ order, onChanged, showOtp = true }: { order: Order; onChanged: () => void; showOtp?: boolean }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [otpOpen, setOtpOpen] = useState(false);
  const [otp, setOtp] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [qrToken, setQrToken] = useState("");

  async function doStatus(status: import("@/lib/api").OrderStatus, r?: string) {
    setBusy(status);
    setError("");
    try {
      await authedApi().updateOrderStatus(order.id, status, r);
      window.dispatchEvent(new Event("nahiq:orders-changed"));
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy("");
    }
  }

  async function doVerify() {
    setBusy("verify");
    setError("");
    try {
      await authedApi().verifyPickup(order.id, otp);
      setOtpOpen(false);
      setOtp("");
      window.dispatchEvent(new Event("nahiq:orders-changed"));
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy("");
    }
  }

  async function doVerifyQr() {
    setBusy("verify-qr");
    setError("");
    try {
      await authedApi().verifyPickupQr(order.id, qrToken);
      setQrOpen(false);
      setQrToken("");
      window.dispatchEvent(new Event("nahiq:orders-changed"));
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy("");
    }
  }

  async function openInvoice() {
    setBusy("invoice");
    setError("");
    try {
      const html = await authedApi().getOrderInvoiceHtml(order.id);
      const w = window.open("", "_blank");
      if (w) {
        w.document.write(html);
        w.document.close();
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy("");
    }
  }

  const orderNum = order.order_number ?? String(order.id);
  const items = order.items ?? [];

  return (
    <div className="rounded-2xl border border-line/90 bg-white p-4 shadow-[0_1px_2px_rgba(33,19,63,0.04),0_8px_20px_-14px_rgba(53,16,120,0.12)] transition-[border-color] duration-150 hover:border-royal/30">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line/60 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-base font-extrabold text-ink">#{orderNum}</p>
            <span className="inline-flex items-center gap-1 rounded-full bg-lavender/70 px-2 py-0.5 text-[11px] font-semibold text-primary">
              <Clock size={11} />
              {order.pickup_mode === "scheduled" && order.scheduled_pickup_at
                ? `Scheduled · ${fmtTime(order.scheduled_pickup_at)}`
                : `Quick Pickup${order.pickup_slot_id ? ` · Slot ${order.pickup_slot_id}` : ""}`}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {fmtTime(order.created_at)} · {minsAgo(order.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge status={order.status} />
          <Badge status={order.payment_status}>{order.payment_status}</Badge>
        </div>
      </div>

      <div className="mt-3 space-y-1.5 text-sm">
        {items.length ? (
          items.map((it, i) => {
            const itemName = it.name ?? it.item_name ?? "Item";
            const cust =
              it.customisations && Object.keys(it.customisations).length
                ? ` (${Object.entries(it.customisations)
                    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
                    .join(", ")})`
                : "";
            const snaps = (it.customisation_snapshots ?? []).length
              ? ` — ${(it.customisation_snapshots ?? []).map((s) => `${s.group_name}: ${s.option_name ?? ""}`).join(", ")}`
              : "";
            return (
              <div key={i} className="flex items-start justify-between gap-2 rounded-lg bg-[var(--color-surface)] px-2.5 py-1.5">
                <span className="font-medium text-ink">
                  <b className="text-primary">{it.quantity}×</b> {itemName}
                  <span className="text-xs text-muted">
                    {cust}
                    {snaps}
                  </span>
                </span>
              </div>
            );
          })
        ) : (
          <p className="text-xs text-muted">Order item breakdown unavailable in summary payload.</p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Order Total</p>
          <p className="text-lg font-extrabold text-ink tabular-nums">{inr(order.total_paise)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {ALLOWED[order.status].map((a) => (
            <Button
              key={a.status}
              size="sm"
              variant={a.variant ?? "outline"}
              disabled={!!busy}
              onClick={() => (a.status === "REJECTED" ? setRejectOpen(true) : void doStatus(a.status))}
            >
              {busy === a.status ? "…" : a.label}
            </Button>
          ))}
          {showOtp && order.status === "READY" && (
            <>
              <Button size="sm" variant="orange" onClick={() => setOtpOpen(true)}>
                <ShieldCheck size={13} /> Verify OTP
              </Button>
              <Button size="sm" variant="outline" onClick={() => setQrOpen(true)}>
                <QrCode size={13} /> Scan QR
              </Button>
            </>
          )}
          {order.payment_status === "PAID" && (
            <Button size="sm" variant="outline" disabled={busy === "invoice"} onClick={() => void openInvoice()}>
              <Receipt size={13} /> {busy === "invoice" ? "…" : "Invoice"}
            </Button>
          )}
        </div>
      </div>

      {error && <p className="mt-2.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">{error}</p>}

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen} title="Reject order">
        <Label>Reason (sent to the customer)</Label>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Item out of stock" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setRejectOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={!reason.trim()}
            onClick={() => {
              setRejectOpen(false);
              void doStatus("REJECTED", reason);
            }}
          >
            Reject order
          </Button>
        </div>
      </Dialog>

      <Dialog open={otpOpen} onOpenChange={setOtpOpen} title={`Verify pickup — #${orderNum}`}>
        <p className="text-sm text-muted">
          Ask the customer for the pickup OTP shown in their app, then enter it here.
        </p>
        <div className="mt-3">
          <Label>Pickup OTP</Label>
          <Input inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit OTP" />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOtpOpen(false)}>
            Cancel
          </Button>
          <Button disabled={!otp.trim() || !!busy} onClick={() => void doVerify()}>
            {busy === "verify" ? "Verifying…" : "Verify & mark collected"}
          </Button>
        </div>
      </Dialog>

      <Dialog open={qrOpen} onOpenChange={setQrOpen} title={`Verify pickup (QR) — #${orderNum}`}>
        <p className="text-sm text-muted">
          Scan the customer&apos;s Quick Pickup Pass QR code or paste the single-use token below.
        </p>
        <div className="mt-3">
          <Label>QR token</Label>
          <Input value={qrToken} onChange={(e) => setQrToken(e.target.value)} placeholder="Paste the QR token" />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setQrOpen(false)}>
            Cancel
          </Button>
          <Button variant="orange" disabled={!qrToken.trim() || !!busy} onClick={() => void doVerifyQr()}>
            {busy === "verify-qr" ? "Verifying…" : "Verify QR & mark collected"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
