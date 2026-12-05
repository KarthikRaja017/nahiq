"""Geospatial helpers for location-based discovery (Milestone 4).

All distances are computed server-side with the Haversine formula — a client
may display them, but ordering rules (which restaurants are shown, slot
availability) never trust client-calculated distances.

ETA: straight-line distance / ``CITY_SPEED_KMH`` (configurable via env
``CITY_SPEED_KMH``, default 25 km/h for Chennai city traffic), with a
5-minute floor. It is a *travel-time estimate*, not a pickup promise:
the restaurant's own prep time is returned separately as
``avg_pickup_minutes``.
"""
import math
import os
from datetime import datetime

from sqlalchemy.orm import Session

from app.models import PickupSlot, Restaurant, RestaurantHour

EARTH_RADIUS_KM = 6371.0088
CITY_SPEED_KMH = float(os.environ.get("CITY_SPEED_KMH", "25"))

# IST — restaurant hours are stored as local (India) wall-clock times.
try:
    from zoneinfo import ZoneInfo

    IST = ZoneInfo("Asia/Kolkata")
except Exception:  # pragma: no cover - tz database missing
    IST = None


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in km between two WGS-84 points."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lng2 - lng1)
    a = (math.sin(dphi / 2) ** 2
         + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2)
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def eta_minutes(distance_km: float, speed_kmh: float = CITY_SPEED_KMH) -> int:
    """Travel-time estimate in whole minutes, minimum 5."""
    if distance_km <= 0:
        return 5
    return max(5, int(math.ceil(distance_km / max(speed_kmh, 1) * 60)))


def _now_ist() -> datetime:
    now = datetime.now(IST) if IST is not None else datetime.now()
    return now


def is_open_now(db: Session, restaurant: Restaurant) -> bool:
    """True if the restaurant is open at the current IST time.

    Uses ``restaurant_hours`` for today; if a restaurant has no hours rows
    at all it falls back to the platform default of 10:00–22:00.
    """
    now = _now_ist()
    weekday = now.weekday()  # 0=Mon, matches RestaurantHour.day_of_week
    hours = (db.query(RestaurantHour)
             .filter_by(restaurant_id=restaurant.id, day_of_week=weekday)
             .first())
    if hours is None:
        # No hours configured at all for this restaurant: default window.
        any_hours = (db.query(RestaurantHour)
                     .filter_by(restaurant_id=restaurant.id).first())
        if any_hours is None:
            return time(10, 0) <= now.time() < time(22, 0)
        return False
    if hours.is_closed:
        return False
    return _parse_hhmm(hours.open_time) <= now.time() < _parse_hhmm(hours.close_time)


def _parse_hhmm(s: str):
    from datetime import time as _time
    h, m = s.split(":")
    return _time(int(h), int(m))


def time(h: int, m: int = 0):
    from datetime import time as _time
    return _time(h, m)


def discoverable_query(db: Session):
    """Restaurants a customer may discover.

    Only verified, active, non-deleted restaurants with coordinates and a
    valid (non-expired) FSSAI licence — expired-FSSAI restaurants are hidden
    from nearby/route discovery, matching the public list guard.
    """
    from datetime import date as _date
    return (db.query(Restaurant)
            .filter(Restaurant.deleted_at.is_(None),
                    Restaurant.is_verified.is_(True),
                    Restaurant.is_active.is_(True),
                    Restaurant.fssai_valid_until.isnot(None),
                    Restaurant.fssai_valid_until >= _date.today(),
                    Restaurant.latitude.isnot(None),
                    Restaurant.longitude.isnot(None)))


def pickup_available_today(db: Session, restaurant: Restaurant) -> bool:
    """True if the restaurant can still take a pickup today.

    Slots are generated on demand by the pickup engine, so a restaurant with
    no slot rows yet is available as long as it is open today; once slots
    exist, at least one must still have remaining capacity.
    """
    today = _now_ist().date()
    slots = (db.query(PickupSlot)
             .filter_by(restaurant_id=restaurant.id, date=today).all())
    if not slots:
        return is_open_now(db, restaurant)
    return any(s.is_active and (s.capacity - s.reserved_count) > 0 for s in slots)


def point_to_segment_km(lat: float, lng: float,
                        lat1: float, lng1: float,
                        lat2: float, lng2: float) -> tuple[float, float]:
    """Distance from a point to a line segment, and the distance from the
    segment start to the closest point on the segment (both km).

    Equirectangular projection around the segment midpoint — accurate to
    well under 1% for city-scale routes (< 50 km).
    """
    mid_lat = math.radians((lat1 + lat2) / 2)
    kx = 111.320 * math.cos(mid_lat)  # km per degree longitude
    ky = 110.574  # km per degree latitude
    ax, ay = (lng1 - lng) * kx, (lat1 - lat) * ky
    bx, by = (lng2 - lng) * kx, (lat2 - lat) * ky
    dx, dy = bx - ax, by - ay
    seg_len2 = dx * dx + dy * dy
    if seg_len2 == 0:
        return math.hypot(ax, ay), 0.0
    # t = projection of point onto segment, clamped to [0, 1]
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / seg_len2))
    cx, cy = ax + t * dx, ay + t * dy
    return math.hypot(cx, cy), math.hypot(t * dx, t * dy)
