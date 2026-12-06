"""Offers (Phase 2) — applicability + discount math, shared by the
offers router and order creation so both apply exactly the same rules.

An offer is NOT a coupon: no code, it is discovered on Home / the
restaurant page / menu / cart and applied (one per order) when the
customer picks it. A coupon and an offer can never combine on one order.
"""
import json
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import MenuItem, Offer, Order


def _json_ids(raw) -> list:
    if not raw:
        return []
    try:
        vals = json.loads(raw)
    except (ValueError, TypeError):
        return []
    return [str(v) for v in vals] if isinstance(vals, list) else []


def _eligible_lines(offer: Offer, lines: list[dict]) -> list[dict]:
    """Order lines the offer applies to (product/category restriction)."""
    product_ids = _json_ids(offer.product_ids)
    category_ids = _json_ids(offer.category_ids)
    if not product_ids and not category_ids:
        return list(lines)
    out = []
    for ln in lines:
        mid = str(ln.get("menu_item_id") or ln.get("id") or "")
        cat = str(ln.get("category_id") or "")
        if (product_ids and mid in product_ids) or (category_ids and cat in category_ids):
            out.append(ln)
    return out


def _last_order_at(db: Session, user_id: int | None):
    """Most recent non-cancelled order for the customer (or None)."""
    if user_id is None:
        return None
    return (db.query(Order).filter_by(user_id=user_id)
            .filter(Order.status.notin_(["CANCELLED", "REJECTED"]))
            .order_by(Order.created_at.desc()).first())


def days_since_last_order(db: Session, user_id: int | None) -> int | None:
    last = _last_order_at(db, user_id)
    if not last or not last.created_at:
        return None
    created = last.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - created).days


def user_is_target_eligible(db: Session, offer: Offer, user_id: int | None) -> bool:
    """Phase 3 targeted audience (enforced server-side, in validate_offer
    and in recommendations surfacing):
      all      — everyone.
      lapsed   — has ordered before AND last order >= min_inactive_days ago.
      inactive — no (non-cancelled) order in the last min_inactive_days
                 (includes customers who never ordered)."""
    audience = getattr(offer, "target_audience", None) or "all"
    if audience == "all":
        return True
    min_days = getattr(offer, "min_inactive_days", 14) or 14
    days = days_since_last_order(db, user_id)
    if audience == "lapsed":
        return days is not None and days >= min_days
    if audience == "inactive":
        return days is None or days >= min_days
    return True


def _is_first_order(db: Session, user_id: int | None) -> bool:
    if user_id is None:
        return False
    prior = (db.query(Order).filter_by(user_id=user_id)
             .filter(Order.status.notin_(["CANCELLED", "REJECTED"])).count())
    return prior == 0


def offer_is_live(offer: Offer, now: datetime | None = None) -> bool:
    now = now or datetime.now(timezone.utc)
    if not offer.is_active:
        return False
    if offer.valid_from and offer.valid_from.replace(tzinfo=timezone.utc) > now:
        return False
    if offer.valid_until and offer.valid_until.replace(tzinfo=timezone.utc) < now:
        return False
    return True


def offer_status(offer: Offer) -> str:
    """active | scheduled | expired (derived from dates + is_active)."""
    now = datetime.now(timezone.utc)
    if not offer.is_active:
        return "expired"
    if offer.valid_from and offer.valid_from.replace(tzinfo=timezone.utc) > now:
        return "scheduled"
    if offer.valid_until and offer.valid_until.replace(tzinfo=timezone.utc) < now:
        return "expired"
    return "active"


def compute_offer_discount(offer: Offer, lines: list[dict],
                           subtotal_paise: int) -> int:
    """Discount in paise for an offer against priced order lines.
    lines: [{menu_item_id, category_id, unit_price_paise, quantity}]."""
    eligible = _eligible_lines(offer, lines)
    eligible_paise = sum((ln.get("unit_price_paise") or 0) * (ln.get("quantity") or 1)
                         for ln in eligible)
    if offer.discount_type == "percent":
        discount = round(eligible_paise * offer.discount_value / 100)
    elif offer.discount_type == "fixed":
        discount = int(offer.discount_value)
    elif offer.discount_type == "bogo":
        # Buy N, get M free: cheapest eligible units are free.
        buy = offer.buy_quantity or 1
        free = offer.free_quantity or 1
        units: list[int] = []
        for ln in eligible:
            units.extend([(ln.get("unit_price_paise") or 0)] * (ln.get("quantity") or 1))
        units.sort()
        sets = len(units) // (buy + free) if (buy + free) else 0
        free_units = sets * free
        discount = sum(units[:free_units]) if free_units else 0
    elif offer.discount_type == "free_item":
        # The named free item, if it is in the order, is free (one unit).
        discount = 0
        if offer.free_item_id:
            for ln in lines:
                if str(ln.get("menu_item_id")) == str(offer.free_item_id):
                    discount = ln.get("unit_price_paise") or 0
                    break
    else:
        raise HTTPException(status_code=400, detail=f"Unknown discount_type '{offer.discount_type}'")
    if offer.max_discount_paise is not None:
        discount = min(discount, int(offer.max_discount_paise))
    return max(0, min(discount, eligible_paise if offer.discount_type in ("percent", "fixed") else subtotal_paise))


