"""Pickup engine: slot generation from restaurant_hours + slot_capacity,
earliest-pickup computation, and transactional capacity reservation.

Reservation rule (contract): check remaining INSIDE the transaction,
decrement, create the pickup_reservations row; raise 409 if full.
On Postgres the slot row is locked with SELECT ... FOR UPDATE; on
SQLite the same code runs inside one transaction and the unique
constraint on (order_id, slot_id) guards double-reservation.
"""
from datetime import date, datetime, time, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import PickupReservation, PickupSlot, Restaurant, RestaurantHour, SlotCapacity


def _parse_hhmm(s: str) -> time:
    h, m = s.split(":")
    return time(int(h), int(m))


def _fmt(t: time) -> str:
    return t.strftime("%H:%M")


def _capacity_for(db: Session, restaurant: Restaurant, weekday: int, start: str) -> int:
    row = (db.query(SlotCapacity)
           .filter_by(restaurant_id=restaurant.id, day_of_week=weekday, slot_start=start).first()
           or db.query(SlotCapacity).filter_by(restaurant_id=restaurant.id, day_of_week=weekday,
                                               slot_start=None).first()
           or db.query(SlotCapacity).filter_by(restaurant_id=restaurant.id, day_of_week=None,
                                               slot_start=None).first())
    return row.capacity if row else restaurant.default_slot_capacity


def ensure_slots(db: Session, restaurant: Restaurant, day: date) -> list[PickupSlot]:
    """Generate the day's slots from restaurant_hours (or 10:00-22:00 default)."""
    existing = (db.query(PickupSlot).filter_by(restaurant_id=restaurant.id, date=day)
                .order_by(PickupSlot.start_time).all())
    if existing:
        return existing
    weekday = day.weekday()  # 0=Mon
    hours = db.query(RestaurantHour).filter_by(restaurant_id=restaurant.id, day_of_week=weekday).first()
    if hours and hours.is_closed:
        return []
    open_t = _parse_hhmm(hours.open_time) if hours else time(10, 0)
    close_t = _parse_hhmm(hours.close_time) if hours else time(22, 0)
    duration = timedelta(minutes=restaurant.slot_duration_minutes or 30)
    slots, cur = [], datetime.combine(day, open_t)
    end = datetime.combine(day, close_t)
    while cur + duration <= end:
        slot = PickupSlot(restaurant_id=restaurant.id, date=day,
                          start_time=_fmt(cur.time()), end_time=_fmt((cur + duration).time()),
                          capacity=_capacity_for(db, restaurant, weekday, _fmt(cur.time())))
        db.add(slot)
        slots.append(slot)
        cur += duration
    db.flush()
    return slots


def earliest_pickup(db: Session, restaurant: Restaurant, max_prep_minutes: int = 0) -> datetime:
    """Now + max item prep time + pending/scheduled load + buffer.

    Load factor: +5 min per currently non-terminal order for the
    restaurant, capped at +30 min. Never trusts a client-supplied time.
    """
    from app.models import Order
    pending = db.query(Order).filter(
        Order.restaurant_id == restaurant.id,
        Order.status.in_(["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING"])).count()
    load = min(pending * 5, 30)
    prep = max(max_prep_minutes, restaurant.avg_prep_time_minutes or 20)
    return (datetime.now(timezone.utc) + timedelta(
        minutes=prep + load + settings.PICKUP_BUFFER_MINUTES))


def reserve_slot(db: Session, slot_id: int, order_id: int, restaurant_id: int) -> PickupReservation:
    """Reserve one unit of slot capacity inside the caller's transaction."""
    query = db.query(PickupSlot).filter_by(id=slot_id)
    if db.bind and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()
    slot = query.first()
    if not slot:
        raise HTTPException(status_code=404, detail="Pickup slot not found")
    if slot.reserved_count >= slot.capacity:
        raise HTTPException(status_code=409, detail="Pickup slot is full")
    slot.reserved_count += 1
    reservation = PickupReservation(order_id=order_id, slot_id=slot.id,
                                    restaurant_id=restaurant_id, status="reserved")
    db.add(reservation)
    db.flush()
    return reservation


def release_slot(db: Session, order_id: int) -> None:
    """Release capacity on cancellation / rejection."""
    reservation = (db.query(PickupReservation)
                   .filter_by(order_id=order_id, status="reserved").first())
    if not reservation:
        return
    slot = db.get(PickupSlot, reservation.slot_id)
    if slot and slot.reserved_count > 0:
        slot.reserved_count -= 1
    reservation.status = "released"
    db.flush()
