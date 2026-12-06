"""Location-based discovery (Milestone 4) — Zomato/Swiggy-style.

- ``GET /restaurants/nearby`` — restaurants within a radius of the
  customer's location, sorted by distance, with distance (km) and travel
  time (ETA minutes) computed server-side.
- ``GET /restaurants/along-route`` — restaurants within a corridor of the
  route from origin to destination, sorted by distance along the route.

Only verified, active restaurants with coordinates appear (see
``geo_service.discoverable_query``). Distances are never trusted from the
client — the client only supplies its position.
"""
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import Restaurant
from app.serializers import restaurant_out
from app.services import geo_service

router = APIRouter(tags=["discovery"])

OSRM_URL = "https://router.project-osrm.org/route/v1/driving/{lng1},{lat1};{lng2},{lat2}"
OSRM_TIMEOUT_S = 8.0


def _validate_lat_lng(lat: float, lng: float, label: str) -> None:
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
        raise HTTPException(status_code=400,
                            detail=f"{label} is out of range (lat -90..90, lng -180..180)")


def _enrich(db: Session, r: Restaurant, distance_km: float) -> dict:
    """Base restaurant payload plus server-computed location fields."""
    from datetime import datetime as _dt
    from app.models import PromotionAddon

    d = restaurant_out(r)
    open_now = geo_service.is_open_now(db, r)
    now = _dt.now()
    sponsored = (db.query(PromotionAddon)
                 .filter_by(restaurant_id=r.id, is_active=True, sponsored_badge=True)
                 .filter((PromotionAddon.ends_at.is_(None)) | (PromotionAddon.ends_at > now))
                 .first() is not None)
    if not sponsored:
        # Phase 2: a live, admin-approved ad campaign also earns the
        # "Sponsored" label (featured / zone sponsor / spotlight).
        from app.services import advertising as _ads
        sponsored = r.id in _ads.live_campaign_restaurant_ids(db)
    d.update({
        "distance_km": round(distance_km, 2),
        "eta_minutes": geo_service.eta_minutes(distance_km),
        "is_open": open_now,
        # A restaurant accepts orders only when verified, active and open.
        "accepts_orders": bool(r.is_verified and r.is_active and open_now),
        "cuisines": [c.strip() for c in (r.cuisine_type or "").split(",") if c.strip()],
        "cover_url": r.image_url,
        "avg_pickup_minutes": r.avg_prep_time_minutes,
        "pickup_available_today": geo_service.pickup_available_today(db, r),
        "sponsored": sponsored,
    })
    from app.models import MenuItem as _MenuItem
    cheapest = (db.query(_MenuItem.price_paise)
                .filter_by(restaurant_id=r.id, is_available=True)
                .order_by(_MenuItem.price_paise).first())
    d["min_price_paise"] = cheapest[0] if cheapest else None
    return d


@router.get("/restaurants/nearby")
def nearby(lat: float = Query(...), lng: float = Query(...),
           radius_km: float = Query(4.0, ge=0.5, le=50.0),
           zone_id: str | None = None,
           break_minutes: int | None = Query(None, ge=5, le=180),
           db: Session = Depends(get_db)):
    """Restaurants within ``radius_km`` of (lat, lng), nearest first.

    Default radius is 4 km — the "near you" radius in the mobile app.
    ``zone_id`` restricts results to restaurants mapped to that zone.
    """
    _validate_lat_lng(lat, lng, "location")
    zone_restaurant_ids = None
    if zone_id:
        from app.models import RestaurantZone
        zone_restaurant_ids = {rz.restaurant_id for rz in
                               db.query(RestaurantZone).filter_by(zone_id=zone_id).all()}
    results = []
    for r in geo_service.discoverable_query(db).all():
        if zone_restaurant_ids is not None and r.id not in zone_restaurant_ids:
            continue
        dist = geo_service.haversine_km(lat, lng, r.latitude, r.longitude)
        if dist <= radius_km:
            results.append(_enrich(db, r, dist))
    results.sort(key=lambda d: d["distance_km"])
    if break_minutes:
        from app.services import break_time as _bt
        for d in results:
            r = db.get(Restaurant, d["id"])
            d["break_fit"] = _bt.fit_for_restaurant(db, r, lat, lng, break_minutes) if r else None
    return {"location": {"latitude": lat, "longitude": lng},
            "radius_km": radius_km, "count": len(results),
            "break_minutes": break_minutes,
            "restaurants": results}


