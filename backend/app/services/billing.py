"""Phase 2 — pricing, billing, Founding 50, entitlements.

Prices live ONLY as data in ``subscription_plans`` — this module reads them
from the DB and never hardcodes a rupee amount. The only numbers here are
*rules* (discount bands, the 50-slot cap, trial length), not prices.

Multi-outlet discount (per-outlet plan price, at billing time):
  1 outlet      -> 0% off
  2-4 outlets   -> 10% off per outlet
  5-9 outlets   -> 15% off per outlet
  10+ outlets   -> custom pricing: no automatic price, flag for manual quote.

Founding 50: the first 50 outlets that complete onboarding AND get approved
get a 60-day Growth trial, then the price is locked for a further 365 days.
Slots are assigned atomically (count + unique constraint on
``founding_slot_number``) so concurrent approvals cannot double-assign.

Entitlements (from the plan's ``entitlements`` JSON; a founding trial
behaves as Growth for the trial's duration):
  staff_accounts  -> Pro only
  coupons, busy_mode -> Growth or Pro
  csv_export      -> Pro only
  max_outlets     -> Starter 1 (creating a 2nd outlet is blocked, 403)
"""
import json
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import (Restaurant, RestaurantOutlet, Subscription,
                        SubscriptionPlan)

FOUNDING_LIMIT = 50
FOUNDING_TRIAL_DAYS = 60
FOUNDING_PRICE_LOCK_DAYS = 365

# Entitlement -> minimum plan code that grants it (founding trial counts as growth).
_ENTITLEMENT_MIN_PLAN = {
    "staff_accounts": "pro",
    "coupons": "growth",
    "busy_mode": "growth",
    "csv_export": "pro",
}
_PLAN_RANK = {"starter": 1, "growth": 2, "pro": 3}
# Entitlements that are boolean flags in the plan JSON.
_FLAG_ENTITLEMENTS = {"staff_accounts", "coupons", "busy_mode", "csv_export",
                      "priority_support", "multi_counter"}


def now_utc():
    return datetime.now(timezone.utc)


def plan_entitlements(plan) -> dict:
    if not plan:
        return {}
    raw = getattr(plan, "entitlements", None)
    if raw:
        try:
            return json.loads(raw)
        except (ValueError, TypeError):
            return {}
    # Legacy rows (pre-006) have no entitlements JSON — derive from max_outlets.
    return {"max_outlets": getattr(plan, "max_outlets", 1) or 1}


def plan_code(plan) -> str:
    if getattr(plan, "code", None):
        return plan.code
    return (plan.name or "").strip().lower()


def plan_unit_price(plan, billing_cycle: str) -> int:
    """Per-outlet price for one billing period, read from the DB row."""
    if billing_cycle == "annual":
        price = getattr(plan, "annual_price_paise", None)
        if price is None:
            price = (getattr(plan, "monthly_price_paise", None) or plan.price_paise) * 12
    else:
        price = getattr(plan, "monthly_price_paise", None)
        if price is None:
            price = plan.price_paise
    return int(price)


def outlet_count(db: Session, restaurant_id: int) -> int:
    """Total outlets for a restaurant: the restaurant itself (1) + its
    active RestaurantOutlet rows."""
    extra = (db.query(RestaurantOutlet).filter_by(restaurant_id=restaurant_id,
                                                  is_active=True)
             .filter(RestaurantOutlet.deleted_at.is_(None)).count())
    return 1 + extra


def discount_percent_for_outlets(count: int) -> int | None:
    """Discount % for an outlet count, or None when custom pricing applies."""
    if count <= 1:
        return 0
    if 2 <= count <= 4:
        return 10
    if 5 <= count <= 9:
        return 15
    return None  # 10+ outlets: custom pricing, no automatic price


def price_subscription(db: Session, plan, billing_cycle: str, outlet_count_: int) -> dict:
    """Price a subscription from DB data. Raises 400 for 10+ outlets
    (custom quote) and for an unknown billing cycle."""
    if billing_cycle not in ("monthly", "annual"):
        raise HTTPException(status_code=400, detail="billing_cycle must be monthly or annual")
    discount = discount_percent_for_outlets(outlet_count_)
    if discount is None:
        raise HTTPException(
            status_code=400,
            detail="10 or more outlets need custom pricing — contact NahiQ for a manual quote")
    unit = plan_unit_price(plan, billing_cycle)
    discounted_unit = round(unit * (100 - discount) / 100)
    subtotal = discounted_unit * outlet_count_
    return {"unit_price_paise": unit, "discounted_unit_price_paise": discounted_unit,
            "outlet_count": outlet_count_, "discount_percent": discount,
            "subtotal_paise": subtotal, "billing_cycle": billing_cycle}


def period_days(billing_cycle: str) -> int:
    return 365 if billing_cycle == "annual" else 30


# ---------- Founding 50 ----------

def founding_claimed(db: Session) -> int:
    return db.query(Subscription).filter_by(is_founding_offer=True).count()


