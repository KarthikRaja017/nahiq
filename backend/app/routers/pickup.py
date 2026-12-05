"""Pickup slots — generated from restaurant_hours + slot_capacity."""
from datetime import date as _date
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import Restaurant
from app.serializers import slot_out
from app.services import pickup_service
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
