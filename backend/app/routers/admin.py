"""Admin — scoped overview, audit logs, staff & roles, cities, KAM mappings.

Scope rules (clarified 2026-12-05):
- Super Admin: everything, platform-wide. ONLY role that can create/manage
  City Managers, KAMs and platform settings, and assign KAM mappings.
- City Manager: only their city's restaurants / orders / users.
- KAM: only restaurants mapped to them.
- Shop Owner / Customer: 403 on every /admin endpoint (they use
  apps/restaurant and the mobile app respectively).
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (can_access_restaurant, get_current_user, log_audit,
                           require_city_access, require_staff, require_super_admin,
                           scope_summary, visible_restaurant_ids)
from app.core.security import hash_password
from app.models import (AuditLog, City, KAMRestaurantMapping, Order, PlatformSetting,
                        PromotionAddon, Restaurant, Subscription, SubscriptionPlan, User)
from app.schemas import CityCreate, CityOut, KAMMappingCreate, StaffCreate
from app.serializers import city_out, kam_mapping_out, restaurant_out, user_out
from app.services.compliance import fssai_status as _fssai_status, today as _today

router = APIRouter(prefix="/admin", tags=["admin"])


def _scoped_orders(db: Session, user: User):
    """Order query limited to what the caller may see (None = unrestricted)."""
    query = db.query(Order).filter(Order.deleted_at.is_(None))
    visible = visible_restaurant_ids(db, user)
    if visible is None:
        return query
    if not visible:
        return query.filter(False)
    return query.filter(Order.restaurant_id.in_(visible))


def _scoped_restaurants(db: Session, user: User):
    query = db.query(Restaurant).filter(Restaurant.deleted_at.is_(None))
    visible = visible_restaurant_ids(db, user)
    if visible is None:
        return query
    if not visible:
        return query.filter(False)
    return query.filter(Restaurant.id.in_(visible))


@router.get("/my-scope")
def my_scope(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """What the admin shell shows for the logged-in user (role, city, restaurants)."""
    return scope_summary(db, user)


@router.get("/overview")
def overview(user=Depends(require_staff), db: Session = Depends(get_db)):
    orders = _scoped_orders(db, user)
    restaurants = _scoped_restaurants(db, user)
    revenue = orders.filter(Order.payment_status == "PAID").with_entities(
        func.coalesce(func.sum(Order.total_paise), 0)).scalar()
    return {"scope": scope_summary(db, user),
            "users": db.query(func.count(User.id)).scalar() if user.role == "super_admin" else None,
            "restaurants": restaurants.count(),
            "pending_restaurants": restaurants.filter_by(is_verified=False).count(),
            "orders": orders.count(),
            "revenue_paise": int(revenue or 0)}


@router.get("/audit-logs")
def audit_logs(limit: int = 100, user=Depends(require_super_admin), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()
    return [{"id": r.id, "actor_id": r.actor_id, "action": r.action, "entity_type": r.entity_type,
             "entity_id": r.entity_id, "details": r.details,
             "created_at": r.created_at.isoformat() if r.created_at else None} for r in rows]


@router.get("/restaurants/pending")
def pending_restaurants(user=Depends(require_staff), db: Session = Depends(get_db)):
    return [restaurant_out(r) for r in _scoped_restaurants(db, user).filter_by(is_verified=False).all()]


@router.get("/restaurants")
def list_restaurants_admin(city_id: int | None = None, verification_status: str | None = None,
                           fssai_status: str | None = None, is_active: bool | None = None,
                           plan: str | None = None, area: str | None = None,
                           user=Depends(require_staff), db: Session = Depends(get_db)):
    """All-restaurants view (Super Admin / City Manager / KAM, scoped).
    Filters: city_id, verification_status (pending|approved|rejected|
    suspended_fssai_expired), fssai_status (valid|expiring_soon|expired),
    is_active, plan (subscription plan name), area."""
    query = _scoped_restaurants(db, user)
    if city_id is not None:
        query = query.filter(Restaurant.city_id == city_id)
    if verification_status:
        query = query.filter(Restaurant.verification_status == verification_status)
    if is_active is not None:
        query = query.filter(Restaurant.is_active.is_(is_active))
    if area:
        query = query.filter(Restaurant.area.ilike(f"%{area}%"))
    if plan:
        subq = (db.query(Subscription.restaurant_id)
                .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
                .filter(SubscriptionPlan.name == plan))
        query = query.filter(Restaurant.id.in_(subq))
    rows = query.order_by(Restaurant.id).all()
    if fssai_status:
        rows = [r for r in rows if _fssai_status(r) == fssai_status]
    out = []
    for r in rows:
        d = restaurant_out(r)
        d["fssai_status"] = _fssai_status(r)
        sub = (db.query(SubscriptionPlan.name)
               .join(Subscription, Subscription.plan_id == SubscriptionPlan.id)
               .filter(Subscription.restaurant_id == r.id)
               .order_by(Subscription.id.desc()).first())
        d["subscription_plan"] = sub[0] if sub else None
        out.append(d)
    return out


@router.patch("/restaurants/{rid}/active")
def set_restaurant_active(rid: int, data: dict, user=Depends(require_staff),
                          db: Session = Depends(get_db)):
    """Activate / suspend a restaurant (quick action). Super Admin anywhere,
    City Manager only in their own city, KAM only for mapped restaurants."""
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    if not can_access_restaurant(db, user, rid):
        raise HTTPException(status_code=403, detail="Not allowed to access this restaurant")
    active = bool(data.get("is_active"))
    if active and r.fssai_valid_until and r.fssai_valid_until < _today():
        raise HTTPException(status_code=422,
                            detail="Cannot activate a restaurant with an expired FSSAI licence — renew it first")
    r.is_active = active
    log_audit(db, user.id, "restaurant.active" if active else "restaurant.suspend",
              "restaurant", rid, {"is_active": active})
    db.commit()
    db.refresh(r)
    return restaurant_out(r)


@router.get("/my-restaurants")
def my_restaurants(user=Depends(require_staff), db: Session = Depends(get_db)):
    """Restaurants in the caller's scope — drives the admin-app lists."""
    return [restaurant_out(r) for r in _scoped_restaurants(db, user).order_by(Restaurant.id).all()]


