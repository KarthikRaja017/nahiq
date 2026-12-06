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


# ---------- Platform promotions (Phase 2, Super Admin only) ----------
# NahiQ-funded coupons/offers (funding_source=nahiq_funded) — these
# appear to customers as NahiQ promotions, distinct from restaurant offers.

@router.get("/promotions")
def list_platform_promotions(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    from app.models import Coupon, CouponRedemption, Offer
    from app.services.coupons import funding_split
    coupons = [{"kind": "coupon", "id": c.id, "code": c.code, "restaurant_id": c.restaurant_id,
                "discount_type": c.discount_type, "discount_value": c.discount_value,
                "min_order_paise": c.min_order_paise, "used_count": c.used_count,
                "max_uses": c.max_uses, "is_active": c.is_active,
                "funding_source": c.funding_source,
                "valid_until": c.valid_until.isoformat() if c.valid_until else None}
               for c in db.query(Coupon).filter(Coupon.restaurant_id.is_(None)).order_by(Coupon.id.desc()).all()]
    offers = [{"kind": "offer", "id": o.id, "name": o.name, "restaurant_id": o.restaurant_id,
               "discount_type": o.discount_type, "discount_value": o.discount_value,
               "min_order_paise": o.min_order_paise, "is_active": o.is_active,
               "funding_source": o.funding_source,
               "valid_until": o.valid_until.isoformat() if o.valid_until else None}
              for o in db.query(Offer).filter(Offer.restaurant_id.is_(None)).order_by(Offer.id.desc()).all()]
    return {"platform_coupons": coupons, "platform_offers": offers,
            "funding_split": funding_split(db)}


@router.post("/promotions/coupon", status_code=201)
def create_platform_coupon(data: dict, user=Depends(require_super_admin),
                           db: Session = Depends(get_db)):
    """Create a NahiQ-funded platform coupon (visible to customers as a
    NahiQ promotion). Restaurant-funded coupons cannot be created here."""
    import json as _json
    from app.models import Coupon
    from app.schemas import CouponCreate
    payload = dict(data)
    payload["restaurant_id"] = None
    payload["funding_source"] = "nahiq_funded"
    parsed = CouponCreate(**payload)
    code = parsed.code.strip().upper()
    if db.query(Coupon).filter_by(code=code, restaurant_id=None).first():
        raise HTTPException(status_code=400, detail=f"Coupon '{code}' already exists platform-wide")
    coupon = Coupon(code=code, restaurant_id=None, discount_type=parsed.discount_type,
                    discount_value=parsed.discount_value, min_order_paise=parsed.min_order_paise,
                    max_uses=parsed.max_uses, valid_from=parsed.valid_from,
                    valid_until=parsed.valid_until, funding_source="nahiq_funded",
                    image_url=parsed.image_url, max_discount_paise=parsed.max_discount_paise,
                    first_order_only=parsed.first_order_only,
                    per_customer_limit=parsed.per_customer_limit,
                    product_ids=_json.dumps([str(v) for v in parsed.product_ids]) if parsed.product_ids else None,
                    category_ids=_json.dumps([str(v) for v in parsed.category_ids]) if parsed.category_ids else None,
                    outlet_ids=_json.dumps([str(v) for v in parsed.outlet_ids]) if parsed.outlet_ids else None,
                    zone_ids=_json.dumps([str(v) for v in parsed.zone_ids]) if parsed.zone_ids else None,
                    created_by=user.id)
    db.add(coupon)
    log_audit(db, user.id, "promotion.coupon_create", "coupon", None,
              {"code": code, "funding_source": "nahiq_funded"})
    db.commit()
    db.refresh(coupon)
    return {"id": coupon.id, "code": coupon.code, "funding_source": coupon.funding_source,
            "discount_type": coupon.discount_type, "discount_value": coupon.discount_value,
            "is_active": coupon.is_active}


@router.post("/promotions/offer", status_code=201)
def create_platform_offer(data: dict, user=Depends(require_super_admin),
                          db: Session = Depends(get_db)):
    """Create a NahiQ-funded platform offer (visible as a NahiQ promotion)."""
    import json as _json
    from app.models import Offer
    from app.schemas import OfferCreate
    payload = dict(data)
    payload["restaurant_id"] = None
    payload["funding_source"] = "nahiq_funded"
    parsed = OfferCreate(**payload)
    offer = Offer(restaurant_id=None, name=parsed.name, description=parsed.description,
                  discount_type=parsed.discount_type, discount_value=parsed.discount_value,
                  min_order_paise=parsed.min_order_paise,
                  max_discount_paise=parsed.max_discount_paise,
                  buy_quantity=parsed.buy_quantity, free_quantity=parsed.free_quantity,
                  free_item_id=parsed.free_item_id,
                  product_ids=_json.dumps([str(v) for v in parsed.product_ids]) if parsed.product_ids else None,
                  category_ids=_json.dumps([str(v) for v in parsed.category_ids]) if parsed.category_ids else None,
                  outlet_ids=_json.dumps([str(v) for v in parsed.outlet_ids]) if parsed.outlet_ids else None,
                  zone_ids=_json.dumps([str(v) for v in parsed.zone_ids]) if parsed.zone_ids else None,
                  customer_eligibility=parsed.customer_eligibility,
                  valid_from=parsed.valid_from, valid_until=parsed.valid_until,
                  funding_source="nahiq_funded", image_url=parsed.image_url,
                  created_by=user.id)
    db.add(offer)
    log_audit(db, user.id, "promotion.offer_create", "offer", None,
              {"name": parsed.name, "funding_source": "nahiq_funded"})
    db.commit()
    db.refresh(offer)
    return {"id": offer.id, "name": offer.name, "funding_source": offer.funding_source,
            "discount_type": offer.discount_type, "is_active": offer.is_active}


# ---------- Customer management (Phase 2) ----------

@router.get("/customers")
def list_customers_admin(user=Depends(require_staff), db: Session = Depends(get_db)):
    """Real customer list (replaces the old order-derived page): every
    customer with order count, total spend and last order. Scoped staff
    see only customers who ordered in their scope."""
    from app.models import CouponRedemption, Order
    orders_q = _scoped_orders(db, user)
    customer_ids = sorted({o.user_id for o in orders_q.with_entities(Order.user_id).all()})
    out = []
    for uid in customer_ids:
        u = db.get(User, uid)
        if not u:
            continue
        cust_orders = orders_q.filter(Order.user_id == uid)
        total = cust_orders.count()
        spend = int(cust_orders.filter(Order.payment_status == "PAID")
                    .with_entities(func.coalesce(func.sum(Order.total_paise), 0)).scalar() or 0)
        last = cust_orders.order_by(Order.id.desc()).first()
        out.append({"id": u.id, "email": u.email, "phone": u.phone,
                    "full_name": u.full_name, "is_active": u.is_active,
                    "orders": total, "total_spend_paise": spend,
                    "last_order_at": last.created_at.isoformat() if last and last.created_at else None,
                    "redemptions": db.query(CouponRedemption)
                    .filter_by(user_id=uid, status="applied").count()})
    return out


@router.get("/customers/{uid}")
def customer_detail(uid: int, user=Depends(require_staff), db: Session = Depends(get_db)):
    """Customer detail: orders, favourites, redemptions, reviews and
    complaints (support tickets). Scoped: the customer must have ordered
    in the caller's scope (Super Admin sees everyone)."""
    from app.models import (CouponRedemption, CustomerFavourite,
                            CustomerFavouriteItem, MenuItem, Order, Review,
                            SupportTicket)
    from app.serializers import order_out
    target = db.get(User, uid)
    if not target:
        raise HTTPException(status_code=404, detail="Customer not found")
    orders_q = _scoped_orders(db, user).filter(Order.user_id == uid)
    if user.role != "super_admin" and orders_q.count() == 0:
        raise HTTPException(status_code=403, detail="Customer is outside your scope")
    orders = orders_q.order_by(Order.id.desc()).all()
    fav_restaurants = []
    for fav in db.query(CustomerFavourite).filter_by(user_id=uid).all():
        r = db.get(Restaurant, fav.restaurant_id)
        if r:
            fav_restaurants.append({"restaurant_id": r.id, "name": r.name,
                                    "image_url": r.image_url})
    fav_items = []
    for fav in db.query(CustomerFavouriteItem).filter_by(user_id=uid).all():
        item = db.get(MenuItem, fav.menu_item_id)
        if item:
            fav_items.append({"menu_item_id": item.id, "name": item.name,
                              "price_paise": item.price_paise,
                              "image_url": item.image_url,
                              "restaurant_id": item.restaurant_id})
    redemptions = [{"id": r.id, "coupon_id": r.coupon_id, "offer_id": r.offer_id,
                    "order_id": r.order_id, "discount_paise": r.discount_paise,
                    "funding_source": r.funding_source, "status": r.status,
                    "created_at": r.created_at.isoformat() if r.created_at else None}
                   for r in db.query(CouponRedemption).filter_by(user_id=uid)
                   .order_by(CouponRedemption.id.desc()).all()]
    reviews = [{"id": r.id, "order_id": r.order_id, "restaurant_id": r.restaurant_id,
                "rating": r.rating, "comment": r.comment, "is_hidden": r.is_hidden,
                "is_flagged": r.is_flagged,
                "created_at": r.created_at.isoformat() if r.created_at else None}
               for r in db.query(Review).filter_by(user_id=uid)
               .order_by(Review.id.desc()).all()]
    complaints = [{"id": t.id, "subject": t.subject, "message": t.message,
                   "category": t.category, "status": t.status, "order_id": t.order_id,
                   "created_at": t.created_at.isoformat() if t.created_at else None}
                  for t in db.query(SupportTicket).filter_by(user_id=uid)
                  .order_by(SupportTicket.id.desc()).all()]
    return {"id": target.id, "email": target.email, "phone": target.phone,
            "full_name": target.full_name, "role": target.role,
            "is_active": target.is_active,
            "orders": [order_out(o) for o in orders],
            "favourite_restaurants": fav_restaurants,
            "favourite_items": fav_items,
            "redemptions": redemptions, "reviews": reviews,
            "complaints": complaints}


# ---------- Refunds (Phase 2) ----------

@router.get("/refunds")
def list_refunds(user=Depends(require_staff), db: Session = Depends(get_db)):
    """Refund list with audit trail. Refunds are never auto-issued: a
    refund row is COMPLETED only for simulated payments or after a
    verified gateway / manual-verification record (see
    routers/payments.py — unconfigured live providers stay PENDING)."""
    from app.models import Order, Refund
    orders_q = _scoped_orders(db, user)
    visible_order_ids = {o.id for o in orders_q.with_entities(Order.id).all()}
    rows = (db.query(Refund).order_by(Refund.id.desc()).all()
            if user.role == "super_admin" else
            db.query(Refund).filter(Refund.order_id.in_(visible_order_ids))
            .order_by(Refund.id.desc()).all())
    out = []
    for r in rows:
        order = db.get(Order, r.order_id)
        out.append({"id": r.id, "order_id": r.order_id,
                    "restaurant_id": order.restaurant_id if order else None,
                    "amount_paise": r.amount_paise, "reason": r.reason,
                    "status": r.status, "initiated_by": r.initiated_by,
                    "provider_refund_id": r.provider_refund_id,
                    "created_at": r.created_at.isoformat() if r.created_at else None})
    return out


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
