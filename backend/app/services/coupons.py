"""Coupons (Phase 4) — validation + discount math, shared by the coupon
router and order creation so both apply exactly the same rules."""
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Coupon


def compute_discount(coupon: Coupon, subtotal_paise: int) -> int:
    """Discount in paise for a validated coupon, capped at the subtotal."""
    if coupon.discount_type == "percent":
        discount = round(subtotal_paise * coupon.discount_value / 100)
    else:  # flat
        discount = int(coupon.discount_value)
    return max(0, min(discount, subtotal_paise))


def validate_coupon(db: Session, code: str, restaurant_id: int | None,
                    subtotal_paise: int) -> tuple[Coupon, int]:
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
    return coupon, compute_discount(coupon, subtotal_paise)
