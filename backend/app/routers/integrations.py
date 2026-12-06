"""Phase 4 (Scale) — restaurant integrations.

- Webhook endpoints (outbound events): register / list / deactivate,
  per-restaurant signing secret, delivery outbox inspection.
- Aggregator intake (inbound): credentials + signed order.created.
- Jobs: run the webhook delivery outbox and the marketing campaigns
  (Super Admin; also runnable as ``python -m app.jobs.*`` modules).
"""
import json

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (get_current_user, require_restaurant_access,
                           require_super_admin)
from app.models import (AggregatorCredential, Restaurant, User,
                        WebhookDelivery, WebhookEndpoint)
from app.services import aggregator as aggregator_service
from app.services import marketing as marketing_service
from app.services import webhooks as webhook_service

router = APIRouter(prefix="/integrations", tags=["integrations"])


def _endpoint_out(ep: WebhookEndpoint, include_secret: bool = False) -> dict:
    d = {"id": ep.id, "restaurant_id": ep.restaurant_id, "url": ep.url,
         "events": [e.strip() for e in (ep.events or "").split(",") if e.strip()],
         "is_active": ep.is_active,
         "created_at": ep.created_at.isoformat() if ep.created_at else None}
    if include_secret:
        d["secret"] = ep.secret
    return d


# ---------- Outbound webhooks ----------

@router.get("/restaurants/{rid}/webhooks")
def list_webhooks(rid: int, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    rows = (db.query(WebhookEndpoint).filter_by(restaurant_id=rid)
            .order_by(WebhookEndpoint.id.desc()).all())
    return [_endpoint_out(e) for e in rows]


@router.post("/restaurants/{rid}/webhooks", status_code=201)
def register_webhook(rid: int, data: dict, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    """Register a webhook URL. The signing secret is returned ONLY here —
    store it; it is never returned again."""
    require_restaurant_access(rid, user, db)
    url = (data.get("url") or "").strip()
    if not (url.startswith("https://") or url.startswith("http://localhost") or url.startswith("http://127.0.0.1")):
        raise HTTPException(status_code=400, detail="url must be https:// (http:// allowed only for localhost testing)")
    events = data.get("events") or list(webhook_service.EVENT_TYPES)
    unknown = [e for e in events if e not in webhook_service.EVENT_TYPES]
    if unknown:
        raise HTTPException(status_code=400, detail=f"Unknown event types: {unknown}")
    ep = WebhookEndpoint(restaurant_id=rid, url=url,
                         secret=webhook_service.new_secret(),
                         events=",".join(events))
    db.add(ep)
    db.commit()
    db.refresh(ep)
    return _endpoint_out(ep, include_secret=True)


@router.delete("/restaurants/{rid}/webhooks/{eid}")
def deactivate_webhook(rid: int, eid: int, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    ep = db.get(WebhookEndpoint, eid)
    if not ep or ep.restaurant_id != rid:
        raise HTTPException(status_code=404, detail="Webhook endpoint not found")
    ep.is_active = False
    db.commit()
    return {"id": ep.id, "is_active": False}


@router.get("/restaurants/{rid}/webhooks/{eid}/deliveries")
def list_deliveries(rid: int, eid: int, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    ep = db.get(WebhookEndpoint, eid)
    if not ep or ep.restaurant_id != rid:
        raise HTTPException(status_code=404, detail="Webhook endpoint not found")
    rows = (db.query(WebhookDelivery).filter_by(endpoint_id=eid)
            .order_by(WebhookDelivery.id.desc()).limit(50).all())
    return [{"id": d.id, "event_type": d.event_type, "event_id": d.event_id,
             "status": d.status, "attempts": d.attempts,
             "last_status_code": d.last_status_code, "last_error": d.last_error,
             "next_retry_at": d.next_retry_at.isoformat() if d.next_retry_at else None,
             "created_at": d.created_at.isoformat() if d.created_at else None}
            for d in rows]


@router.post("/jobs/run-webhooks")
def run_webhook_job(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    """Run the webhook delivery outbox (retry due deliveries)."""
    return webhook_service.run_webhook_delivery_job(db)


# ---------- Aggregator intake ----------

@router.post("/restaurants/{rid}/aggregator-credentials", status_code=201)
def create_aggregator_credential(rid: int, data: dict,
                                 user: User = Depends(get_current_user),
                                 db: Session = Depends(get_db)):
    """Create (or rotate) the HMAC secret for one aggregator. The secret
    is returned ONLY here — store it in the aggregator's settings."""
    require_restaurant_access(rid, user, db)
    aggregator = (data.get("aggregator") or "").strip().lower()
    if not aggregator:
        raise HTTPException(status_code=400, detail="aggregator is required")
    cred = (db.query(AggregatorCredential)
            .filter_by(restaurant_id=rid, aggregator=aggregator).first())
    secret = webhook_service.new_secret()
    if not cred:
        cred = AggregatorCredential(restaurant_id=rid, aggregator=aggregator, secret=secret)
        db.add(cred)
    else:
        cred.secret = secret
        cred.is_active = True
    db.commit()
    db.refresh(cred)
    return {"id": cred.id, "restaurant_id": rid, "aggregator": aggregator,
            "secret": secret, "is_active": cred.is_active}


@router.get("/restaurants/{rid}/aggregator-credentials")
def list_aggregator_credentials(rid: int, user: User = Depends(get_current_user),
                                db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    rows = (db.query(AggregatorCredential).filter_by(restaurant_id=rid).all())
    return [{"id": c.id, "aggregator": c.aggregator, "is_active": c.is_active,
             "created_at": c.created_at.isoformat() if c.created_at else None} for c in rows]


@router.post("/aggregator/orders", status_code=201)
async def aggregator_order_intake(request: Request,
                                  aggregator: str = Header(default="", alias="X-Aggregator"),
                                  signature: str | None = Header(default=None, alias="X-Aggregator-Signature"),
                                  db: Session = Depends(get_db)):
    """Signed inbound order.created from an aggregator. See
    docs/integrations.md for the payload contract. NOT a live
    Zomato/Swiggy integration — a generic, signed webhook route."""
    raw = await request.body()
    try:
        payload = json.loads(raw.decode() or "{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON body")
    aggregator = (aggregator or "").strip().lower()
    restaurant_id = payload.get("restaurant_id")
    external_order_id = payload.get("external_order_id")
    if not aggregator or not restaurant_id or not external_order_id:
        raise HTTPException(status_code=400,
                            detail="X-Aggregator header, restaurant_id and external_order_id are required")
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    cred = (db.query(AggregatorCredential)
            .filter_by(restaurant_id=restaurant_id, aggregator=aggregator, is_active=True).first())
    if not cred or not webhook_service.verify_signature(cred.secret, raw, signature):
        raise HTTPException(status_code=401, detail="Invalid aggregator signature")
    from app.models import User as _User
    customer = db.get(_User, payload.get("customer_user_id"))
    if not customer:
        raise HTTPException(status_code=400, detail="customer_user_id is not a NahiQ user")
    try:
        order, duplicate = aggregator_service.create_aggregator_order(
            db, restaurant, aggregator, external_order_id, payload)
    except HTTPException:
        db.rollback()
        raise
    db.commit()
    db.refresh(order)
    return {"order_id": order.id, "status": order.status,
            "total_paise": order.total_paise, "duplicate": duplicate,
            "source": "aggregator"}


# ---------- Marketing job ----------

@router.post("/jobs/run-marketing")
def run_marketing_job(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    """Evaluate every active automated campaign and queue its sends."""
    return {"campaigns": marketing_service.run_all_active_campaigns(db)}
