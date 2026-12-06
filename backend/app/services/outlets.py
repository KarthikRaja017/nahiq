"""Phase 4 (Scale) — multi-outlet helpers.

Effective price/availability for a menu item at an outlet, and
per-outlet capacity enforcement (independent per outlet: an outlet's
15-minute order count is counted only against that outlet).
"""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import MenuItem, Order, OutletItemOverride, RestaurantOutlet

TERMINAL_STATUSES = {"COLLECTED", "REJECTED", "CANCELLED", "REFUNDED"}


def effective_price(db: Session, item: MenuItem, outlet_id: int | None) -> tuple[int, bool]:
    """(unit_price_paise, is_available) for this item at this outlet.
    No outlet / no override -> the menu price. An override with
    price_paise NULL keeps the menu price but may change availability."""
    if not outlet_id:
        return item.price_paise, item.is_available
    ov = (db.query(OutletItemOverride)
          .filter_by(outlet_id=outlet_id, menu_item_id=item.id).first())
    if not ov:
        return item.price_paise, item.is_available
    return (ov.price_paise if ov.price_paise is not None else item.price_paise,
            bool(ov.is_available and item.is_available))


def outlet_or_404(db: Session, outlet_id: int, restaurant_id: int) -> RestaurantOutlet:
    outlet = db.get(RestaurantOutlet, outlet_id)
    if not outlet or outlet.restaurant_id != restaurant_id or outlet.deleted_at:
        raise HTTPException(status_code=404, detail="Outlet not found for this restaurant")
    if not outlet.is_active:
        raise HTTPException(status_code=400, detail="Outlet is not active")
    return outlet


def check_outlet_capacity_or_raise(db: Session, outlet_id: int, now: datetime | None = None) -> None:
    """Per-outlet 15-minute throughput: count this outlet's live orders
    created in the last 15 minutes against its own limit. Other outlets
    are never counted — capacity is enforced independently per outlet."""
    outlet = db.get(RestaurantOutlet, outlet_id)
    if not outlet:
        return
    now = now or datetime.now(timezone.utc)
    window_start = (now.replace(tzinfo=None) - timedelta(minutes=15))
    live = (db.query(Order)
            .filter(Order.outlet_id == outlet_id,
                    Order.created_at >= window_start,
                    ~Order.status.in_(TERMINAL_STATUSES))
            .count())
    limit = outlet.max_orders_per_15min or 5
    if live >= limit:
        raise HTTPException(
            status_code=409,
            detail=f"This outlet is at capacity right now ({live}/{limit} orders in the last 15 minutes) — please try another outlet or a later time")


def outlet_detail(db: Session, outlet: RestaurantOutlet) -> dict:
    from app.models import OutletHour, OutletItemOverride, OutletStaff
    overrides = db.query(OutletItemOverride).filter_by(outlet_id=outlet.id).all()
    hours = db.query(OutletHour).filter_by(outlet_id=outlet.id).order_by(OutletHour.day_of_week).all()
    staff = db.query(OutletStaff).filter_by(outlet_id=outlet.id, is_active=True).all()
    return {
        "id": outlet.id, "restaurant_id": outlet.restaurant_id, "name": outlet.name,
        "address": outlet.address, "city": outlet.city, "phone": outlet.phone,
        "is_active": outlet.is_active,
        "pickup_counter": outlet.pickup_counter,
        "pickup_instructions": outlet.pickup_instructions,
        "slot_capacity": outlet.slot_capacity,
        "max_concurrent_orders": outlet.max_concurrent_orders,
        "max_orders_per_15min": outlet.max_orders_per_15min,
        "hours": [{"day_of_week": h.day_of_week, "open_time": h.open_time,
                   "close_time": h.close_time, "is_closed": h.is_closed} for h in hours],
        "price_overrides": [{"menu_item_id": o.menu_item_id, "price_paise": o.price_paise,
                             "is_available": o.is_available} for o in overrides],
        "staff": [{"user_id": s.user_id, "role": s.role} for s in staff],
    }
