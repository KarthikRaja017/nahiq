"""Coupons (Phase 4 + Phase 2) — validation + discount math + the
redemption ledger, shared by the coupon router and order creation so
both apply exactly the same rules.

Phase 2 rules (all server-side, all enforced here):
- validity window, active flag, min order, max discount cap
- total usage limit (max_uses / used_count) and per-customer limit
- first-order-only (customer must have no prior non-cancelled order)
- product / category / outlet / zone restrictions (the discount applies
  only to the eligible subtotal; a coupon with restrictions and no
  eligible items in the order is rejected)
- funding separation: discount_funding_source travels with the order
  and with every CouponRedemption row; reports sum the two sources
  separately and never mix them
- incompatible coupons cannot combine: an order takes at most ONE
  discount (one coupon OR one offer) — enforced in order creation
- redemption release: when an order is cancelled / rejected or its
  payment fails, release_redemption() marks the ledger row released
  and decrements used_count, so the redemption is genuinely freed.
"""
import json
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Coupon, CouponRedemption, MenuItem, Order


def _json_ids(raw) -> list:
    if not raw:
        return []
    try:
        vals = json.loads(raw)
    except (ValueError, TypeError):
        return []
    return [str(v) for v in vals] if isinstance(vals, list) else []


def _eligible_subtotal(coupon: Coupon, items: list[dict] | None,
                       subtotal_paise: int) -> int:
    """Subtotal of the order lines the coupon applies to. items are
    dicts with menu_item_id / category_id / unit_price_paise / quantity.
    No restrictions (and no item detail) -> the whole subtotal."""
    product_ids = _json_ids(coupon.product_ids)
    category_ids = _json_ids(coupon.category_ids)
    if not product_ids and not category_ids:
        return subtotal_paise
    if not items:
        return 0
    total = 0
    for it in items:
        mid = str(it.get("menu_item_id") or it.get("id") or "")
        cat = str(it.get("category_id") or "")
        if (product_ids and mid in product_ids) or (category_ids and cat in category_ids):
            total += (it.get("unit_price_paise") or 0) * (it.get("quantity") or 1)
    return total


def compute_discount(coupon: Coupon, subtotal_paise: int,
                     eligible_paise: int | None = None) -> int:
    """Discount in paise for a validated coupon, capped at the eligible
    subtotal and at max_discount_paise when set."""
    base = subtotal_paise if eligible_paise is None else eligible_paise
    if coupon.discount_type == "percent":
        discount = round(base * coupon.discount_value / 100)
    else:  # flat
        discount = int(coupon.discount_value)
    if getattr(coupon, "max_discount_paise", None):
        discount = min(discount, int(coupon.max_discount_paise))
    return max(0, min(discount, base))


def _is_first_order(db: Session, user_id: int | None) -> bool:
    if user_id is None:
        return False
    prior = (db.query(Order).filter_by(user_id=user_id)
             .filter(Order.status.notin_(["CANCELLED", "REJECTED"])).count())
    return prior == 0


def validate_coupon(db: Session, code: str, restaurant_id: int | None,
                    subtotal_paise: int, user_id: int | None = None,
                    items: list[dict] | None = None,
                    outlet_id: int | None = None,
                    zone_ids: list[str] | None = None) -> tuple[Coupon, int]:
    """Look up a coupon by code and check every rule. Returns
    (coupon, discount_paise). Raises 400/404 with a plain reason otherwise.
    A platform-wide coupon (restaurant_id NULL) is valid anywhere; a
    restaurant coupon is valid only for that restaurant."""
    if not code:
        raise HTTPException(status_code=400, detail="Coupon code is required")
    code = code.strip().upper()
    coupon = (db.query(Coupon).filter_by(code=code, restaurant_id=restaurant_id).first()
              or db.query(Coupon).filter_by(code=code, restaurant_id=None).first())
    if not coupon:
        raise HTTPException(status_code=404, detail=f"Coupon '{code}' not found")
    if not coupon.is_active:
        raise HTTPException(status_code=400, detail="Coupon is no longer active")
    now = datetime.now(timezone.utc)
    if coupon.valid_from and coupon.valid_from.replace(tzinfo=timezone.utc) > now:
        raise HTTPException(status_code=400, detail="Coupon is not valid yet")
    if coupon.valid_until and coupon.valid_until.replace(tzinfo=timezone.utc) < now:
        raise HTTPException(status_code=400, detail="Coupon has expired")
    if coupon.max_uses is not None and coupon.used_count >= coupon.max_uses:
        raise HTTPException(status_code=400, detail="Coupon usage limit reached")
    if subtotal_paise < (coupon.min_order_paise or 0):
        raise HTTPException(
            status_code=400,
            detail=f"Coupon needs a minimum order of ₹{(coupon.min_order_paise or 0) / 100:.0f}")
    # Per-customer limit (applied redemptions only — released ones don't count).
    if user_id is not None and getattr(coupon, "per_customer_limit", None):
        used_by_customer = (db.query(CouponRedemption)
                            .filter_by(coupon_id=coupon.id, user_id=user_id, status="applied")
                            .count())
        if used_by_customer >= int(coupon.per_customer_limit):
            raise HTTPException(status_code=400,
                                detail="You have already used this coupon the maximum number of times")
    # First-order-only.
    if getattr(coupon, "first_order_only", False):
        if not _is_first_order(db, user_id):
            raise HTTPException(status_code=400,
                                detail="This coupon is only for your first order")
    # Outlet restriction.
    outlet_ids = _json_ids(getattr(coupon, "outlet_ids", None))
    if outlet_ids and (outlet_id is None or str(outlet_id) not in outlet_ids):
        raise HTTPException(status_code=400,
                            detail="This coupon is not valid for the selected outlet")
    # Zone restriction (the order's zone must be one of the coupon's zones).
    coupon_zones = _json_ids(getattr(coupon, "zone_ids", None))
    if coupon_zones and not (set(coupon_zones) & {str(z) for z in (zone_ids or [])}):
        raise HTTPException(status_code=400,
                            detail="This coupon is not valid in your zone")
    # Product / category restriction: the discount applies only to the
    # eligible subtotal, and there must be at least one eligible item.
    eligible = _eligible_subtotal(coupon, items, subtotal_paise)
    if (getattr(coupon, "product_ids", None) or getattr(coupon, "category_ids", None)) and eligible <= 0:
        raise HTTPException(status_code=400,
                            detail="This coupon does not apply to any item in your order")
    return coupon, compute_discount(coupon, subtotal_paise, eligible)


