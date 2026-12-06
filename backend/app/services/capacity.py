"""Phase 3 Advanced Kitchen Capacity Engine.

Per-15-minute capacity buckets with reservations for BOTH Quick Pickup and
scheduled orders, concurrent-prep limits by item prep time (not just order
count), and staff/counter capacity as a real input.

Capacity of one 15-minute bucket (for one restaurant) is the SMALLER of:
  * max_orders_per_15min (order-count cap), and
  * staff prep capacity: staff_count * throughput_prep_minutes_per_staff_15min
    prep-minutes per bucket. One order's prep load is its longest line's
    prep time (parallel-kitchen assumption, same as ready_time._prep_minutes),
    so a 10-min Dosa order consumes 10 prep-minutes of the bucket.

Load in a bucket = active Quick Pickup orders whose ready window falls in
the bucket + scheduled reservations (status='reserved') in the bucket.
Cancelling/rejecting an order releases it automatically: quick orders stop
being "active", scheduled reservations flip to 'released' in
order_service.transition_status — so capacity is genuinely freed.
"""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import (KitchenCapacity, MenuItem, Order, PrepTimeRule,
                        Restaurant, ScheduledPickupReservation)
from app.services.ready_time import ACTIVE_STATUSES

BUCKET_MINUTES = 15
PICKUP_BUFFER_MINUTES = 5  # buffer added between ready time and handover


