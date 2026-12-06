"""Phase 3 Break-Time Ordering.

A customer has N minutes (15 / 30 / 45 / 60). A restaurant fits when its
realistic total time fits inside the break:

    total = ready-time estimate (Smart Ready-Time Engine, incl. live queue
            and busy mode) + travel time (geo service ETA from the
            customer's location) + PICKUP_BUFFER_MINUTES (handover buffer).

A restaurant whose estimate exceeds the break is NEVER recommended.
When nothing fits, the caller gets the honest answer plus the nearest
alternatives (smallest total times) so the customer can pick a longer
break or a closer restaurant.
"""
from datetime import datetime

from sqlalchemy.orm import Session

from app.models import Restaurant
from app.services import capacity, geo_service, ready_time

BREAK_OPTIONS_MINUTES = (15, 30, 45, 60)
PICKUP_BUFFER_MINUTES = capacity.PICKUP_BUFFER_MINUTES


def fit_for_restaurant(db: Session, restaurant: Restaurant,
                       lat: float, lng: float, break_minutes: int,
                       items: list[dict] | None = None) -> dict:
    """Total-time fit for one restaurant. `items` empty = restaurant average."""
    est = ready_time.estimate_ready_time(db, restaurant, items or [])
    distance_km = geo_service.haversine_km(
        lat, lng, restaurant.latitude, restaurant.longitude) \
        if restaurant.latitude is not None and restaurant.longitude is not None else None
    travel = geo_service.eta_minutes(distance_km) if distance_km is not None else None
    ready = est["estimated_minutes"]
    total = ready + (travel or 0) + PICKUP_BUFFER_MINUTES
    fits = (total <= break_minutes
            and not est["ordering_paused"]
            and est["quick_pickup_available"])
    reason = None
    if est["ordering_paused"]:
        reason = "Ordering is paused at this restaurant right now"
    elif not est["quick_pickup_available"]:
        reason = ("The kitchen cannot meet a Quick Pickup right now"
                  + (f" — earliest scheduled pickup "
                     f"{est['suggested_scheduled_time']}" if est.get("suggested_scheduled_time") else ""))
    elif total > break_minutes:
        reason = f"Needs ~{total} min in total, longer than your {break_minutes}-min break"
    return {
        "restaurant_id": restaurant.id,
        "name": restaurant.name,
        "ready_minutes": ready,
        "ready_range_minutes": est["estimated_range_minutes"],
        "travel_minutes": travel,
        "distance_km": round(distance_km, 2) if distance_km is not None else None,
        "pickup_buffer_minutes": PICKUP_BUFFER_MINUTES,
        "total_minutes": total,
        "slack_minutes": break_minutes - total,
        "break_minutes": break_minutes,
        "fits": fits,
        "reason": reason,
        "busy_mode": est["busy_mode"],
        "queue_position": est.get("queue_position"),
        "quick_pickup_available": est["quick_pickup_available"],
        "suggested_scheduled_time": est.get("suggested_scheduled_time"),
        "fit_label": (f"Ready in ~{total} min — fits your {break_minutes}-min break"
                      if fits else f"Needs ~{total} min — does not fit a {break_minutes}-min break"),
    }


def break_time_recommendations(db: Session, lat: float, lng: float,
                               break_minutes: int, radius_km: float = 4.0,
                               zone_id: str | None = None) -> dict:
    if break_minutes not in BREAK_OPTIONS_MINUTES and not (5 <= break_minutes <= 180):
        raise ValueError("break_minutes must be one of 15/30/45/60 (or 5–180)")
    restaurants = geo_service.discoverable_query(db).all()
    if zone_id:
        from app.models import RestaurantZone
        zone_ids = {rz.restaurant_id for rz in
                    db.query(RestaurantZone).filter_by(zone_id=zone_id).all()}
        restaurants = [r for r in restaurants if r.id in zone_ids]
    fits, rest = [], []
    for r in restaurants:
        if r.latitude is None or r.longitude is None:
            continue
        if geo_service.haversine_km(lat, lng, r.latitude, r.longitude) > radius_km:
            continue
        f = fit_for_restaurant(db, r, lat, lng, break_minutes)
        (fits if f["fits"] else rest).append(f)
    fits.sort(key=lambda d: d["slack_minutes"], reverse=True)  # most slack first
    rest.sort(key=lambda d: d["total_minutes"])
    return {
        "break_minutes": break_minutes,
        "radius_km": radius_km,
        "zone_id": zone_id,
        "fits": fits,
        "does_not_fit": rest,
        "count_fitting": len(fits),
        "message": (f"{len(fits)} restaurant(s) fit your {break_minutes}-min break"
                    if fits else
                    f"No restaurant fits a {break_minutes}-min break from here — "
                    f"the closest needs ~{rest[0]['total_minutes']} min"
                    if rest else "No restaurants nearby"),
        "nearest_alternatives": rest[:3],
    }