def record_redemption(db: Session, *, coupon=None, offer=None, order=None,
                      user_id=None, restaurant_id=None, discount_paise=0) -> CouponRedemption:
    """Write the ledger row and increment used_count (coupons only).
    Called inside the order-creation transaction so a later failure
    rolls the whole order — and this row — back."""
    funding = (getattr(coupon, "funding_source", None)
               or getattr(offer, "funding_source", None)
               or "restaurant_funded")
    row = CouponRedemption(
        coupon_id=coupon.id if coupon else None,
        offer_id=offer.id if offer else None,
        order_id=order.id if order else None,
        user_id=user_id, restaurant_id=restaurant_id,
        discount_paise=discount_paise, funding_source=funding, status="applied")
    db.add(row)
    if coupon is not None:
        coupon.used_count = (coupon.used_count or 0) + 1
    db.flush()
    return row


def release_redemption(db: Session, order_id: int) -> int:
    """Release every applied redemption on an order (cancel / reject /
    payment failure): ledger row -> released, coupon used_count - 1.
    Idempotent — already-released rows are untouched. Returns how many
    rows were released."""
    rows = (db.query(CouponRedemption)
            .filter_by(order_id=order_id, status="applied").all())
    now = datetime.now(timezone.utc)
    for row in rows:
        row.status = "released"
        row.released_at = now
        if row.coupon_id:
            coupon = db.get(Coupon, row.coupon_id)
            if coupon and (coupon.used_count or 0) > 0:
                coupon.used_count -= 1
    db.flush()
    return len(rows)


def funding_split(db: Session, restaurant_id: int | None = None,
                  start=None, end=None) -> dict:
    """Discount totals split by funding source, from APPLIED redemptions
    only (released ones are excluded — they never happened). The two
    sources are summed separately and never mixed."""
    from sqlalchemy import func
    query = db.query(CouponRedemption.funding_source,
                     func.coalesce(func.sum(CouponRedemption.discount_paise), 0),
                     func.count(CouponRedemption.id)).filter(
        CouponRedemption.status == "applied")
    if restaurant_id is not None:
        query = query.filter(CouponRedemption.restaurant_id == restaurant_id)
    if start:
        query = query.filter(func.date(CouponRedemption.created_at) >= start)
    if end:
        query = query.filter(func.date(CouponRedemption.created_at) <= end)
    out = {"restaurant_funded_paise": 0, "nahiq_funded_paise": 0,
           "restaurant_funded_count": 0, "nahiq_funded_count": 0,
           "total_discount_paise": 0, "total_redemptions": 0}
    for source, total, count in query.group_by(CouponRedemption.funding_source).all():
        key = "restaurant_funded" if source == "restaurant_funded" else "nahiq_funded"
        out[f"{key}_paise"] = int(total or 0)
        out[f"{key}_count"] = int(count or 0)
    out["total_discount_paise"] = out["restaurant_funded_paise"] + out["nahiq_funded_paise"]
    out["total_redemptions"] = out["restaurant_funded_count"] + out["nahiq_funded_count"]
    return out
