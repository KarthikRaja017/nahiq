"""Subscriptions — plans are DB-driven (subscription_plans).

Phase 2: launch pricing (Starter ₹299 / Growth ₹599 / Pro ₹999, monthly or
annual), multi-outlet discounts, Founding 50, entitlement checks, GST
invoices. Payment itself is SIMULATED until live Razorpay/Cashfree keys
exist — subscribe/renew create the subscription and its invoice with
``payment_reference="simulated"``; no real money moves. See docs/pricing-billing.md.
"""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (can_access_restaurant, forbid_limited_restaurant_staff,
                           get_current_user, require_restaurant_access,
                           visible_restaurant_ids)
from app.models import Invoice, Restaurant, Subscription, SubscriptionPlan, User
from app.schemas import ChangePlanIn, SubscribeIn, SubscriptionCreate
from app.serializers import plan_out, subscription_out
from app.services import billing
from app.services.billing import (FOUNDING_LIMIT, founding_status,
                                  maybe_assign_founding, now_utc,
                                  price_subscription)
from app.services.invoices import (generate_subscription_invoice, invoice_html,
                                   invoice_out)
from app.services.seed_service import ensure_plans

router = APIRouter(prefix="/subscriptions", tags=["subscriptions"])


def _plan_by_code(db, code: str) -> SubscriptionPlan:
    plan = db.query(SubscriptionPlan).filter_by(code=code.lower(), is_active=True).first()
    if not plan:
        plan = db.query(SubscriptionPlan).filter_by(name=code.title()).first()
    if not plan:
        raise HTTPException(status_code=404, detail=f"Plan not found: {code}")
    return plan


def _set_period(sub: Subscription, cycle: str, start: datetime):
    days = billing.period_days(cycle)
    sub.current_period_start = start
    sub.current_period_end = start + timedelta(days=days)
    sub.ends_at = sub.current_period_end


def _pricing_response(db, sub: Subscription, pricing: dict, invoice: Invoice) -> dict:
    from app.services.invoices import subscription_tax
    tax = subscription_tax(pricing["subtotal_paise"])
    d = subscription_out(sub, db.get(SubscriptionPlan, sub.plan_id))
    d.update({"pricing": {**pricing, "cgst_paise": tax["cgst_paise"],
                          "sgst_paise": tax["sgst_paise"],
                          "igst_paise": tax["igst_paise"],
                          "tax_paise": tax["gst_paise"],
                          "total_paise": pricing["subtotal_paise"] + tax["gst_paise"]},
              "invoice_id": invoice.id if invoice else None,
              "invoice_number": invoice.invoice_number if invoice else None,
              "payment": "simulated — no real payment is taken until live "
                         "Razorpay/Cashfree keys are configured"})
    return d


@router.get("/plans")
def list_plans(db: Session = Depends(get_db)):
    ensure_plans(db)
    db.commit()
    return [plan_out(p) for p in db.query(SubscriptionPlan).filter_by(is_active=True).all()]


@router.get("/founding-status")
def founding_status_endpoint(db: Session = Depends(get_db)):
    return founding_status(db)


