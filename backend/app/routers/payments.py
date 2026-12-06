"""Payments + refunds.

Webhook: provider-specific signature verification (Phase 5):
- Razorpay: X-Razorpay-Signature = HMAC_SHA256(order_id|payment_id,
  RAZORPAY_WEBHOOK_SECRET).
- Cashfree: x-webhook-signature = HMAC_SHA256(timestamp + raw_body,
  CASHFREE_WEBHOOK_SECRET) with timestamp from x-webhook-timestamp.
- Generic fallback: X-Webhook-Signature = HMAC_SHA256(raw_body,
  PAYMENT_WEBHOOK_SECRET) — used by the simulated provider and tests.
Local dev uses provider="simulated" + POST /payments/{order_id}/simulate-paid.
Live checkout: POST /payments/create-checkout (Razorpay Order / Cashfree
Session); without provider keys it answers 503 "not configured".
"""
import hashlib
import hmac
import json

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import (forbid_limited_restaurant_staff, get_current_user,
                           log_audit, require_restaurant_access)
from app.models import Order, Payment, PaymentTransaction, Refund, User
from app.schemas import RefundCreate
from app.services import order_service
from app.services.coupons import release_redemption
from app.services.invoices import generate_order_invoice

router = APIRouter(tags=["payments"])


class ProviderNotConfigured(Exception):
    """Raised when a live payment provider has no credentials."""


def _cashfree_base() -> str:
    return ("https://api.cashfree.com/pg" if settings.CASHFREE_ENVIRONMENT == "PRODUCTION"
            else "https://sandbox.cashfree.com/pg")


def _verify_provider_signature(raw: bytes, payload: dict,
                               razorpay_sig: str | None,
                               cashfree_sig: str | None,
                               cashfree_ts: str | None,
                               generic_sig: str | None) -> None:
    """Verify a webhook signature using the right provider secret.
    Raises 401 on mismatch; missing signature is rejected when any
    webhook secret is configured (webhooks must always be signed)."""
    if razorpay_sig and settings.RAZORPAY_WEBHOOK_SECRET:
        msg = f"{payload.get('order_id', '')}|{payload.get('provider_payment_id', '')}"
        expected = hmac.new(settings.RAZORPAY_WEBHOOK_SECRET.encode(), msg.encode(),
                            hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, razorpay_sig):
            raise HTTPException(status_code=401, detail="Invalid Razorpay webhook signature")
        return
    if cashfree_sig and settings.CASHFREE_WEBHOOK_SECRET:
        msg = f"{cashfree_ts or ''}".encode() + raw
        expected = hmac.new(settings.CASHFREE_WEBHOOK_SECRET.encode(), msg,
                            hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, cashfree_sig):
            raise HTTPException(status_code=401, detail="Invalid Cashfree webhook signature")
        return
    if settings.PAYMENT_WEBHOOK_SECRET and not generic_sig:
        raise HTTPException(status_code=401, detail="Missing webhook signature")
    if generic_sig:
        expected = hmac.new(settings.PAYMENT_WEBHOOK_SECRET.encode(), raw,
                            hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, generic_sig):
            raise HTTPException(status_code=401, detail="Invalid webhook signature")


def refund_via_provider(payment: Payment, amount_paise: int) -> str | None:
    """Issue a real gateway refund. Returns the provider refund id.
    Simulated payments are completed locally (no gateway call).
    Raises ProviderNotConfigured when the provider has no credentials."""
    provider = payment.provider or "simulated"
    if provider == "simulated":
        return None
    if provider == "razorpay":
        if not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
            raise ProviderNotConfigured("RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set")
        resp = httpx.post(
            f"https://api.razorpay.com/v1/payments/{payment.provider_payment_id}/refund",
            json={"amount": amount_paise},
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET), timeout=20)
        resp.raise_for_status()
        return resp.json().get("id")
    if provider == "cashfree":
        if not (settings.CASHFREE_APP_ID and settings.CASHFREE_SECRET_KEY):
            raise ProviderNotConfigured("CASHFREE_APP_ID / CASHFREE_SECRET_KEY are not set")
        resp = httpx.post(
            f"{_cashfree_base()}/orders/{payment.provider_payment_id}/refunds",
            json={"refund_amount": amount_paise / 100, "refund_id": f"nahiq-{payment.id}",
                  "refund_note": "Order refund"},
            headers={"x-client-id": settings.CASHFREE_APP_ID,
                     "x-client-secret": settings.CASHFREE_SECRET_KEY,
                     "x-api-version": "2023-08-01"}, timeout=20)
        resp.raise_for_status()
        return str(resp.json().get("cf_refund_id") or resp.json().get("refund_id"))
    raise ProviderNotConfigured(f"Unknown payment provider '{provider}'")