def validate_offer(db: Session, offer_id: int, restaurant_id: int | None,
                   lines: list[dict], subtotal_paise: int,
                   user_id: int | None = None, outlet_id: int | None = None,
                   zone_ids: list[str] | None = None) -> tuple[Offer, int]:
    """Check an offer is live and applies to this order. Returns
    (offer, discount_paise); raises 400/404 otherwise."""
    offer = db.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.restaurant_id is not None and restaurant_id is not None \
            and offer.restaurant_id != restaurant_id:
        raise HTTPException(status_code=400, detail="Offer is not valid for this restaurant")
    if not offer_is_live(offer):
        raise HTTPException(status_code=400, detail="Offer is not active right now")
    if subtotal_paise < (offer.min_order_paise or 0):
        raise HTTPException(
            status_code=400,
            detail=f"Offer needs a minimum order of ₹{(offer.min_order_paise or 0) / 100:.0f}")
    if offer.customer_eligibility == "first_order" and not _is_first_order(db, user_id):
        raise HTTPException(status_code=400, detail="This offer is only for first orders")
    if offer.customer_eligibility == "returning" and _is_first_order(db, user_id):
        raise HTTPException(status_code=400, detail="This offer is only for returning customers")
    if not user_is_target_eligible(db, offer, user_id):
        audience = getattr(offer, "target_audience", "all")
        raise HTTPException(
            status_code=400,
            detail=(f"This promotion is for {audience} customers "
                    f"(inactive for at least {getattr(offer, 'min_inactive_days', 14)} days)"))
    outlet_ids = _json_ids(offer.outlet_ids)
    if outlet_ids and (outlet_id is None or str(outlet_id) not in outlet_ids):
        raise HTTPException(status_code=400, detail="This offer is not valid for the selected outlet")
    offer_zones = _json_ids(offer.zone_ids)
    if offer_zones and not (set(offer_zones) & {str(z) for z in (zone_ids or [])}):
        raise HTTPException(status_code=400, detail="This offer is not valid in your zone")
    if (offer.product_ids or offer.category_ids) and not _eligible_lines(offer, lines):
        raise HTTPException(status_code=400, detail="This offer does not apply to any item in your order")
    discount = compute_offer_discount(offer, lines, subtotal_paise)
    if discount <= 0:
        raise HTTPException(status_code=400, detail="This offer gives no discount on this order")
    return offer, discount


def active_offers_for_restaurant(db: Session, restaurant_id: int) -> list[Offer]:
    """Live offers for one restaurant, plus live platform (NahiQ) offers."""
    now = datetime.now(timezone.utc)
    rows = (db.query(Offer)
            .filter(Offer.is_active.is_(True))
            .filter((Offer.restaurant_id == restaurant_id) | (Offer.restaurant_id.is_(None)))
            .order_by(Offer.id.desc()).all())
    return [o for o in rows if offer_is_live(o, now)]


def offer_out(offer: Offer) -> dict:
    return {
        "id": offer.id, "restaurant_id": offer.restaurant_id, "name": offer.name,
        "description": offer.description, "discount_type": offer.discount_type,
        "discount_value": offer.discount_value, "min_order_paise": offer.min_order_paise,
        "max_discount_paise": offer.max_discount_paise,
        "buy_quantity": offer.buy_quantity, "free_quantity": offer.free_quantity,
        "free_item_id": offer.free_item_id,
        "product_ids": _json_ids(offer.product_ids),
        "category_ids": _json_ids(offer.category_ids),
        "outlet_ids": _json_ids(offer.outlet_ids),
        "zone_ids": _json_ids(offer.zone_ids),
        "customer_eligibility": offer.customer_eligibility,
        "target_audience": getattr(offer, "target_audience", "all"),
        "min_inactive_days": getattr(offer, "min_inactive_days", 14),
        "valid_from": offer.valid_from.isoformat() if offer.valid_from else None,
        "valid_until": offer.valid_until.isoformat() if offer.valid_until else None,
        "funding_source": offer.funding_source, "image_url": offer.image_url,
        "is_active": offer.is_active, "status": offer_status(offer),
        "created_at": offer.created_at.isoformat() if offer.created_at else None,
        # MenuItem lookup for free_item display (best-effort, no extra query
        # in list views — callers that need the name join it themselves).
        "free_item_name": None,
    }
