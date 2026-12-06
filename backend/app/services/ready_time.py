"""Phase 1 Smart Ready-Time Engine — estimate when an order will be
ready, from live kitchen load instead of a static average.

Inputs: current accepted/preparing orders, per-item prep times
(prep_time_rules override menu-item prep), kitchen capacity
(staff/counter, max concurrent, max per 15 min), busy mode, and
already-scheduled orders in the target window.

Overload -> longer estimate; Quick Pickup is disabled when the estimate
cannot be met, and a valid scheduled time is suggested instead.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (KitchenCapacity, MenuItem, Order, PrepTimeRule,
                        Restaurant, ScheduledPickupReservation)

ACTIVE_STATUSES = ("PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING")
QUICK_PICKUP_MAX_MINUTES = 60  # beyond this, Quick Pickup is not offered


def _prep_minutes(db: Session, restaurant_id: int, items: list[dict]) -> int:
    """Longest item prep time (parallel kitchen assumption), with
    prep_time_rules overriding the menu item's own value."""
    worst = 0
    for raw in items:
        item = db.get(MenuItem, raw.get("menu_item_id"))
        if not item:
            continue
        minutes = item.prep_time_minutes or 0
        rule = (db.query(PrepTimeRule)
                .filter_by(restaurant_id=restaurant_id, menu_item_id=item.id).first())
        if rule:
            minutes = rule.base_prep_minutes
        qty = raw.get("quantity") or 1
        worst = max(worst, minutes + (qty - 1) * max(1, minutes // 2))
    return worst


def _capacity(db: Session, restaurant_id: int) -> KitchenCapacity | None:
    return db.query(KitchenCapacity).filter_by(restaurant_id=restaurant_id).first()


def estimate_ready_time(db: Session, restaurant: Restaurant, items: list[dict],
                        scheduled_at: datetime | None = None) -> dict:
    now = datetime.now(timezone.utc)
    target = scheduled_at or now
    active = (db.query(Order).filter(
        Order.restaurant_id == restaurant.id,
        Order.status.in_(ACTIVE_STATUSES)).count())
    cap = _capacity(db, restaurant.id)
    max_concurrent = cap.max_concurrent_orders if cap else 10
    max_per_15 = cap.max_orders_per_15min if cap else 5
    busy = bool(cap.busy_mode if cap else restaurant.busy_mode)
    paused = bool(cap.ordering_paused if cap else False)
    scheduled = (db.query(ScheduledPickupReservation)
                 .filter_by(restaurant_id=restaurant.id, status="reserved")
                 .filter(ScheduledPickupReservation.slot_start >= now - timedelta(minutes=15),
                         ScheduledPickupReservation.slot_start <= target + timedelta(minutes=15))
                 .count())

    prep = max(_prep_minutes(db, restaurant.id, items),
               restaurant.avg_prep_time_minutes or 20)
    # Queue delay: each active order ahead of this one adds prep/parallelism.
    parallelism = max(1, (cap.staff_count if cap else 2))
    queue_delay = int((active / max(1, parallelism)) * 5)
    overload = active >= max_concurrent
    if overload:
        queue_delay += 20
    if busy:
        queue_delay += 10
    if scheduled:
        queue_delay += min(scheduled * 3, 15)
    estimate_min = prep + queue_delay
    # Range: estimate ±20%, at least ±5 min.
    spread = max(5, int(estimate_min * 0.2))
    ready_at = target + timedelta(minutes=estimate_min)
    quick_available = (not paused and not overload
                       and estimate_min <= QUICK_PICKUP_MAX_MINUTES
                       and scheduled_at is None)
    suggestion = None
    if not quick_available and scheduled_at is None:
        # Suggest the earliest 15-min window with spare capacity.
        probe = now + timedelta(minutes=estimate_min + 15)
        for _ in range(16):
            window_count = (db.query(ScheduledPickupReservation)
                            .filter_by(restaurant_id=restaurant.id, status="reserved")
                            .filter(ScheduledPickupReservation.slot_start >= probe,
                                    ScheduledPickupReservation.slot_start < probe + timedelta(minutes=15))
                            .count())
            if window_count < max_per_15:
                suggestion = probe
                break
            probe += timedelta(minutes=15)
    from app.services import capacity as _cap
    qp = _cap.queue_position(db, restaurant.id)
    bucket = _cap.bucket_load(db, restaurant.id, now)
    # Bucket full also blocks Quick Pickup (prep-minutes or order count).
    if scheduled_at is None and bucket["is_full"]:
        quick_available = False
        if suggestion is None:
            suggestion = _cap.next_available_scheduled(db, restaurant, prep)
    return {
        "restaurant_id": restaurant.id,
        "estimated_minutes": estimate_min,
        "prep_minutes": prep,
        "queue_position": qp["position"],
        "orders_ahead": qp["orders_ahead"],
        "current_bucket": bucket,
        "estimated_range_minutes": [max(5, estimate_min - spread), estimate_min + spread],
        "ready_at": ready_at.isoformat(),
        "quick_pickup_available": quick_available,
        "ordering_paused": paused,
        "busy_mode": busy,
        "active_orders": active,
        "max_concurrent_orders": max_concurrent,
        "overloaded": overload,
        "suggested_scheduled_time": suggestion.isoformat() if suggestion else None,
    }


def scheduled_window_has_capacity(db: Session, restaurant: Restaurant,
                                  slot_start: datetime) -> bool:
    """True when the 15-min window starting at slot_start still has room
    for one more scheduled order."""
    cap = _capacity(db, restaurant.id)
    max_per_15 = cap.max_orders_per_15min if cap else 5
    count = (db.query(ScheduledPickupReservation)
             .filter_by(restaurant_id=restaurant.id, status="reserved")
             .filter(ScheduledPickupReservation.slot_start >= slot_start,
                     ScheduledPickupReservation.slot_start < slot_start + timedelta(minutes=15))
             .count())
    return count < max_per_15


def reserve_scheduled(db: Session, order_id: int, restaurant_id: int,
                      slot_start: datetime) -> ScheduledPickupReservation:
    row = ScheduledPickupReservation(order_id=order_id, restaurant_id=restaurant_id,
                                     slot_start=slot_start, capacity_reserved=1)
    db.add(row)
    db.flush()
    return row