# ---------- Promotions add-ons (Phase 2, behind the addons_enabled flag) ----------

@router.get("/addons")
def list_addons(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    rows = db.query(PromotionAddon).order_by(PromotionAddon.id.desc()).all()
    return [{"id": a.id, "restaurant_id": a.restaurant_id, "addon_type": a.addon_type,
             "duration_days": a.duration_days, "price_paise": a.price_paise,
             "starts_at": a.starts_at.isoformat() if a.starts_at else None,
             "ends_at": a.ends_at.isoformat() if a.ends_at else None,
             "is_active": a.is_active, "sponsored_badge": a.sponsored_badge} for a in rows]


@router.post("/addons", status_code=201)
def create_addon(data: dict, user=Depends(require_super_admin), db: Session = Depends(get_db)):
    """Create a featured/zone/sponsored add-on. Blocked while the
    ``addons_enabled`` platform setting is false (default)."""
    flag = db.query(PlatformSetting).filter_by(key="addons_enabled").first()
    if not flag or (flag.value or "").strip().lower() not in ("true", "1", "yes"):
        raise HTTPException(status_code=403,
                            detail="Promotions add-ons are disabled (addons_enabled flag is off)")
    if data.get("addon_type") not in ("featured", "zone", "sponsored"):
        raise HTTPException(status_code=400, detail="addon_type must be featured, zone or sponsored")
    addon = PromotionAddon(restaurant_id=data["restaurant_id"], addon_type=data["addon_type"],
                           duration_days=int(data["duration_days"]),
                           price_paise=int(data.get("price_paise", 0)),
                           sponsored_badge=bool(data.get("sponsored_badge", False)))
    db.add(addon)
    db.commit()
    db.refresh(addon)
    return {"id": addon.id, "restaurant_id": addon.restaurant_id,
            "addon_type": addon.addon_type, "duration_days": addon.duration_days,
            "price_paise": addon.price_paise, "is_active": addon.is_active,
            "sponsored_badge": addon.sponsored_badge}


# ---------- Cities (Super Admin only) ----------

@router.get("/cities", response_model=list[CityOut])
def list_cities(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    return db.query(City).order_by(City.id).all()


@router.post("/cities", response_model=CityOut, status_code=201)
def create_city(data: CityCreate, user=Depends(require_super_admin), db: Session = Depends(get_db)):
    if db.query(City).filter(func.lower(City.name) == data.name.lower()).first():
        raise HTTPException(status_code=400, detail="City already exists")
    city = City(name=data.name.strip(), state=data.state)
    db.add(city)
    log_audit(db, user.id, "city.create", "city", None, {"name": city.name})
    db.commit()
    db.refresh(city)
    return city


@router.get("/cities/{city_id}", response_model=CityOut)
def get_city(city_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_city_access(db, user, city_id)
    city = db.get(City, city_id)
    if not city:
        raise HTTPException(status_code=404, detail="City not found")
    return city


# ---------- Staff & roles (Super Admin only) ----------

@router.get("/staff")
def list_staff(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    staff = (db.query(User).filter(User.role.in_(["super_admin", "city_manager", "key_account_manager"]))
             .order_by(User.id).all())
    out = []
    for u in staff:
        d = user_out(u)
        city = db.get(City, u.city_id) if u.city_id else None
        d["city_name"] = city.name if city else None
        if u.role == "key_account_manager":
            d["restaurant_ids"] = sorted(visible_restaurant_ids(db, u) or set())
        out.append(d)
    return out


@router.post("/staff", status_code=201)
def create_staff(data: StaffCreate, user=Depends(require_super_admin), db: Session = Depends(get_db)):
    """Only a Super Admin creates City Managers, KAMs and other Super Admins."""
    if data.role == "city_manager" and not data.city_id:
        raise HTTPException(status_code=400, detail="city_id is required for a City Manager")
    if data.role == "city_manager" and not db.get(City, data.city_id):
        raise HTTPException(status_code=400, detail="City not found")
    if db.query(User).filter_by(email=data.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if data.phone and db.query(User).filter_by(phone=data.phone).first():
        raise HTTPException(status_code=400, detail="Phone already registered")
    staff = User(email=data.email, phone=data.phone, password_hash=hash_password(data.password),
                 full_name=data.full_name, role=data.role, city_id=data.city_id, is_verified=True)
    db.add(staff)
    log_audit(db, user.id, "staff.create", "user", None,
              {"email": staff.email, "role": staff.role, "city_id": staff.city_id})
    db.commit()
    db.refresh(staff)
    return user_out(staff)


# ---------- KAM ↔ restaurant mappings (Super Admin only) ----------

@router.get("/kam-mappings")
def list_kam_mappings(kam_user_id: int | None = None, restaurant_id: int | None = None,
                      user=Depends(require_super_admin), db: Session = Depends(get_db)):
    query = db.query(KAMRestaurantMapping).filter_by(is_active=True)
    if kam_user_id:
        query = query.filter_by(kam_user_id=kam_user_id)
    if restaurant_id:
        query = query.filter_by(restaurant_id=restaurant_id)
    return [kam_mapping_out(m) for m in query.order_by(KAMRestaurantMapping.id).all()]


@router.post("/kam-mappings", status_code=201)
def create_kam_mapping(data: KAMMappingCreate, user=Depends(require_super_admin),
                       db: Session = Depends(get_db)):
    kam = db.get(User, data.kam_user_id)
    if not kam or kam.role != "key_account_manager":
        raise HTTPException(status_code=400, detail="kam_user_id must be a Key Account Manager")
    rest = db.get(Restaurant, data.restaurant_id)
    if not rest:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    existing = (db.query(KAMRestaurantMapping)
                .filter_by(kam_user_id=data.kam_user_id, restaurant_id=data.restaurant_id).first())
    if existing:
        if existing.is_active:
            raise HTTPException(status_code=400, detail="Mapping already exists")
        existing.is_active = True
        existing.assigned_by = user.id
        db.commit()
        db.refresh(existing)
        return kam_mapping_out(existing)
    mapping = KAMRestaurantMapping(kam_user_id=data.kam_user_id, restaurant_id=data.restaurant_id,
                                  assigned_by=user.id)
    db.add(mapping)
    log_audit(db, user.id, "kam.map", "restaurant", data.restaurant_id,
              {"kam_user_id": data.kam_user_id})
    db.commit()
    db.refresh(mapping)
    return kam_mapping_out(mapping)


@router.delete("/kam-mappings/{mapping_id}")
def remove_kam_mapping(mapping_id: int, user=Depends(require_super_admin),
                       db: Session = Depends(get_db)):
    mapping = db.get(KAMRestaurantMapping, mapping_id)
    if not mapping:
        raise HTTPException(status_code=404, detail="Mapping not found")
    mapping.is_active = False
    log_audit(db, user.id, "kam.unmap", "restaurant", mapping.restaurant_id,
              {"kam_user_id": mapping.kam_user_id})
    db.commit()
    return {"removed": True, "id": mapping_id}