def _osrm_route(origin_lat: float, origin_lng: float,
                dest_lat: float, dest_lng: float):
    """Route polyline from the public OSRM demo server (no key needed).

    Returns (coords, distance_km, duration_minutes) where coords is a list
    of (lat, lng) points, or None when OSRM is unreachable — the caller
    then falls back to a straight-line corridor.
    """
    url = OSRM_URL.format(lng1=origin_lng, lat1=origin_lat,
                          lng2=dest_lng, lat2=dest_lat)
    try:
        # Pass the proxy explicitly: httpx's env parsing chokes on some
        # NO_PROXY entries (e.g. "[::1]"), while direct connections are
        # intercepted on proxied networks. No proxy env -> direct.
        proxy = (os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
                 or None)
        resp = httpx.get(url, params={"overview": "full", "geometries": "geojson"},
                         timeout=OSRM_TIMEOUT_S, proxy=proxy)
        resp.raise_for_status()
        data = resp.json()
        routes = data.get("routes") or []
        if data.get("code") != "Ok" or not routes:
            return None
        route = routes[0]
        coords = [(pt[1], pt[0]) for pt in
                  route["geometry"]["coordinates"]]  # OSRM is [lng, lat]
        return (coords,
                round(route["distance"] / 1000, 2),
                int(round(route["duration"] / 60)))
    except Exception:
        return None


def _route_stats(coords: list, r_lat: float, r_lng: float):
    """For one restaurant: (distance from route km, distance along route km).

    Walks the polyline, keeping the closest segment and the cumulative
    route length up to the closest point on that segment.
    """
    best_from, best_along = float("inf"), 0.0
    travelled = 0.0
    for (lat1, lng1), (lat2, lng2) in zip(coords, coords[1:]):
        seg_len = geo_service.haversine_km(lat1, lng1, lat2, lng2)
        from_route, along_seg = geo_service.point_to_segment_km(
            r_lat, r_lng, lat1, lng1, lat2, lng2)
        if from_route < best_from:
            best_from, best_along = from_route, travelled + along_seg
        travelled += seg_len
    return best_from, best_along


@router.get("/restaurants/break-time-fit")
def break_time_fit(lat: float = Query(...), lng: float = Query(...),
                   break_minutes: int = Query(30, ge=5, le=180),
                   radius_km: float = Query(4.0, ge=0.5, le=50.0),
                   zone_id: str | None = None,
                   db: Session = Depends(get_db)):
    """Phase 3 Break-Time Ordering: restaurants whose realistic total time
    (ready estimate + travel + 5-min pickup buffer) fits inside the
    customer's break, sorted by slack. Restaurants that don't fit are
    listed separately with their times — never recommended as fitting."""
    _validate_lat_lng(lat, lng, "location")
    from app.services import break_time as _bt
    return _bt.break_time_recommendations(db, lat, lng, break_minutes, radius_km, zone_id)


@router.get("/restaurants/along-route")
def along_route(origin_lat: float = Query(...), origin_lng: float = Query(...),
                dest_lat: float = Query(...), dest_lng: float = Query(...),
                corridor_km: float = Query(1.0, ge=0.1, le=10.0),
                db: Session = Depends(get_db)):
    """Restaurants within ``corridor_km`` of the route origin → destination.

    Uses the OSRM public demo server for the real road route when reachable
    (``mode: "osrm"``); otherwise falls back to a straight-line corridor
    between origin and destination (``mode: "straight_line"``). Results are
    sorted by distance along the route, so the first entries are the ones
    the customer passes earliest.
    """
    _validate_lat_lng(origin_lat, origin_lng, "origin")
    _validate_lat_lng(dest_lat, dest_lng, "destination")
    if (origin_lat, origin_lng) == (dest_lat, dest_lng):
        raise HTTPException(status_code=400,
                            detail="origin and destination must differ")

    osrm = _osrm_route(origin_lat, origin_lng, dest_lat, dest_lng)
    if osrm:
        coords, route_km, route_minutes = osrm
        mode = "osrm"
    else:
        coords = [(origin_lat, origin_lng), (dest_lat, dest_lng)]
        route_km = round(geo_service.haversine_km(
            origin_lat, origin_lng, dest_lat, dest_lng), 2)
        route_minutes = geo_service.eta_minutes(route_km)
        mode = "straight_line"

    results = []
    for r in geo_service.discoverable_query(db).all():
        from_route, along_route_km = _route_stats(coords, r.latitude, r.longitude)
        if from_route <= corridor_km:
            d = _enrich(db, r, geo_service.haversine_km(
                origin_lat, origin_lng, r.latitude, r.longitude))
            d.update({"distance_from_route_km": round(from_route, 2),
                      "distance_along_route_km": round(along_route_km, 2)})
            results.append(d)
    results.sort(key=lambda d: d["distance_along_route_km"])
    return {"origin": {"latitude": origin_lat, "longitude": origin_lng},
            "destination": {"latitude": dest_lat, "longitude": dest_lng},
            "corridor_km": corridor_km, "mode": mode,
            "route_distance_km": route_km, "route_duration_minutes": route_minutes,
            # Polyline for the map ([lat, lng] pairs): the real road geometry
            # in OSRM mode, the straight origin→destination line otherwise.
            "route_geometry": [[lat, lng] for lat, lng in coords],
            "count": len(results), "restaurants": results}