@router.post("/payments/create-checkout")
def create_checkout(data: dict, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    """Create a live gateway checkout for an order (Phase 5 structure).
    Returns the provider's checkout payload the mobile app opens
    (Razorpay Order / Cashfree Session). Without provider keys it answers
    503 — no live money moves until keys are configured (see docs/go-live.md)."""
    order = db.get(Order, data.get("order_id"))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != user.id and user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Not your order")
    if order.payment_status == "PAID":
        raise HTTPException(status_code=400, detail="Order is already paid")
    provider = settings.PAYMENT_PROVIDER
    if provider == "simulated":
        if settings.ENVIRONMENT != "development":
            raise HTTPException(status_code=503, detail="Payment provider not configured")
        return {"provider": "simulated", "order_id": order.id,
                "amount_paise": order.total_paise, "currency": "INR",
                "checkout": "dev-only — use POST /payments/{id}/simulate-paid"}
    if provider == "razorpay":
        if not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
            raise HTTPException(status_code=503, detail="Razorpay is not configured")
        resp = httpx.post("https://api.razorpay.com/v1/orders",
                          json={"amount": order.total_paise, "currency": "INR",
                                "receipt": f"nahiq-{order.id}",
                                "notes": {"nahiq_order_id": str(order.id)}},
                          auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
                          timeout=20)
        resp.raise_for_status()
        body = resp.json()
        return {"provider": "razorpay", "order_id": order.id,
                "razorpay_order_id": body["id"], "key_id": settings.RAZORPAY_KEY_ID,
                "amount_paise": order.total_paise, "currency": "INR"}
    if provider == "cashfree":
        if not (settings.CASHFREE_APP_ID and settings.CASHFREE_SECRET_KEY):
            raise HTTPException(status_code=503, detail="Cashfree is not configured")
        resp = httpx.post(f"{_cashfree_base()}/orders",
                          json={"order_id": f"nahiq-{order.id}",
                                "order_amount": order.total_paise / 100,
                                "order_currency": "INR",
                                "customer_details": {"customer_id": str(order.user_id),
                                                     "customer_phone": ""}},
                          headers={"x-client-id": settings.CASHFREE_APP_ID,
                                   "x-client-secret": settings.CASHFREE_SECRET_KEY,
                                   "x-api-version": "2023-08-01"}, timeout=20)
        resp.raise_for_status()
        body = resp.json()
        return {"provider": "cashfree", "order_id": order.id,
                "payment_session_id": body.get("payment_session_id"),
                "amount_paise": order.total_paise, "currency": "INR"}
    raise HTTPException(status_code=503, detail=f"Unknown PAYMENT_PROVIDER '{provider}'")


def _set_payment_status(db, order, status):
    order.payment_status = status
    db.flush()


@router.post("/payments/webhook")
async def webhook(request: Request, db: Session = Depends(get_db),
                  signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
                  razorpay_sig: str | None = Header(default=None, alias="X-Razorpay-Signature"),
                  cashfree_sig: str | None = Header(default=None, alias="x-webhook-signature"),
                  cashfree_ts: str | None = Header(default=None, alias="x-webhook-timestamp")):
    raw = await request.body()
    try:
        payload = json.loads(raw.decode() or "{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON body")
    # Provider-specific signature verification (Phase 5); falls back to
    # the generic HMAC for the simulated provider and existing tests.
    _verify_provider_signature(raw, payload, razorpay_sig, cashfree_sig,
                               cashfree_ts, signature)
    provider = payload.get("provider", "simulated")
    event_id = payload.get("event_id")
    event_type = payload.get("event_type", "")
    order_id = payload.get("order_id")
    if not event_id or not order_id:
        raise HTTPException(status_code=400, detail="event_id and order_id are required")
    # Idempotent by provider event id.
    if db.query(PaymentTransaction).filter_by(provider_event_id=event_id).first():
        return {"received": True, "duplicate": True}
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    payment = db.query(Payment).filter_by(order_id=order.id).first()
    if not payment:
        payment = Payment(order_id=order.id, provider=provider, amount_paise=order.total_paise,
                          status="PENDING", method=order.payment_method)
        db.add(payment)
        db.flush()
    status_map = {"payment.captured": "PAID", "payment.paid": "PAID", "payment.authorized": "AUTHORIZED",
                  "payment.failed": "FAILED", "payment.refunded": "REFUNDED"}
    new_status = status_map.get(event_type, payload.get("status", "PAID"))
    payment.status = new_status
    payment.provider_payment_id = payload.get("provider_payment_id")
    _set_payment_status(db, order, new_status)
    if new_status == "FAILED":
        # Payment failed: the coupon/offer redemption is released so the
        # customer can use it again (same rule as cancellation).
        release_redemption(db, order.id)
    db.add(PaymentTransaction(payment_id=payment.id, order_id=order.id, provider=provider,
                              provider_event_id=event_id, event_type=event_type,
                              amount_paise=payload.get("amount_paise", order.total_paise),
                              status=new_status, raw_payload=raw.decode()))
    if new_status == "PAID":
        # Phase 2: a paid order gets its GST invoice (idempotent).
        generate_order_invoice(db, order, payment_reference=payment.provider_payment_id)
        # Phase 4 (Scale): loyalty earn + redeemed-points deduction, and
        # the payment.verified outbound webhook event.
        from app.services import loyalty as loyalty_service
        from app.services import webhooks as webhook_service
        loyalty_service.mark_paid(db, order)
        webhook_service.enqueue_order_event(db, order, "payment.verified")
    db.commit()
    return {"received": True, "duplicate": False, "payment_status": new_status}


@router.post("/payments/{order_id}/simulate-paid")
def simulate_paid(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """DEV ONLY — marks an order PAID without a real gateway."""
    if settings.ENVIRONMENT != "development":
        raise HTTPException(status_code=403, detail="simulate-paid is dev-only")
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != user.id and user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Not your order")
    payment = db.query(Payment).filter_by(order_id=order.id).first()
    if not payment:
        payment = Payment(order_id=order.id, provider="simulated", amount_paise=order.total_paise,
                          status="PAID", method=order.payment_method)
        db.add(payment)
    else:
        payment.status = "PAID"
    _set_payment_status(db, order, "PAID")
    # Phase 2: simulated-paid also generates the GST invoice, so the flow
    # is testable end-to-end before a live gateway exists.
    generate_order_invoice(db, order, payment_reference=payment.provider_payment_id)
    # Phase 4 (Scale): loyalty earn + redeemed-points deduction, and the
    # payment.verified outbound webhook event.
    from app.services import loyalty as loyalty_service
    from app.services import webhooks as webhook_service
    loyalty_service.mark_paid(db, order)
    webhook_service.enqueue_order_event(db, order, "payment.verified")
    db.commit()
    return {"order_id": order.id, "payment_status": "PAID", "provider": "simulated"}


@router.post("/refunds", status_code=201)
def create_refund(data: RefundCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    order = db.get(Order, data.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    # Phase 4 — limited restaurant staff (cashier/kds/pickup-verifier) may
    # never touch payouts: refunds are owner / platform-staff only.
    forbid_limited_restaurant_staff(db, user, order.restaurant_id, "issuing refunds")
    if user.role != "super_admin":
        # Refunds need scope: Super Admin anywhere, otherwise the City Manager
        # of the city / mapped KAM / owning shop owner of that restaurant.
        require_restaurant_access(order.restaurant_id, user, db)
    if order.payment_status not in ("PAID", "AUTHORIZED", "PARTIALLY_REFUNDED"):
        raise HTTPException(status_code=400, detail=f"Cannot refund an order with payment_status {order.payment_status}")
    amount = data.amount_paise or order.total_paise
    if amount > order.total_paise:
        raise HTTPException(status_code=400, detail="Refund exceeds order total")
    payment = db.query(Payment).filter_by(order_id=order.id).first()
    refund = Refund(order_id=order.id, payment_id=payment.id if payment else None,
                    amount_paise=amount, reason=data.reason, status="COMPLETED",
                    initiated_by=user.id)
    # Phase 5 — live gateway refunds: issue the refund with the provider
    # and record its id. Simulated payments complete locally; if a live
    # provider is not configured the refund stays PENDING (money is NOT
    # moved) and the response says so.
    if payment and payment.provider not in (None, "simulated"):
        try:
            refund.provider_refund_id = refund_via_provider(payment, amount)
        except ProviderNotConfigured as exc:
            refund.status = "PENDING"
            db.add(refund)
            db.commit()
            db.refresh(refund)
            return {"id": refund.id, "order_id": refund.order_id,
                    "amount_paise": refund.amount_paise, "status": "PENDING",
                    "detail": f"Refund recorded but not issued: {exc}"}
    db.add(refund)
    # REFUND_PENDING -> REFUNDED, recorded in order_status_history.
    order_service.transition_status(db, order, "REFUND_PENDING", user, data.reason)
    order.status = "REFUNDED"
    order_service._record_history(db, order, "REFUND_PENDING", "REFUNDED", user.id, data.reason)
    order.payment_status = "REFUNDED" if amount >= order.total_paise else "PARTIALLY_REFUNDED"
    # Phase 4 (Scale): loyalty — redeemed points come back, earned points
    # are reversed (idempotent per order).
    from app.services import loyalty as loyalty_service
    loyalty_service.refund_for_cancelled_order(db, order)
    if payment:
        payment.status = order.payment_status
    log_audit(db, user.id, "order.refund", "order", order.id,
              {"amount_paise": amount, "reason": data.reason})
    db.commit()
    db.refresh(refund)
    return {"id": refund.id, "order_id": refund.order_id, "amount_paise": refund.amount_paise,
            "status": refund.status, "order_status": order.status,
            "payment_status": order.payment_status}