@router.get("/entitlements")
def check_entitlement(restaurant_id: int, feature: str,
                      user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(restaurant_id, user, db)
    allowed, reason = billing.has_entitlement(db, restaurant_id, feature)
    return {"restaurant_id": restaurant_id, "feature": feature, "allowed": allowed,
            "reason": reason or None,
            "effective_plan": billing.effective_plan_code(db, restaurant_id),
            "founding_trial_active": billing.founding_trial_active(
                billing.latest_subscription(db, restaurant_id))}


@router.get("/invoices")
def list_invoices(restaurant_id: int | None = None,
                  user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Invoices in the caller's scope. Customers see only their own order
    invoices; shop owners their restaurants'; staff per role scope."""
    query = db.query(Invoice)
    if user.role == "customer":
        from app.models import Order
        query = query.join(Order, Order.id == Invoice.order_id).filter(Order.user_id == user.id)
    else:
        visible = visible_restaurant_ids(db, user)
        if visible is not None:
            if not visible:
                return []
            query = query.filter(Invoice.restaurant_id.in_(visible))
    if restaurant_id:
        if user.role != "customer":
            require_restaurant_access(restaurant_id, user, db)
        query = query.filter_by(restaurant_id=restaurant_id)
    return [invoice_out(db, inv) for inv in query.order_by(Invoice.id.desc()).all()]


@router.get("/invoices/{invoice_id}/html", response_class=HTMLResponse)
def invoice_html_endpoint(invoice_id: int, user: User = Depends(get_current_user),
                          db: Session = Depends(get_db)):
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if user.role == "customer":
        from app.models import Order
        order = db.get(Order, inv.order_id) if inv.order_id else None
        if not order or order.user_id != user.id:
            raise HTTPException(status_code=403, detail="Not allowed to read this invoice")
    elif not can_access_restaurant(db, user, inv.restaurant_id):
        raise HTTPException(status_code=403, detail="Not allowed to read this invoice")
    return invoice_html(db, inv)


@router.get("")
def list_subscriptions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """All subscriptions in the caller's scope (admin subscriptions page)."""
    query = db.query(Subscription)
    visible = visible_restaurant_ids(db, user)
    if visible is not None:
        if not visible:
            return []
        query = query.filter(Subscription.restaurant_id.in_(visible))
    out = []
    for sub in query.order_by(Subscription.id.desc()).all():
        d = subscription_out(sub, db.get(SubscriptionPlan, sub.plan_id))
        rest = db.get(Restaurant, sub.restaurant_id)
        d["restaurant_name"] = rest.name if rest else None
        out.append(d)
    return out


@router.post("/subscribe", status_code=201)
def subscribe(data: SubscribeIn, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)):
    require_restaurant_access(data.restaurant_id, user, db)
    # Phase 4 — limited restaurant staff may not change billing.
    forbid_limited_restaurant_staff(db, user, data.restaurant_id, "changing billing")
    plan = _plan_by_code(db, data.plan_code)
    if billing.latest_subscription(db, data.restaurant_id):
        raise HTTPException(status_code=400,
                            detail="Restaurant already has an active subscription — use change-plan instead")
    count = billing.outlet_count(db, data.restaurant_id)
    pricing = price_subscription(db, plan, data.billing_cycle, count)
    now = now_utc()
    sub = Subscription(restaurant_id=data.restaurant_id, plan_id=plan.id, status="active",
                       started_at=now, billing_cycle=data.billing_cycle,
                       outlet_count_at_billing=count,
                       discount_percent=pricing["discount_percent"])
    _set_period(sub, data.billing_cycle, now)
    db.add(sub)
    db.flush()
    # Founding 50: onboarding complete + approved at subscribe time.
    if maybe_assign_founding(db, sub):
        _set_period(sub, data.billing_cycle, now)
        sub.current_period_end = sub.trial_ends_at
        sub.ends_at = sub.trial_ends_at
    db.flush()
    invoice = generate_subscription_invoice(db, sub, pricing["subtotal_paise"])
    db.commit()
    db.refresh(sub)
    return _pricing_response(db, sub, pricing, invoice)


@router.post("", status_code=201)
def create_subscription(data: SubscriptionCreate, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    """Legacy create (plan_id based) — kept for backwards compatibility."""
    require_restaurant_access(data.restaurant_id, user, db)
    forbid_limited_restaurant_staff(db, user, data.restaurant_id, "changing billing")
    plan = db.get(SubscriptionPlan, data.plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    now = datetime.now(timezone.utc)
    count = billing.outlet_count(db, data.restaurant_id)
    pricing = price_subscription(db, plan, "monthly", count)
    sub = Subscription(restaurant_id=data.restaurant_id, plan_id=plan.id, status="active",
                       started_at=now, billing_cycle="monthly",
                       outlet_count_at_billing=count,
                       discount_percent=pricing["discount_percent"])
    _set_period(sub, "monthly", now)
    db.add(sub)
    db.flush()
    maybe_assign_founding(db, sub)
    invoice = generate_subscription_invoice(db, sub, pricing["subtotal_paise"])
    db.commit()
    db.refresh(sub)
    return _pricing_response(db, sub, pricing, invoice)


@router.get("/restaurant/{rid}")
def restaurant_subscription(rid: int, user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    sub = (db.query(Subscription).filter_by(restaurant_id=rid)
           .order_by(Subscription.id.desc()).first())
    if not sub:
        raise HTTPException(status_code=404, detail="No subscription for this restaurant")
    plan = db.get(SubscriptionPlan, sub.plan_id)
    d = subscription_out(sub, plan)
    d["effective_plan"] = billing.effective_plan_code(db, rid)
    d["founding_trial_active"] = billing.founding_trial_active(sub)
    d["outlet_count"] = billing.outlet_count(db, rid)
    d["founding_status"] = founding_status(db)
    return d


@router.get("/{sid}")
def get_subscription(sid: int, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    sub = db.get(Subscription, sid)
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    require_restaurant_access(sub.restaurant_id, user, db)
    plan = db.get(SubscriptionPlan, sub.plan_id)
    d = subscription_out(sub, plan)
    d["effective_plan"] = billing.effective_plan_code(db, sub.restaurant_id)
    return d


@router.post("/{sid}/renew")
def renew_subscription(sid: int, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    sub = db.get(Subscription, sid)
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    require_restaurant_access(sub.restaurant_id, user, db)
    forbid_limited_restaurant_staff(db, user, sub.restaurant_id, "changing billing")
    if sub.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cancelled subscription cannot be renewed — subscribe again")
    plan = db.get(SubscriptionPlan, sub.plan_id)
    count = billing.outlet_count(db, sub.restaurant_id)
    pricing = price_subscription(db, plan, sub.billing_cycle or "monthly", count)
    now = now_utc()
    start = sub.current_period_end or now
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    if start < now:
        start = now
    # A founding trial ending converts to the paid plan on renewal.
    sub.status = "active"
    sub.outlet_count_at_billing = count
    sub.discount_percent = pricing["discount_percent"]
    sub.cancel_at_period_end = False
    sub.auto_renew = True
    _set_period(sub, sub.billing_cycle or "monthly", start)
    invoice = generate_subscription_invoice(db, sub, pricing["subtotal_paise"])
    db.commit()
    db.refresh(sub)
    return _pricing_response(db, sub, pricing, invoice)


@router.post("/{sid}/cancel")
def cancel_subscription(sid: int, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    sub = db.get(Subscription, sid)
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    require_restaurant_access(sub.restaurant_id, user, db)
    forbid_limited_restaurant_staff(db, user, sub.restaurant_id, "changing billing")
    sub.cancel_at_period_end = True
    sub.auto_renew = False
    db.commit()
    db.refresh(sub)
    plan = db.get(SubscriptionPlan, sub.plan_id)
    d = subscription_out(sub, plan)
    d["message"] = "Access continues until the end of the current period"
    return d


@router.post("/{sid}/change-plan")
def change_plan(sid: int, data: ChangePlanIn, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    sub = db.get(Subscription, sid)
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    require_restaurant_access(sub.restaurant_id, user, db)
    forbid_limited_restaurant_staff(db, user, sub.restaurant_id, "changing billing")
    plan = _plan_by_code(db, data.plan_code)
    count = billing.outlet_count(db, sub.restaurant_id)
    pricing = price_subscription(db, plan, data.billing_cycle, count)
    now = now_utc()
    sub.plan_id = plan.id
    sub.billing_cycle = data.billing_cycle
    sub.outlet_count_at_billing = count
    sub.discount_percent = pricing["discount_percent"]
    if not billing.founding_trial_active(sub):
        sub.status = "active"
    _set_period(sub, data.billing_cycle, now)
    if billing.founding_trial_active(sub):
        sub.current_period_end = sub.trial_ends_at
        sub.ends_at = sub.trial_ends_at
    invoice = generate_subscription_invoice(db, sub, pricing["subtotal_paise"])
    db.commit()
    db.refresh(sub)
    return _pricing_response(db, sub, pricing, invoice)
