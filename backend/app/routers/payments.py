"""Payments + refunds — Razorpay (owner's account) + settlement ledger.

Money flow: the customer pays by UPI/online into the PLATFORM OWNER's
Razorpay account. On capture the order becomes PAID and one settlement
ledger row records what the restaurant is owed (gross - fee - GST on
fee); the owner settles manually from the admin app until Razorpay
Route is adopted. See docs/razorpay-setup.md + services/settlements.py.

An order becomes PAID only on a verified signature — either the
checkout signature (POST /payments/verify) or a signed webhook
(POST /payments/webhook) — never on the client's say-so. Both paths are
idempotent and converge on _mark_paid(), so verify + webhook for the
same capture produce one PAID transition and one settlement row.

Signatures (services/razorpay_gateway.py):
- Checkout: HMAC_SHA256("razorpay_order_id|razorpay_payment_id", KEY_SECRET)
- Webhook:  HMAC_SHA256(raw_body, WEBHOOK_SECRET) == X-Razorpay-Signature
Cashfree + the generic simulated webhook keep their Phase 5 behaviour.
Local dev without keys: provider="simulated" (dev only, labelled demo)
+ POST /payments/{order_id}/simulate-paid.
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
from app.services import razorpay_gateway
from app.services import settlements as settlement_service
from app.services.coupons import release_redemption
from app.services.invoices import generate_order_invoice

router = APIRouter(tags=["payments"])


class ProviderNotConfigured(Exception):
    """Raised when a live payment provider has no credentials."""


def active_provider() -> str:
    """Which online-payment path checkout uses right now.

    Razorpay keys present => Razorpay (the owner only has to paste keys
    into backend/.env). PAYMENT_PROVIDER=cashfree opts into Cashfree;
    PAYMENT_PROVIDER=razorpay without keys is a loud 503, not a silent
    demo. Otherwise the dev-only simulated provider."""
    if settings.PAYMENT_PROVIDER == "cashfree":
        return "cashfree"
    if settings.PAYMENT_PROVIDER == "razorpay" or razorpay_gateway.razorpay_configured():
        return "razorpay"
    return "simulated"


def _cashfree_base() -> str:
    return ("https://api.cashfree.com/pg" if settings.CASHFREE_ENVIRONMENT == "PRODUCTION"
            else "https://sandbox.cashfree.com/pg")


def _get_or_create_payment(db: Session, order: Order, provider: str) -> Payment:
    payment = (db.query(Payment).filter_by(order_id=order.id)
               .order_by(Payment.id.desc()).first())
    if payment is None:
        payment = Payment(order_id=order.id, provider=provider,
                          amount_paise=order.total_paise, status="PENDING",
                          method=order.payment_method)
        db.add(payment)
        db.flush()
    return payment


def _mark_paid(db: Session, order: Order, payment: Payment) -> bool:
    """The single PAID transition for every capture path. Returns True
    when this call performed the transition; repeat calls (verify then
    webhook, duplicate webhook) are no-ops beyond the idempotent
    settlement row. Caller commits."""
    already_paid = order.payment_status == "PAID"
    payment.status = "PAID"
    payment.amount_paise = order.total_paise
    order.payment_status = "PAID"
    db.flush()
    # Settlement ledger: what the restaurant is owed for this capture.
    settlement_service.create_settlement_for_payment(db, order, payment)
    if already_paid:
        return False
    # GST invoice (idempotent), loyalty earn/redeem, outbound webhook.
    generate_order_invoice(db, order, payment_reference=payment.provider_payment_id)
    from app.services import loyalty as loyalty_service
    from app.services import webhooks as webhook_service
    loyalty_service.mark_paid(db, order)
    webhook_service.enqueue_order_event(db, order, "payment.verified")
    return True


def _mark_failed(db: Session, order: Order, payment: Payment) -> None:
    """A failed attempt never downgrades a captured payment."""
    if order.payment_status == "PAID":
        return
    payment.status = "FAILED"
    order.payment_status = "FAILED"
    db.flush()
    # The coupon/offer redemption is released so the customer can retry.
    release_redemption(db, order.id)


def refund_via_provider(payment: Payment, amount_paise: int) -> str | None:
    """Issue a real gateway refund. Returns the provider refund id.
    Simulated payments are completed locally (no gateway call).
    Raises ProviderNotConfigured when the provider has no credentials."""
    provider = payment.provider or "simulated"
    if provider == "simulated":
        return None
    if provider == "razorpay":
        if not razorpay_gateway.razorpay_configured():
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


@router.get("/payments/methods")
def payment_methods():
    """What online checkout will do right now — the mobile app labels the
    demo path honestly and shows 'payments not configured' instead of a
    dead Pay button. No secrets: key_id is only returned per-checkout."""
    provider = active_provider()
    if provider == "razorpay":
        configured = razorpay_gateway.razorpay_configured()
        return {"provider": "razorpay", "online_enabled": configured,
                "demo": False, "currency": "INR",
                "detail": None if configured else
                "Payments not configured — Razorpay keys are missing on the server."}
    if provider == "cashfree":
        configured = bool(settings.CASHFREE_APP_ID and settings.CASHFREE_SECRET_KEY)
        return {"provider": "cashfree", "online_enabled": configured,
                "demo": False, "currency": "INR",
                "detail": None if configured else "Payments not configured."}
    demo = settings.ENVIRONMENT == "development"
    return {"provider": "simulated", "online_enabled": demo, "demo": demo,
            "currency": "INR",
            "detail": ("Demo payments — no real money moves." if demo else
                       "Payments not configured — online payment is unavailable.")}


@router.post("/payments/create-checkout")
def create_checkout(data: dict, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    """Create the gateway checkout for an order. The amount is ALWAYS the
    server-computed order total (paise) — any client-sent amount is
    ignored. Without Razorpay keys: 503 'payments not configured' (or the
    clearly-labelled simulated path in local dev)."""
    order = db.get(Order, data.get("order_id"))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != user.id and user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Not your order")
    if order.payment_status == "PAID":
        raise HTTPException(status_code=400, detail="Order is already paid")
    provider = active_provider()
    if provider == "simulated":
        if settings.ENVIRONMENT != "development":
            raise HTTPException(
                status_code=503,
                detail="Payments not configured — online payment is unavailable. "
                       "Set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET (docs/razorpay-setup.md).")
        return {"provider": "simulated", "demo": True, "order_id": order.id,
                "amount_paise": order.total_paise, "currency": "INR",
                "checkout": "DEMO — no real money moves; use POST /payments/{id}/simulate-paid"}
    if provider == "razorpay":
        try:
            body = razorpay_gateway.create_razorpay_order(
                amount_paise=order.total_paise,
                receipt=str(order.id),
                notes={"nahiq_order_id": str(order.id),
                       "restaurant_id": str(order.restaurant_id)})
        except razorpay_gateway.RazorpayNotConfigured as exc:
            raise HTTPException(status_code=503,
                                detail=f"Payments not configured — {exc}")
        except Exception as exc:  # SDK/network error: never leak keys
            raise HTTPException(status_code=502,
                                detail=f"Razorpay order creation failed: {exc}")
        payment = _get_or_create_payment(db, order, "razorpay")
        payment.provider = "razorpay"
        payment.provider_order_id = body["id"]
        payment.amount_paise = order.total_paise
        payment.status = "PENDING"
        db.commit()
        return {"provider": "razorpay", "demo": False, "order_id": order.id,
                "razorpay_order_id": body["id"], "key_id": settings.RAZORPAY_KEY_ID,
                "amount_paise": order.total_paise, "currency": "INR",
                "name": "NahiQ",
                "description": f"NahiQ pickup order #{order.id}",
                "prefill": {"name": user.full_name or "",
                            "email": user.email or "",
                            "contact": user.phone or ""}}
    if provider == "cashfree":
        if not (settings.CASHFREE_APP_ID and settings.CASHFREE_SECRET_KEY):
            raise HTTPException(status_code=503, detail="Payments not configured — Cashfree keys are missing.")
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
        return {"provider": "cashfree", "demo": False, "order_id": order.id,
                "payment_session_id": body.get("payment_session_id"),
                "amount_paise": order.total_paise, "currency": "INR"}
    raise HTTPException(status_code=503, detail=f"Unknown PAYMENT_PROVIDER '{provider}'")


@router.post("/payments/verify")
def verify_payment(data: dict, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    """Verify a Razorpay Checkout result server-side. The order becomes
    PAID only when HMAC_SHA256("order_id|payment_id", KEY_SECRET) matches
    the signature Checkout returned — a tampered/forged result is 401
    and changes nothing."""
    order = db.get(Order, data.get("order_id"))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != user.id and user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Not your order")
    if not razorpay_gateway.razorpay_configured():
        raise HTTPException(status_code=503,
                            detail="Payments not configured — Razorpay keys are missing on the server.")
    razorpay_order_id = str(data.get("razorpay_order_id") or "")
    razorpay_payment_id = str(data.get("razorpay_payment_id") or "")
    signature = data.get("razorpay_signature")
    if not razorpay_order_id or not razorpay_payment_id or not signature:
        raise HTTPException(status_code=400,
                            detail="razorpay_order_id, razorpay_payment_id and razorpay_signature are required")
    if not razorpay_gateway.verify_checkout_signature(
            razorpay_order_id, razorpay_payment_id, signature):
        raise HTTPException(status_code=401, detail="Invalid payment signature")
    payment = _get_or_create_payment(db, order, "razorpay")
    # The signed Razorpay order must be the one we created for THIS order —
    # a valid signature for some other checkout must not pay this order.
    if payment.provider_order_id and payment.provider_order_id != razorpay_order_id:
        raise HTTPException(status_code=400,
                            detail="Razorpay order does not belong to this order")
    payment.provider = "razorpay"
    payment.provider_order_id = razorpay_order_id
    payment.provider_payment_id = razorpay_payment_id
    transitioned = _mark_paid(db, order, payment)
    db.commit()
    return {"order_id": order.id, "payment_status": "PAID",
            "provider": "razorpay", "already_paid": not transitioned}


def _resolve_razorpay_order(db: Session, payment_entity: dict,
                            order_entity: dict) -> Order | None:
    notes = (order_entity.get("notes") or payment_entity.get("notes") or {})
    nahiq_id = notes.get("nahiq_order_id")
    if nahiq_id and str(nahiq_id).isdigit():
        order = db.get(Order, int(nahiq_id))
        if order:
            return order
    receipt = str(order_entity.get("receipt") or "")
    if receipt.isdigit():
        order = db.get(Order, int(receipt))
        if order:
            return order
    rzp_order_id = payment_entity.get("order_id") or order_entity.get("id")
    if rzp_order_id:
        payment = (db.query(Payment)
                   .filter_by(provider_order_id=rzp_order_id).first())
        if payment:
            return db.get(Order, payment.order_id)
    return None


def _razorpay_webhook(db: Session, raw: bytes, payload: dict,
                      signature: str | None, event_id_header: str | None):
    """Real Razorpay webhook: X-Razorpay-Signature signs the RAW BODY with
    the webhook secret. Handles payment.captured / order.paid /
    payment.authorized / payment.failed; anything else is acknowledged
    and ignored so Razorpay stops retrying."""
    if not settings.RAZORPAY_WEBHOOK_SECRET:
        raise HTTPException(status_code=503,
                            detail="Payments not configured — RAZORPAY_WEBHOOK_SECRET is not set.")
    if not razorpay_gateway.verify_webhook_signature(raw, signature):
        raise HTTPException(status_code=401, detail="Invalid Razorpay webhook signature")
    event_type = payload.get("event", "")
    entities = payload.get("payload") or {}
    payment_entity = (entities.get("payment") or {}).get("entity") or {}
    order_entity = (entities.get("order") or {}).get("entity") or {}
    status_map = {"payment.captured": "PAID", "order.paid": "PAID",
                  "payment.authorized": "AUTHORIZED",
                  "payment.failed": "FAILED"}
    if event_type not in status_map:
        return {"received": True, "ignored": True, "event": event_type}
    order = _resolve_razorpay_order(db, payment_entity, order_entity)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found for webhook")
    provider_payment_id = payment_entity.get("id")
    # Idempotent: Razorpay's event id when present, else a deterministic
    # key so a redelivery of the same capture is still one state change.
    event_id = event_id_header or f"razorpay:{event_type}:{provider_payment_id or order.id}"
    if db.query(PaymentTransaction).filter_by(provider_event_id=event_id).first():
        return {"received": True, "duplicate": True,
                "payment_status": order.payment_status}
    new_status = status_map[event_type]
    if new_status == "PAID":
        amount = payment_entity.get("amount", order_entity.get("amount"))
        currency = payment_entity.get("currency", order_entity.get("currency", "INR"))
        if amount is not None and int(amount) != order.total_paise:
            raise HTTPException(status_code=400,
                                detail="Webhook amount does not match order total")
        if currency != "INR":
            raise HTTPException(status_code=400, detail="Webhook currency is not INR")
    payment = _get_or_create_payment(db, order, "razorpay")
    payment.provider = "razorpay"
    if payment_entity.get("order_id") or order_entity.get("id"):
        payment.provider_order_id = payment_entity.get("order_id") or order_entity.get("id")
    if provider_payment_id:
        payment.provider_payment_id = provider_payment_id
    if payment_entity.get("method"):
        payment.method = str(payment_entity["method"]).upper()
        order.payment_method = payment.method
    db.add(PaymentTransaction(
        payment_id=payment.id, order_id=order.id, provider="razorpay",
        provider_event_id=event_id, event_type=event_type,
        amount_paise=payment_entity.get("amount", order.total_paise),
        status=new_status, raw_payload=raw.decode()))
    if new_status == "PAID":
        _mark_paid(db, order, payment)
    elif new_status == "FAILED":
        _mark_failed(db, order, payment)
    elif order.payment_status != "PAID":
        payment.status = "AUTHORIZED"
        order.payment_status = "AUTHORIZED"
    db.commit()
    return {"received": True, "duplicate": False,
            "payment_status": order.payment_status}


@router.post("/payments/webhook")
async def webhook(request: Request, db: Session = Depends(get_db),
                  signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
                  razorpay_sig: str | None = Header(default=None, alias="X-Razorpay-Signature"),
                  razorpay_event_id: str | None = Header(default=None, alias="x-razorpay-event-id"),
                  cashfree_sig: str | None = Header(default=None, alias="x-webhook-signature"),
                  cashfree_ts: str | None = Header(default=None, alias="x-webhook-timestamp")):
    raw = await request.body()
    try:
        payload = json.loads(raw.decode() or "{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON body")
    # Real Razorpay deliveries carry X-Razorpay-Signature + the nested
    # {event, payload:{payment:{entity}}} shape.
    if razorpay_sig or ("event" in payload and "payload" in payload):
        return _razorpay_webhook(db, raw, payload, razorpay_sig, razorpay_event_id)
    # Legacy generic / Cashfree path (simulated provider + existing tests).
    if cashfree_sig and settings.CASHFREE_WEBHOOK_SECRET:
        msg = f"{cashfree_ts or ''}".encode() + raw
        expected = hmac.new(settings.CASHFREE_WEBHOOK_SECRET.encode(), msg,
                            hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, cashfree_sig):
            raise HTTPException(status_code=401, detail="Invalid Cashfree webhook signature")
    else:
        if settings.PAYMENT_WEBHOOK_SECRET and not signature:
            raise HTTPException(status_code=401, detail="Missing webhook signature")
        if signature:
            expected = hmac.new(settings.PAYMENT_WEBHOOK_SECRET.encode(), raw,
                                hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected, signature):
                raise HTTPException(status_code=401, detail="Invalid webhook signature")
    provider = payload.get("provider", "simulated")
    event_id = payload.get("event_id")
    event_type = payload.get("event_type", "")
    order_id = payload.get("order_id")
    if not event_id or not order_id:
        raise HTTPException(status_code=400, detail="event_id and order_id are required")
    if db.query(PaymentTransaction).filter_by(provider_event_id=event_id).first():
        return {"received": True, "duplicate": True}
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    payment = _get_or_create_payment(db, order, provider)
    status_map = {"payment.captured": "PAID", "payment.paid": "PAID",
                  "payment.authorized": "AUTHORIZED",
                  "payment.failed": "FAILED", "payment.refunded": "REFUNDED"}
    new_status = status_map.get(event_type, payload.get("status", "PAID"))
    if payload.get("provider_payment_id"):
        payment.provider_payment_id = payload["provider_payment_id"]
    db.add(PaymentTransaction(payment_id=payment.id, order_id=order.id, provider=provider,
                              provider_event_id=event_id, event_type=event_type,
                              amount_paise=payload.get("amount_paise", order.total_paise),
                              status=new_status, raw_payload=raw.decode()))
    if new_status == "PAID":
        _mark_paid(db, order, payment)
    elif new_status == "FAILED":
        _mark_failed(db, order, payment)
    elif order.payment_status != "PAID":
        payment.status = new_status
        order.payment_status = new_status
    db.commit()
    return {"received": True, "duplicate": False,
            "payment_status": order.payment_status}


@router.post("/payments/{order_id}/simulate-paid")
def simulate_paid(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """DEV ONLY — demo payment, no real gateway, no real money. Creates a
    clearly-labelled demo settlement row so earnings/settlements can be
    exercised locally. Refused outside development."""
    if settings.ENVIRONMENT != "development":
        raise HTTPException(status_code=403, detail="simulate-paid is dev-only")
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != user.id and user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Not your order")
    payment = _get_or_create_payment(db, order, "simulated")
    if payment.provider != "razorpay":
        payment.provider = "simulated"
    _mark_paid(db, order, payment)
    db.commit()
    return {"order_id": order.id, "payment_status": "PAID",
            "provider": "simulated", "demo": True}


@router.post("/refunds", status_code=201)
def create_refund(data: RefundCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    order = db.get(Order, data.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    # Limited restaurant staff (cashier/kds/pickup-verifier) may never
    # touch payouts: refunds are owner / platform-staff only.
    forbid_limited_restaurant_staff(db, user, order.restaurant_id, "issuing refunds")
    if user.role != "super_admin":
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
    # Live gateway refunds: issue with the provider and record its id.
    # Simulated payments complete locally; if a live provider is not
    # configured the refund stays PENDING (money is NOT moved).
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
    order_service.transition_status(db, order, "REFUND_PENDING", user, data.reason)
    order.status = "REFUNDED"
    order_service._record_history(db, order, "REFUND_PENDING", "REFUNDED", user.id, data.reason)
    order.payment_status = "REFUNDED" if amount >= order.total_paise else "PARTIALLY_REFUNDED"
    if amount >= order.total_paise:
        # Fully refunded before payout: the settlement is no longer owed.
        settlement_service.reverse_pending_settlement(db, order)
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
