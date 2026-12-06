"""Pickup slots — generated from restaurant_hours + slot_capacity."""
import json
from datetime import date as _date
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import MenuItem, Restaurant
from app.serializers import slot_out
from app.services import pickup_service, ready_time
from app.services.compliance import fssai_expired

router = APIRouter(prefix="/pickup", tags=["pickup"])


@router.get("/slots")
def list_slots(restaurant_id: int, date: str | None = None, db: Session = Depends(get_db)):
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    if fssai_expired(restaurant):
        raise HTTPException(status_code=422,
                            detail="This restaurant's FSSAI licence has expired — pickup slots are unavailable until it is renewed and re-verified")
    try:
        day = _date.fromisoformat(date) if date else datetime.now().date()
    except ValueError:
        raise HTTPException(status_code=400, detail="date must be YYYY-MM-DD")
    slots = pickup_service.ensure_slots(db, restaurant, day)
    db.commit()
    earliest = pickup_service.earliest_pickup(db, restaurant).strftime("%H:%M")
    return [slot_out(s, earliest=earliest) for s in slots]


@router.get("/ready-time")
def get_ready_time(restaurant_id: int, items: str | None = None,
                   scheduled_at: str | None = None, db: Session = Depends(get_db)):
    """Smart Ready-Time estimate. ``items`` is a JSON list of
    {"menu_item_id": n, "quantity": m} (empty = restaurant average).
    Returns the estimate range, whether Quick Pickup can be met, and a
    suggested scheduled time when it cannot."""
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    parsed_items: list[dict] = []
    if items:
        try:
            parsed_items = json.loads(items)
        except ValueError:
            raise HTTPException(status_code=400, detail="items must be a JSON list")
        if not isinstance(parsed_items, list):
            raise HTTPException(status_code=400, detail="items must be a JSON list")
    sched = None
    if scheduled_at:
        try:
            sched = datetime.fromisoformat(scheduled_at)
        except ValueError:
            raise HTTPException(status_code=400, detail="scheduled_at must be ISO 8601")
        if sched.tzinfo is None:
            sched = sched.replace(tzinfo=timezone.utc)
    return ready_time.estimate_ready_time(db, restaurant, parsed_items, sched)


@router.get("/scheduled-availability")
def scheduled_availability(restaurant_id: int, date: str,
                            db: Session = Depends(get_db)):
    """15-minute windows for one date with remaining capacity, for the
    Schedule-for-Later picker. Only windows inside operating hours and
    with spare capacity are returned as available."""
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    try:
        day = _date.fromisoformat(date)
    except ValueError:
        raise HTTPException(status_code=400, detail="date must be YYYY-MM-DD")
    slots = pickup_service.ensure_slots(db, restaurant, day)
    db.commit()
    now = datetime.now(timezone.utc)
    out = []
    for s in slots:
        start = datetime.combine(day, datetime.strptime(s.start_time, "%H:%M").time(),
                                 tzinfo=timezone.utc)
        available = (s.reserved_count < s.capacity
                     and ready_time.scheduled_window_has_capacity(db, restaurant, start)
                     and start > now + timedelta(minutes=10))
        out.append({"slot_id": s.id, "date": str(day), "start_time": s.start_time,
                    "end_time": s.end_time, "remaining": max(0, s.capacity - s.reserved_count),
                    "is_available": available})
    return out


@router.get("/restaurants/{rid}/ready-time")
def restaurant_ready_time(rid: int, items: str | None = None,
                          scheduled_at: str | None = None,
                          db: Session = Depends(get_db)):
    return get_ready_time(restaurant_id=rid, items=items,
                          scheduled_at=scheduled_at, db=db)
