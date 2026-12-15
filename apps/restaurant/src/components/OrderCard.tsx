"use client";
import { useState } from "react";
import { AlarmClock, CheckCircle2, Clock, Flame, QrCode, Receipt, ShieldCheck, User } from "lucide-react";
import { authedApi, errMsg } from "@/lib/api";
import { ALLOWED } from "@/lib/orders";
import { fmtTime, inr } from "@/lib/format";
import {
  formatOverdue,
  orderTiming,
  type PartnerOrder,
  type PrepMap,
} from "@/lib/orderTiming";
import ElapsedTimer, { useNow } from "./ElapsedTimer";
import { Badge, Button, Dialog, Input, Label, Textarea, cn } from "./ui";

const STATUS_LABEL: Record<string, string> = {
  PENDING_ACCEPTANCE: "New order",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  READY: "Ready for pickup",
  COLLECTED: "Collected",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  REFUND_PENDING: "Refund pending",
  REFUNDED: "Refunded",
};

export default function OrderCard({
  order,
  onChanged,
  showOtp = true,
  prepMap,
  avgPrepMinutes = null,
}: {
  order: PartnerOrder;
  onChanged: () => void;
  showOtp?: boolean;
  prepMap?: PrepMap;
  avgPrepMinutes?: number | null;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [otpOpen, setOtpOpen] = useState(false);
  const [otp, setOtp] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [qrToken, setQrToken] = useState("");

  const live = ["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY"].includes(order.status);
  const now = useNow(live);
  const timing = orderTiming(order, now, prepMap ?? new Map(), avgPrepMinutes);
  const { delayed, dueSoon } = timing;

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
  const actions = ALLOWED[order.status] ?? [];
  const primary = actions.find((a) => a.variant === "primary" || a.variant === "orange");
  const secondary = actions.filter((a) => a !== primary);
  const waitingLong = order.status === "PENDING_ACCEPTANCE" && timing.elapsedSec >= 120;

  const timerLabel =
    order.status === "PENDING_ACCEPTANCE"
      ? "Waiting for acceptance"
      : order.status === "ACCEPTED"
        ? "Accepted · not started"
        : order.status === "PREPARING"
          ? delayed
            ? "Delayed"
            : "Under preparation"
          : order.status === "READY"
            ? "Waiting for pickup"
            : null;

  return (
    <article
      className={cn(
        "flex flex-col rounded-[18px] border bg-white p-4 transition-[border-color,box-shadow] duration-200 sm:p-5",
        delayed
          ? "border-red-300 bg-[#fffafa] shadow-[0_0_0_1px_rgba(217,45,32,0.25),0_14px_30px_-16px_rgba(217,45,32,0.45)]"
          : "border-line/80 shadow-[0_1px_2px_rgba(33,19,63,0.05),0_10px_28px_-18px_rgba(53,16,120,0.18)] hover:border-royal/30"
      )}
      aria-label={`Order ${orderNum}, ${STATUS_LABEL[order.status] ?? order.status}${delayed ? ", delayed" : ""}`}
    >
      {/* Header: ID + placed time, status chip */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[17px] font-extrabold leading-tight text-ink">
            ID: {orderNum}
            <span className="ml-2 align-middle text-[13px] font-semibold text-muted">
              {fmtTime(order.created_at)}
            </span>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-1">
              <User size={12} />
              {order.user_id != null ? `Customer #${order.user_id}` : "Customer"}
              {order.source && order.source !== "nahiq" ? ` · via ${order.source}` : ""}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock size={12} />
              {order.pickup_mode === "scheduled" && order.scheduled_pickup_at
                ? `Pickup ${fmtTime(order.scheduled_pickup_at)}`
                : "Quick Pickup"}
            </span>
          </p>
        </div>
        <Badge status={delayed ? "REJECTED" : order.status}>
          {delayed ? "Delayed" : STATUS_LABEL[order.status] ?? order.status}
        </Badge>
      </div>

      {/* Live elapsed timer strip */}
      {live && timerLabel && (
        <div
          className={cn(
            "mt-3.5 rounded-xl px-3.5 py-2.5",
            delayed
              ? "bg-red-600 text-white"
              : dueSoon || waitingLong
                ? "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-200"
                : order.status === "READY"
                  ? "bg-emerald-50 text-emerald-900 ring-1 ring-inset ring-emerald-200"
                  : "bg-lavender/70 text-primary ring-1 ring-inset ring-lavender-light"
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
              {delayed ? (
                <AlarmClock size={15} className="shrink-0" />
              ) : order.status === "READY" ? (
                <CheckCircle2 size={15} className="shrink-0" />
              ) : (
                <Flame size={15} className="shrink-0" />
              )}
              <span className="truncate">
                {timerLabel}
                {delayed && timing.overdueSec > 0 ? ` · ${formatOverdue(timing.overdueSec)}` : ""}
              </span>
            </span>
            <ElapsedTimer elapsedSec={timing.elapsedSec} className="text-xl leading-none" />
          </div>
          {timing.progress != null && (
            <div
              className={cn("mt-2 h-1.5 overflow-hidden rounded-full", delayed ? "bg-white/30" : "bg-white/80")}
              role="progressbar"
              aria-valuenow={Math.round(timing.progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Preparation progress against expected time"
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-1000 ease-linear",
                  delayed ? "bg-white" : dueSoon ? "bg-amber-500" : "bg-royal"
                )}
                style={{ width: `${Math.max(2, timing.progress * 100)}%` }}
              />
            </div>
          )}
          {order.status === "PREPARING" && timing.expectedMinutes != null && (
            <p className={cn("mt-1.5 text-[11px] font-semibold", delayed ? "text-white/85" : "opacity-75")}>
              Expected in {timing.expectedMinutes} min
              {delayed ? " — mark ready as soon as it is packed" : ""}
            </p>
          )}
        </div>
      )}

      {/* Items */}
      <ul className="mt-3.5 flex-1 space-y-2">
        {items.length ? (
          items.map((it, i) => {
            const itemName = it.name ?? it.item_name ?? "Item";
            const cust =
              it.customisations && Object.keys(it.customisations).length
                ? Object.entries(it.customisations)
                    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
                    .join(", ")
                : "";
            const snaps = (it.customisation_snapshots ?? []).length
              ? (it.customisation_snapshots ?? [])
                  .map((s) => `${s.group_name}: ${s.option_name ?? ""}`)
                  .join(", ")
              : "";
            const lineTotal = it.line_total_paise ?? (it.unit_price_paise ?? 0) * it.quantity;
            return (
              <li key={i} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 font-semibold text-ink">
                  <span className="font-extrabold text-primary">{it.quantity} ×</span> {itemName}
                  {(cust || snaps) && (
                    <span className="block text-xs font-medium text-muted">
                      {[cust, snaps].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">{inr(lineTotal)}</span>
              </li>
            );
          })
        ) : (
          <li className="text-xs text-muted">Order item breakdown unavailable in summary payload.</li>
        )}
      </ul>

      {(order.rejection_reason || order.cancellation_reason) && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
          {order.rejection_reason ?? order.cancellation_reason}
        </p>
      )}

      {/* Total bill */}
      <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-dashed border-line pt-3">
        <span className="flex items-center gap-2 text-sm font-bold text-ink">
          Total bill
          <Badge status={order.payment_status}>{order.payment_status}</Badge>
          {order.payment_method && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
              {order.payment_method}
            </span>
          )}
        </span>
        <span className="text-[17px] font-extrabold tabular-nums text-ink">{inr(order.total_paise)}</span>
      </div>
      {(order.discount_paise ?? 0) > 0 && (
        <p className="mt-0.5 text-right text-xs font-semibold text-emerald-700">
          Includes {inr(order.discount_paise)} discount
          {order.coupon_code ? ` (${order.coupon_code})` : ""}
        </p>
      )}

      {/* Actions: one prominent primary, quiet secondaries */}
      {(primary || secondary.length > 0 || (showOtp && order.status === "READY") || order.payment_status === "PAID") && (
        <div className="mt-3.5 flex flex-wrap gap-2">
          {primary && (
            <Button
              variant={delayed ? "danger" : primary.variant === "orange" ? "orange" : "primary"}
              disabled={!!busy}
              onClick={() => void doStatus(primary.status)}
              className={cn("min-w-36 flex-1 py-3 text-sm", delayed && "animate-attention")}
            >
              {busy === primary.status ? "Working…" : delayed && primary.status === "READY" ? "Mark ready now" : primary.label}
            </Button>
          )}
          {showOtp && order.status === "READY" && (
            <Button
              variant="orange"
              onClick={() => setOtpOpen(true)}
              className={cn("min-w-36 flex-1 py-3 text-sm", timing.elapsedSec >= 600 && "animate-attention")}
            >
              <ShieldCheck size={15} /> Verify pickup OTP
            </Button>
          )}
          {secondary.map((a) => (
            <Button
              key={a.status}
              variant="outline"
              disabled={!!busy}
              onClick={() => (a.status === "REJECTED" ? setRejectOpen(true) : void doStatus(a.status))}
              className={cn("py-3", a.variant === "danger" && "text-red-700 hover:border-red-300 hover:bg-red-50")}
            >
              {busy === a.status ? "…" : a.label}
            </Button>
          ))}
          {showOtp && order.status === "READY" && (
            <Button variant="outline" onClick={() => setQrOpen(true)} className="py-3">
              <QrCode size={15} /> QR
            </Button>
          )}
          {order.payment_status === "PAID" && (
            <Button variant="ghost" disabled={busy === "invoice"} onClick={() => void openInvoice()} className="py-3">
              <Receipt size={15} /> {busy === "invoice" ? "…" : "Invoice"}
            </Button>
          )}
        </div>
      )}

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
    </article>
  );
}