def founding_status(db: Session) -> dict:
    claimed = founding_claimed(db)
    return {"claimed": claimed, "remaining": max(0, FOUNDING_LIMIT - claimed),
            "is_available": claimed < FOUNDING_LIMIT, "limit": FOUNDING_LIMIT}


def maybe_assign_founding(db: Session, subscription: Subscription,
                          approval_at: datetime | None = None) -> bool:
    """Assign a Founding 50 slot to a subscription whose restaurant is
    approved, if slots remain. Idempotent: a subscription that already has
    a slot keeps it. Returns True when a slot was assigned.
    Callers must commit; the unique constraint on founding_slot_number is
    the guard against concurrent double-assignment."""
    if subscription.is_founding_offer:
        return False
    restaurant = db.get(Restaurant, subscription.restaurant_id)
    if not restaurant or restaurant.verification_status != "approved":
        return False
    claimed = founding_claimed(db)
    if claimed >= FOUNDING_LIMIT:
        return False
    slot = claimed + 1
    # Guard: never reuse / duplicate a slot number even if a row was removed.
    existing = {s for (s,) in db.query(Subscription.founding_slot_number)
                .filter(Subscription.founding_slot_number.isnot(None)).all()}
    while slot in existing:
        slot += 1
    if slot > FOUNDING_LIMIT:
        return False
    approved_at = approval_at or restaurant.verified_at or now_utc()
    if approved_at.tzinfo is None:
        approved_at = approved_at.replace(tzinfo=timezone.utc)
    subscription.is_founding_offer = True
    subscription.founding_slot_number = slot
    subscription.trial_ends_at = approved_at + timedelta(days=FOUNDING_TRIAL_DAYS)
    subscription.price_locked_until = (subscription.trial_ends_at
                                       + timedelta(days=FOUNDING_PRICE_LOCK_DAYS))
    subscription.status = "trial"
    db.flush()
    return True


def founding_trial_active(subscription: Subscription | None, at: datetime | None = None) -> bool:
    if not subscription or not subscription.is_founding_offer or not subscription.trial_ends_at:
        return False
    at = at or now_utc()
    ends = subscription.trial_ends_at
    if ends.tzinfo is None:
        ends = ends.replace(tzinfo=timezone.utc)
    return at < ends


def effective_plan_code(db: Session, restaurant_id: int) -> str | None:
    """Plan code that governs entitlements: the latest subscription's plan,
    upgraded to Growth while a Founding trial is active."""
    sub = latest_subscription(db, restaurant_id)
    if not sub:
        return None
    if founding_trial_active(sub):
        return "growth"
    plan = db.get(SubscriptionPlan, sub.plan_id)
    return plan_code(plan) if plan else None


def latest_subscription(db: Session, restaurant_id: int) -> Subscription | None:
    return (db.query(Subscription).filter_by(restaurant_id=restaurant_id)
            .filter(Subscription.status.in_(("active", "trial", "past_due")))
            .order_by(Subscription.id.desc()).first())


# ---------- Entitlements ----------

def has_entitlement(db: Session, restaurant_id: int, feature: str) -> tuple[bool, str]:
    """(allowed, reason). Server-side only — UI checks are never trusted."""
    sub = latest_subscription(db, restaurant_id)
    if not sub:
        return False, "No active subscription for this restaurant — subscribe to a plan first"
    code = effective_plan_code(db, restaurant_id)
    if code is None:
        return False, "No active subscription for this restaurant"
    if feature == "max_outlets":
        plan = db.get(SubscriptionPlan, sub.plan_id)
        limit = int(plan_entitlements(plan).get("max_outlets",
                                                getattr(plan, "max_outlets", 1) or 1))
        if founding_trial_active(sub):
            limit = max(limit, int(plan_entitlements(
                db.query(SubscriptionPlan).filter_by(code="growth").first() or plan
            ).get("max_outlets", limit)))
        count = outlet_count(db, restaurant_id)
        if count >= limit:
            return False, (f"Your plan allows {limit} outlet(s) — creating another "
                           f"outlet needs a higher plan")
        return True, ""
    if feature in _FLAG_ENTITLEMENTS:
        # An active Founding trial grants every gated feature (staff,
        # coupons, busy mode, CSV export) for the trial's duration.
        if founding_trial_active(sub):
            return True, ""
        plan = db.get(SubscriptionPlan, sub.plan_id)
        ent = plan_entitlements(plan)
        if ent.get(feature):
            return True, ""
        minimum = _ENTITLEMENT_MIN_PLAN.get(feature)
        need = {"pro": "Pro", "growth": "Growth or Pro"}.get(minimum, "a higher plan")
        return False, (f"{feature.replace('_', ' ')} requires the {need} plan "
                       f"(your plan: {code.title()})")
    return False, f"Unknown entitlement: {feature}"


def require_entitlement(db: Session, restaurant_id: int, feature: str) -> None:
    allowed, reason = has_entitlement(db, restaurant_id, feature)
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)
