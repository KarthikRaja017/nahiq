"""Phase 4 (Scale) — restaurant webhooks (outbound) + aggregator intake.

Outbound: a restaurant registers a webhook URL + signing secret. The
backend POSTs signed events (order.created, order.accepted, order.ready,
order.cancelled, payment.verified) with header
``X-NahiQ-Signature: HMAC_SHA256(secret, raw_body)`` and
``X-NahiQ-Event: <event_type>``. Delivery is NOT fire-and-forget: every
event is written to the webhook_deliveries outbox first, then delivered
by ``run_webhook_delivery_job`` (also exposed as a job endpoint).

Retry policy (documented in docs/integrations.md): up to 5 attempts,
backoff 1m, 5m, 15m, 60m, 240m after each failure; a delivery that
exhausts its attempts is marked ``failed`` and kept for inspection.
2xx = delivered. Delivery attempts never block order/payment flows —
enqueueing happens in the same transaction, sending happens after.

Inbound (aggregator): POST /integrations/aggregator/orders with headers
``X-Aggregator`` and ``X-Aggregator-Signature: HMAC_SHA256(secret,
raw_body)``. Validated, deduped by (aggregator, external_order_id),
priced from NahiQ's menu (client prices are ignored), and landed as
PENDING_ACCEPTANCE. This is a generic aggregator route — it is NOT a
live Zomato/Swiggy integration.
"""
import hashlib
import hmac
import json
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from app.models import Order, WebhookDelivery, WebhookEndpoint

logger = logging.getLogger("nahiq.webhooks")

MAX_ATTEMPTS = 5
# Backoff in minutes after attempt N (index = attempts so far).
BACKOFF_MINUTES = [1, 5, 15, 60, 240]

EVENT_TYPES = ("order.created", "order.accepted", "order.ready",
               "order.cancelled", "payment.verified")


def sign_payload(secret: str, raw_body: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def verify_signature(secret: str, raw_body: bytes, signature: str | None) -> bool:
    if not signature:
        return False
    return hmac.compare_digest(sign_payload(secret, raw_body), signature)


def order_event_payload(order: Order, event_type: str) -> dict:
    return {
        "event_type": event_type,
        "event_id": f"{event_type}-{order.id}-{uuid.uuid4().hex[:8]}",
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "outlet_id": order.outlet_id,
        "user_id": order.user_id,
        "status": order.status,
        "payment_status": order.payment_status,
        "total_paise": order.total_paise,
        "pickup_mode": order.pickup_mode,
        "created_at": order.created_at.isoformat() if order.created_at else None,
    }


def enqueue_order_event(db: Session, order: Order, event_type: str) -> list[WebhookDelivery]:
    """Write one outbox row per active endpoint subscribed to this event.
    Idempotent per event: the event_id is unique, so a re-enqueue of the
    same payload is skipped."""
    if event_type not in EVENT_TYPES:
        raise ValueError(f"Unknown event type {event_type}")
    endpoints = (db.query(WebhookEndpoint)
                 .filter_by(restaurant_id=order.restaurant_id, is_active=True).all())
    payload = order_event_payload(order, event_type)
    raw = json.dumps(payload, sort_keys=True)
    created = []
    for ep in endpoints:
        events = [e.strip() for e in (ep.events or "").split(",") if e.strip()]
        if events and event_type not in events:
            continue
        existing = db.query(WebhookDelivery).filter_by(event_id=payload["event_id"]).first()
        if existing:
            continue
        delivery = WebhookDelivery(
            endpoint_id=ep.id, restaurant_id=order.restaurant_id,
            event_type=event_type, event_id=payload["event_id"],
            payload=raw, status="pending", attempts=0,
            next_retry_at=datetime.now(timezone.utc).replace(tzinfo=None))
        db.add(delivery)
        created.append(delivery)
    db.flush()
    return created


def _deliver_once(delivery: WebhookDelivery, endpoint: WebhookEndpoint,
                  transport=None) -> tuple[bool, int | None, str | None]:
    """One HTTP attempt. Returns (ok, status_code, error)."""
    raw = delivery.payload.encode("utf-8")
    signature = sign_payload(endpoint.secret, raw)
    try:
        # trust_env=False: webhook targets are the restaurant's own systems
        # (often localhost in dev) and must never go through an egress proxy.
        with httpx.Client(transport=transport, timeout=10, trust_env=False) as client:
            resp = client.post(
                endpoint.url, content=raw,
                headers={"Content-Type": "application/json",
                         "X-NahiQ-Event": delivery.event_type,
                         "X-NahiQ-Signature": signature,
                         "X-NahiQ-Delivery": str(delivery.id)})
        if 200 <= resp.status_code < 300:
            return True, resp.status_code, None
        return False, resp.status_code, f"HTTP {resp.status_code}"
    except Exception as exc:  # network error, timeout, bad URL — retryable
        return False, None, str(exc)


def deliver_pending(db: Session, delivery: WebhookDelivery, transport=None) -> WebhookDelivery:
    """Attempt one pending delivery, applying the retry policy. Safe to
    call repeatedly — a delivery past MAX_ATTEMPTS is marked failed."""
    endpoint = db.get(WebhookEndpoint, delivery.endpoint_id)
    if not endpoint or not endpoint.is_active:
        delivery.status = "failed"
        delivery.last_error = "Endpoint missing or inactive"
        db.flush()
        return delivery
    ok, status, error = _deliver_once(delivery, endpoint, transport=transport)
    delivery.attempts += 1
    delivery.last_status_code = status
    delivery.last_error = error
    if ok:
        delivery.status = "sent"
        delivery.next_retry_at = None
    elif delivery.attempts >= MAX_ATTEMPTS:
        delivery.status = "failed"
        delivery.next_retry_at = None
    else:
        backoff = BACKOFF_MINUTES[min(delivery.attempts - 1, len(BACKOFF_MINUTES) - 1)]
        delivery.status = "pending"
        delivery.next_retry_at = (datetime.now(timezone.utc).replace(tzinfo=None)
                                  + timedelta(minutes=backoff))
    db.flush()
    return delivery


def run_webhook_delivery_job(db: Session, limit: int = 100, transport=None) -> dict:
    """Deliver every due outbox row (pending + next_retry_at <= now).
    Returns counts. Intended for a scheduler / job endpoint."""
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    due = (db.query(WebhookDelivery)
           .filter(WebhookDelivery.status == "pending",
                   (WebhookDelivery.next_retry_at.is_(None)) | (WebhookDelivery.next_retry_at <= now))
           .order_by(WebhookDelivery.id).limit(limit).all())
    sent = failed = still_pending = 0
    for delivery in due:
        deliver_pending(db, delivery, transport=transport)
        if delivery.status == "sent":
            sent += 1
        elif delivery.status == "failed":
            failed += 1
        else:
            still_pending += 1
    db.commit()
    return {"attempted": len(due), "sent": sent, "failed": failed,
            "still_pending": still_pending}


def new_secret() -> str:
    return "whsec_" + secrets.token_hex(16)
