"""Phase 1 zones — discovery scope units (college / IT park / corporate /
food court) + kitchen capacity + prep-time rules.

Zones are managed by Super Admin / City Manager (city scope); any
logged-in user can list active zones and filter discovery by zone.
"""
import json
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_restaurant,
                           get_current_user, require_restaurant_access)
from app.models import (KitchenCapacity, PrepTimeRule, Restaurant,
                        RestaurantZone, User, Zone, ZonePickupPoint)
from app.schemas import (KitchenCapacityIn, PrepTimeRuleIn, ZoneIn,
                         ZonePickupPointIn, ZonePickupPointUpdate, ZoneUpdate)

router = APIRouter(tags=["zones"])


def _slug(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return slug or "zone"


def _pickup_point_out(p: ZonePickupPoint) -> dict:
    return {"id": p.id, "zone_id": p.zone_id, "name": p.name,
            "latitude": p.latitude, "longitude": p.longitude,
            "instructions": p.instructions, "sort_order": p.sort_order,
            "is_active": p.is_active}


def _zone_pickup_points(db, zid: str):
    """Structured pickup points (Phase 3 table) take precedence; fall back
    to the legacy JSON pickup_points column."""
    rows = (db.query(ZonePickupPoint).filter_by(zone_id=zid, is_active=True)
            .order_by(ZonePickupPoint.sort_order, ZonePickupPoint.id).all())
    if rows:
        return [_pickup_point_out(p) for p in rows]
    return None


def _zone_out(z: Zone, db=None) -> dict:
    points = _zone_pickup_points(db, z.id) if db is not None else None
    return {"id": z.id, "name": z.name, "slug": z.slug, "type": z.type,
            "city": z.city, "area": z.area, "latitude": z.latitude,
            "longitude": z.longitude,
            "pickup_points": points if points is not None
                else (json.loads(z.pickup_points) if z.pickup_points else None),
            "operating_rules": json.loads(z.operating_rules) if z.operating_rules else None,
            "banner_image_url": z.banner_image_url,
            "is_active": z.is_active}


def _require_zone_manager(user: User):
    if user.role not in ("super_admin", "city_manager"):
        raise HTTPException(status_code=403,
                            detail="Only a Super Admin or City Manager manages zones")


@router.get("/zones")
def list_zones(city: str | None = None, type: str | None = None,
               db: Session = Depends(get_db)):
    query = db.query(Zone).filter_by(is_active=True)
    if city:
        query = query.filter(Zone.city.ilike(f"%{city}%"))
    if type:
        query = query.filter_by(type=type)
    return [_zone_out(z, db) for z in query.order_by(Zone.name).all()]


@router.get("/zones/{zid}")
def get_zone(zid: str, db: Session = Depends(get_db)):
    z = db.get(Zone, zid)
    if not z:
        raise HTTPException(status_code=404, detail="Zone not found")
    d = _zone_out(z, db)
    d["restaurants"] = [rz.restaurant_id for rz in
                        db.query(RestaurantZone).filter_by(zone_id=zid).all()]
    return d


@router.post("/zones", status_code=201)
def create_zone(data: ZoneIn, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    _require_zone_manager(user)
    slug = data.slug or _slug(data.name)
    if db.query(Zone).filter_by(slug=slug).first():
        raise HTTPException(status_code=400, detail=f"Zone slug '{slug}' already exists")
    z = Zone(name=data.name, slug=slug, type=data.type, city=data.city,
             area=data.area, latitude=data.latitude, longitude=data.longitude,
             pickup_points=json.dumps(data.pickup_points) if data.pickup_points is not None else None,
             operating_rules=json.dumps(data.operating_rules) if data.operating_rules is not None else None,
             banner_image_url=data.banner_image_url,
             is_active=data.is_active)
    db.add(z)
    db.commit()
    db.refresh(z)
    return _zone_out(z, db)


@router.patch("/zones/{zid}")
def update_zone(zid: str, data: ZoneUpdate, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    _require_zone_manager(user)
    z = db.get(Zone, zid)
    if not z:
        raise HTTPException(status_code=404, detail="Zone not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        if k in ("pickup_points", "operating_rules"):
            setattr(z, k, json.dumps(v) if v is not None else None)
        else:
            setattr(z, k, v)
    db.commit()
    db.refresh(z)
    return _zone_out(z, db)


@router.get("/zones/{zid}/offers")
def zone_offers(zid: str, db: Session = Depends(get_db)):
    """Zone-specific offers/promotions (offers whose zone_ids include this zone)."""
    from app.services.offers import _json_ids, offer_is_live, offer_out
    z = db.get(Zone, zid)
    if not z:
        raise HTTPException(status_code=404, detail="Zone not found")
    from app.models import Offer
    out = []
    for o in db.query(Offer).filter_by(is_active=True).all():
        if zid in _json_ids(o.zone_ids) and offer_is_live(o):
            out.append(offer_out(o))
    return out


# ---------- Phase 3: structured pickup points ----------

@router.get("/zones/{zid}/pickup-points")
def list_pickup_points(zid: str, db: Session = Depends(get_db)):
    z = db.get(Zone, zid)
    if not z:
        raise HTTPException(status_code=404, detail="Zone not found")
    rows = (db.query(ZonePickupPoint).filter_by(zone_id=zid)
            .order_by(ZonePickupPoint.sort_order, ZonePickupPoint.id).all())
    return [_pickup_point_out(p) for p in rows]


@router.post("/zones/{zid}/pickup-points", status_code=201)
def create_pickup_point(zid: str, data: ZonePickupPointIn,
                        user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    _require_zone_manager(user)
    z = db.get(Zone, zid)
    if not z:
        raise HTTPException(status_code=404, detail="Zone not found")
    p = ZonePickupPoint(zone_id=zid, **data.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    return _pickup_point_out(p)


@router.patch("/zones/{zid}/pickup-points/{pid}")
def update_pickup_point(zid: str, pid: str, data: ZonePickupPointUpdate,
                        user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    _require_zone_manager(user)
    p = db.get(ZonePickupPoint, pid)
    if not p or p.zone_id != zid:
        raise HTTPException(status_code=404, detail="Pickup point not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return _pickup_point_out(p)


@router.delete("/zones/{zid}/pickup-points/{pid}")
def delete_pickup_point(zid: str, pid: str, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    _require_zone_manager(user)
    p = db.get(ZonePickupPoint, pid)
    if not p or p.zone_id != zid:
        raise HTTPException(status_code=404, detail="Pickup point not found")
    db.delete(p)
    db.commit()
    return {"deleted": True, "id": pid}


@router.post("/zones/{zid}/restaurants/{rid}", status_code=201)
def map_restaurant_to_zone(zid: str, rid: int, user: User = Depends(get_current_user),
                           db: Session = Depends(get_db)):
    _require_zone_manager(user)
    z = db.get(Zone, zid)
    r = db.get(Restaurant, rid)
    if not z or not r:
        raise HTTPException(status_code=404, detail="Zone or restaurant not found")
    existing = db.query(RestaurantZone).filter_by(zone_id=zid, restaurant_id=rid).first()
    if existing:
        return {"mapped": True, "zone_id": zid, "restaurant_id": rid}
    db.add(RestaurantZone(zone_id=zid, restaurant_id=rid))
    db.commit()
    return {"mapped": True, "zone_id": zid, "restaurant_id": rid}


@router.delete("/zones/{zid}/restaurants/{rid}")
def unmap_restaurant_from_zone(zid: str, rid: int, user: User = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    _require_zone_manager(user)
    row = db.query(RestaurantZone).filter_by(zone_id=zid, restaurant_id=rid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Restaurant is not in this zone")
    db.delete(row)
    db.commit()
    return {"removed": True, "zone_id": zid, "restaurant_id": rid}


@router.get("/zones/{zid}/restaurants")
def restaurants_in_zone(zid: str, db: Session = Depends(get_db)):
    z = db.get(Zone, zid)
    if not z:
        raise HTTPException(status_code=404, detail="Zone not found")
    ids = [rz.restaurant_id for rz in
           db.query(RestaurantZone).filter_by(zone_id=zid).all()]
    restaurants = db.query(Restaurant).filter(Restaurant.id.in_(ids)).all() if ids else []
    from app.serializers import restaurant_out
    return [restaurant_out(r) for r in restaurants]


# ---------- Kitchen capacity + prep-time rules (restaurant scope) ----------
def _capacity_out(c: KitchenCapacity | None, rid: int) -> dict:
    return {"restaurant_id": rid,
            "max_concurrent_orders": c.max_concurrent_orders if c else 10,
            "max_orders_per_15min": c.max_orders_per_15min if c else 5,
            "staff_count": c.staff_count if c else 2,
            "counter_count": c.counter_count if c else 1,
            "busy_mode": c.busy_mode if c else False,
            "ordering_paused": c.ordering_paused if c else False,
            "throughput_prep_minutes_per_staff_15min":
                c.throughput_prep_minutes_per_staff_15min if c else 30,
            "busy_reason": c.busy_reason if c else None,
            "pause_message": c.pause_message if c else None}


@router.get("/restaurants/{rid}/kitchen-capacity")
def get_kitchen_capacity(rid: int, user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    """Kitchen capacity + counter count. Readable by any logged-in user:
    the mobile checkout shows the pickup counter from it. Writes stay
    restaurant-scoped (PUT below)."""
    if not db.get(Restaurant, rid):
        raise HTTPException(status_code=404, detail="Restaurant not found")
    return _capacity_out(db.query(KitchenCapacity).filter_by(restaurant_id=rid).first(), rid)


@router.put("/restaurants/{rid}/kitchen-capacity")
def put_kitchen_capacity(rid: int, data: KitchenCapacityIn,
                         user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    c = db.query(KitchenCapacity).filter_by(restaurant_id=rid).first()
    if not c:
        c = KitchenCapacity(restaurant_id=rid)
        db.add(c)
    for k, v in data.model_dump().items():
        setattr(c, k, v)
    # Busy mode on the restaurant row stays in sync with capacity.
    r = db.get(Restaurant, rid)
    if r:
        r.busy_mode = data.busy_mode
    db.commit()
    db.refresh(c)
    return _capacity_out(c, rid)


@router.get("/restaurants/{rid}/kitchen-capacity/live")
def get_live_kitchen_capacity(rid: int, buckets: int = 8,
                              user: User = Depends(get_current_user),
                              db: Session = Depends(get_db)):
    """Phase 3 live capacity view for the restaurant dashboard: current
    load per 15-min bucket, queue, busy-mode toggle state + reason, pause
    message. Restaurant-scoped."""
    require_restaurant_access(rid, user, db)
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    from app.services import capacity as _cap
    return _cap.live_capacity(db, r, buckets=max(1, min(buckets, 24)))


@router.get("/restaurants/{rid}/prep-time-rules")
def list_prep_rules(rid: int, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    return [{"id": p.id, "restaurant_id": p.restaurant_id, "menu_item_id": p.menu_item_id,
             "category": p.category, "base_prep_minutes": p.base_prep_minutes}
            for p in db.query(PrepTimeRule).filter_by(restaurant_id=rid).all()]


@router.post("/restaurants/{rid}/prep-time-rules", status_code=201)
def create_prep_rule(rid: int, data: PrepTimeRuleIn,
                     user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    p = PrepTimeRule(restaurant_id=rid, **data.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    return {"id": p.id, "restaurant_id": rid, "menu_item_id": p.menu_item_id,
            "category": p.category, "base_prep_minutes": p.base_prep_minutes}


@router.delete("/prep-time-rules/{pid}")
def delete_prep_rule(pid: int, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    p = db.get(PrepTimeRule, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Prep-time rule not found")
    require_restaurant_access(p.restaurant_id, user, db)
    db.delete(p)
    db.commit()
    return {"deleted": True, "id": pid}