def bucket_start(dt: datetime) -> datetime:
    dt = dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return dt.replace(minute=(dt.minute // BUCKET_MINUTES) * BUCKET_MINUTES,
                      second=0, microsecond=0)


def _capacity(db: Session, restaurant_id: int) -> KitchenCapacity | None:
    return db.query(KitchenCapacity).filter_by(restaurant_id=restaurant_id).first()


def capacity_limits(db: Session, restaurant_id: int) -> dict:
    cap = _capacity(db, restaurant_id)
    staff = cap.staff_count if cap else 2
    throughput = (cap.throughput_prep_minutes_per_staff_15min if cap else 30)
    return {
        "max_orders_per_15min": cap.max_orders_per_15min if cap else 5,
        "max_concurrent_orders": cap.max_concurrent_orders if cap else 10,
        "staff_count": staff,
        "counter_count": cap.counter_count if cap else 1,
        "prep_minutes_per_bucket": staff * throughput,
        "throughput_prep_minutes_per_staff_15min": throughput,
        "busy_mode": bool(cap.busy_mode if cap else False),
        "busy_reason": cap.busy_reason if cap else None,
        "ordering_paused": bool(cap.ordering_paused if cap else False),
        "pause_message": cap.pause_message if cap else None,
    }


def _line_prep(db: Session, restaurant_id: int, menu_item_id: int, quantity: int) -> int:
    item = db.get(MenuItem, menu_item_id)
    if not item:
        return 0
    minutes = item.prep_time_minutes or 0
    rule = (db.query(PrepTimeRule)
            .filter_by(restaurant_id=restaurant_id, menu_item_id=item.id).first())
    if rule:
        minutes = rule.base_prep_minutes
    return minutes + (quantity - 1) * max(1, minutes // 2)


def order_prep_load(db: Session, restaurant_id: int, order: Order) -> int:
    """Longest line prep time for an existing order (parallel kitchen)."""
    return max((_line_prep(db, restaurant_id, oi.menu_item_id, oi.quantity)
                for oi in order.items), default=0)


def raw_items_prep_load(db: Session, restaurant_id: int, raw_items: list[dict]) -> int:
    return max((_line_prep(db, restaurant_id, r["menu_item_id"], r.get("quantity") or 1)
                for r in raw_items), default=0)


def bucket_load(db: Session, restaurant_id: int, start: datetime) -> dict:
    """Load of one 15-min bucket: quick orders active now (their ready
    window is the current bucket) + scheduled reservations in the bucket."""
    start = bucket_start(start)
    end = start + timedelta(minutes=BUCKET_MINUTES)
    limits = capacity_limits(db, restaurant_id)
    orders = 0
    prep_minutes = 0
    # Scheduled reservations in this bucket.
    sched = (db.query(ScheduledPickupReservation)
             .filter_by(restaurant_id=restaurant_id, status="reserved")
             .filter(ScheduledPickupReservation.slot_start >= start,
                     ScheduledPickupReservation.slot_start < end).all())
    orders += len(sched)
    for row in sched:
        order = db.get(Order, row.order_id)
        if order:
            prep_minutes += order_prep_load(db, restaurant_id, order)
    # Quick Pickup orders currently being prepared count against the
    # bucket they were placed in (their ready window is now).
    now = datetime.now(timezone.utc)
    if start <= now < end:
        active = (db.query(Order).filter(
            Order.restaurant_id == restaurant_id,
            Order.status.in_(ACTIVE_STATUSES),
            Order.pickup_mode == "quick").all())
        orders += len(active)
        for order in active:
            prep_minutes += order_prep_load(db, restaurant_id, order)
    return {
        "bucket_start": start.isoformat(),
        "bucket_end": end.isoformat(),
        "orders": orders,
        "prep_minutes": prep_minutes,
        "max_orders": limits["max_orders_per_15min"],
        "prep_minutes_capacity": limits["prep_minutes_per_bucket"],
        "orders_available": max(0, limits["max_orders_per_15min"] - orders),
        "prep_minutes_available": max(0, limits["prep_minutes_per_bucket"] - prep_minutes),
        "is_full": (orders >= limits["max_orders_per_15min"]
                    or prep_minutes >= limits["prep_minutes_per_bucket"]),
    }


def bucket_has_room(db: Session, restaurant_id: int, start: datetime,
                    new_prep_minutes: int) -> tuple[bool, str | None]:
    """True when one more order (with this prep load) fits in the bucket."""
    load = bucket_load(db, restaurant_id, start)
    if load["orders"] >= load["max_orders"]:
        return False, (f"This 15-minute window already has {load['orders']} orders "
                       f"(limit {load['max_orders']})")
    if load["prep_minutes"] + new_prep_minutes > load["prep_minutes_capacity"]:
        return False, (f"The kitchen is fully booked for this window "
                       f"({load['prep_minutes']} of {load['prep_minutes_capacity']} "
                       f"prep-minutes already reserved)")
    return True, None


def check_bucket_or_raise(db: Session, restaurant_id: int, start: datetime,
                          new_prep_minutes: int, *, status: int = 409) -> None:
    ok, reason = bucket_has_room(db, restaurant_id, start, new_prep_minutes)
    if not ok:
        raise HTTPException(status_code=status, detail=reason)


def queue_position(db: Session, restaurant_id: int, order_id: int | None = None) -> dict:
    """Orders ahead of the customer: active orders for this restaurant.
    With an order id, counts only orders placed before it (+1 = its own
    position); without one, returns the count a new order would join at."""
    q = (db.query(Order).filter(
        Order.restaurant_id == restaurant_id,
        Order.status.in_(ACTIVE_STATUSES)))
    if order_id is not None:
        ahead = q.filter(Order.id < order_id).count()
        return {"orders_ahead": ahead, "position": ahead + 1}
    ahead = q.count()
    return {"orders_ahead": ahead, "position": ahead + 1}


def live_capacity(db: Session, restaurant: Restaurant, buckets: int = 8) -> dict:
    """Live view for the restaurant dashboard: current load per bucket
    (next `buckets` x 15 min), queue, busy/pause state with reasons."""
    now = datetime.now(timezone.utc)
    start = bucket_start(now)
    rows = [bucket_load(db, restaurant.id, start + timedelta(minutes=BUCKET_MINUTES * i))
            for i in range(buckets)]
    limits = capacity_limits(db, restaurant.id)
    qp = queue_position(db, restaurant.id)
    return {
        "restaurant_id": restaurant.id,
        "generated_at": now.isoformat(),
        "limits": limits,
        "queue": qp,
        "busy_mode": limits["busy_mode"],
        "busy_reason": limits["busy_reason"],
        "ordering_paused": limits["ordering_paused"],
        "pause_message": limits["pause_message"],
        "buckets": rows,
    }


def next_available_scheduled(db: Session, restaurant: Restaurant,
                             prep_minutes: int,
                             from_dt: datetime | None = None) -> datetime | None:
    """Earliest 15-min bucket (from now+15min) with room for this prep load."""
    probe = bucket_start((from_dt or datetime.now(timezone.utc)) + timedelta(minutes=15))
    for _ in range(32):  # next 8 hours
        ok, _ = bucket_has_room(db, restaurant.id, probe, prep_minutes)
        if ok:
            return probe
        probe += timedelta(minutes=BUCKET_MINUTES)
    return None
