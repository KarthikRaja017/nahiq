"""Restaurants (public read) + menu items (scoped) + verification.

Who can onboard a restaurant: Super Admin, City Manager (only in their own
city), Key Account Manager (the restaurant is then auto-mapped to that
KAM), or a Shop Owner self-registering (always pending verification).
Verification: Super Admin anywhere, City Manager only inside their own
city, KAM only for mapped restaurants they did not onboard themselves
(a KAM cannot approve their own onboarding). Public discovery lists only
verified + active restaurants with a valid, non-expired FSSAI licence.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import CURRENT_TERMS_VERSION
from app.core.database import get_db
from app.core.deps import (can_access_restaurant, forbid_limited_restaurant_staff,
                           get_current_user, is_restaurant_member,
                           kam_mapped_ids, log_audit, require_restaurant_access, utcnow)
from app.models import (City, ImageAsset, ItemAddon, ItemCustomisationGroup, ItemVariant,
                        KAMRestaurantMapping, MenuCategory, MenuItem, Restaurant,
                        RestaurantHour, RestaurantOutlet, RestaurantUser, SlotCapacity,
                        User)
from app.schemas import (AddonCreate, AddonUpdate, AvailabilityPatch,
                         CustomisationGroupCreate, CustomisationGroupUpdate,
                         FssaiRenewalIn, MenuCategoryCreate, MenuCategoryUpdate,
                         MenuItemCreate, MenuItemUpdate, OutletCreate,
                         RestaurantCreate, RestaurantHoursPut,
                         RestaurantStaffAddIn, RestaurantStaffInviteIn,
                         RestaurantStaffUpdate, RestaurantUpdate, RestaurantVerifyIn,
                         VariantCreate, VariantUpdate)
from app.serializers import menu_item_out, restaurant_out
from app.services import geo_service
from app.services import billing as billing_service
from app.services.billing import maybe_assign_founding
from app.services.compliance import fssai_expired, publicly_visible, today as _today


def _public_query(db: Session):
    """Public discovery: verified + active + not deleted + FSSAI valid."""
    return (db.query(Restaurant)
            .filter(Restaurant.deleted_at.is_(None),
                    Restaurant.is_verified.is_(True),
                    Restaurant.is_active.is_(True),
                    Restaurant.fssai_valid_until.isnot(None),
                    Restaurant.fssai_valid_until >= _today()))


def _with_open_state(db: Session, r: Restaurant) -> dict:
    """Attach the derived fields the mobile app already expects
    (is_open / accepts_orders / cuisines / cover_url / avg_pickup_minutes)."""
    from datetime import datetime as _dt
    from app.models import PromotionAddon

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
    from app.models import MenuItem as _MenuItem
    cheapest = (db.query(_MenuItem.price_paise)
                .filter_by(restaurant_id=r.id, is_available=True)
                .order_by(_MenuItem.price_paise).first())
    logo_asset = (db.query(ImageAsset)
                  .filter_by(owner_type="restaurant", owner_id=str(r.id), kind="logo")
                  .order_by(ImageAsset.id.desc())
                  .first())
    d = restaurant_out(r)
    d.update({
        "is_open": open_now,
        "accepts_orders": bool(r.accepts_orders and r.is_verified and r.is_active
                               and open_now and not fssai_expired(r)),
        "cuisines": [c.strip() for c in (r.cuisine_type or "").split(",") if c.strip()],
        "cover_url": r.image_url,
        "logo_url": logo_asset.url if logo_asset and logo_asset.is_public else None,
        "avg_pickup_minutes": r.avg_prep_time_minutes,
        # Cheapest available dish — drives the "Price: low to high" sort.
        "min_price_paise": cheapest[0] if cheapest else None,
        "sponsored": sponsored,
    })
    return d

router = APIRouter(tags=["restaurants"])


@router.get("/restaurants")
def list_restaurants(city: str | None = None, cuisine: str | None = None, q: str | None = None,
                     zone_id: str | None = None, db: Session = Depends(get_db)):
    query = _public_query(db)
    if city:
        query = query.filter(Restaurant.city.ilike(f"%{city}%"))
    if cuisine:
        query = query.filter(Restaurant.cuisine_type.ilike(f"%{cuisine}%"))
    if q:
        query = query.filter((Restaurant.name.ilike(f"%{q}%")) | (Restaurant.cuisine_type.ilike(f"%{q}%")) | (Restaurant.area.ilike(f"%{q}%")))
    if zone_id:
        from app.models import RestaurantZone
        ids = [rz.restaurant_id for rz in
               db.query(RestaurantZone).filter_by(zone_id=zone_id).all()]
        query = query.filter(Restaurant.id.in_(ids)) if ids else query.filter(False)
    return [_with_open_state(db, r) for r in query.order_by(Restaurant.id).all()]


@router.get("/restaurants/{rid}/ready-time")
def restaurant_ready_time(rid: int, items: str | None = None,
                          scheduled_at: str | None = None,
                          db: Session = Depends(get_db)):
    """Phase 1 Smart Ready-Time estimate for one restaurant (see
    routers/pickup.py for the full description)."""
    import json as _json
    from datetime import datetime as _dt, timezone as _tz

    from app.services import ready_time as _rt

    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    parsed_items: list[dict] = []
    if items:
        try:
            parsed_items = _json.loads(items)
        except ValueError:
            raise HTTPException(status_code=400, detail="items must be a JSON list")
    sched = None
    if scheduled_at:
        try:
            sched = _dt.fromisoformat(scheduled_at)
        except ValueError:
            raise HTTPException(status_code=400, detail="scheduled_at must be ISO 8601")
        if sched.tzinfo is None:
            sched = sched.replace(tzinfo=_tz.utc)
    return _rt.estimate_ready_time(db, r, parsed_items, sched)


@router.get("/restaurants/{rid}")
def get_restaurant(rid: int, db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    # Hidden restaurants (unverified / inactive / deleted / FSSAI expired or
    # missing) are indistinguishable from missing ones to the public.
    if not r or not publicly_visible(r):
        raise HTTPException(status_code=404, detail="Restaurant not found")
    items = db.query(MenuItem).filter_by(restaurant_id=rid).filter(MenuItem.deleted_at.is_(None)).all()
    hours = db.query(RestaurantHour).filter_by(restaurant_id=rid).all()
    outlets = db.query(RestaurantOutlet).filter_by(restaurant_id=rid).all()
    d = restaurant_out(r, menu_items=items, hours=hours, outlets=outlets)
    # Phase 4 (Scale): per-outlet hours + price overrides so the customer
    # app can show each outlet's own hours/capacity and prices.
    from app.models import OutletHour as _OutletHour, OutletItemOverride as _Override
    for o in d.get("outlets", []):
        o["hours"] = [{"day_of_week": h.day_of_week, "open_time": h.open_time,
                       "close_time": h.close_time, "is_closed": h.is_closed}
                      for h in db.query(_OutletHour).filter_by(outlet_id=o["id"]).order_by(_OutletHour.day_of_week).all()]
        o["price_overrides"] = [{"menu_item_id": ov.menu_item_id, "price_paise": ov.price_paise,
                                 "is_available": ov.is_available}
                                for ov in db.query(_Override).filter_by(outlet_id=o["id"]).all()]
    d.update(_with_open_state(db, r))
    return d


@router.patch("/restaurants/{rid}")
def update_restaurant(rid: int, data: RestaurantUpdate, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """Update restaurant cover image, description, cuisines, prep time, or veg flag."""
    require_restaurant_access(rid, user, db)
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(r, k, v)
    log_audit(db, user.id, "restaurant.update", "restaurant", rid,
              data.model_dump(exclude_unset=True))
    db.commit()
    db.refresh(r)
    return _with_open_state(db, r)


def _resolve_city(db: Session, city_name: str | None) -> City | None:
    """City master data: match by name, auto-provisioning the city row when a
    restaurant is onboarded in a city that does not exist yet."""
    if not city_name:
        return None
    city = db.query(City).filter(func.lower(City.name) == city_name.strip().lower()).first()
    if not city:
        city = City(name=city_name.strip())
        db.add(city)
        db.flush()
    return city


@router.post("/restaurants", status_code=201)
def create_restaurant(data: RestaurantCreate, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    if user.role not in ("super_admin", "city_manager", "key_account_manager", "shop_owner"):
        raise HTTPException(
            status_code=403,
            detail="Only a Super Admin, a City Manager, a Key Account Manager or a Shop Owner can onboard a restaurant")
    city = _resolve_city(db, data.city)
    if user.role == "city_manager":
        # A City Manager onboards only inside their own city.
        if not user.city_id or not city or city.id != user.city_id:
            raise HTTPException(status_code=403,
                                detail="City Managers can only onboard restaurants in their own city")
    # Phase 3 — onboarding requires accepting the Restaurant Partner Terms.
    # (Role/scope checks above run first, so out-of-scope attempts still 403.)
    if data.terms_accepted is not True:
        raise HTTPException(
            status_code=400,
            detail="You must accept the NahiQ Restaurant Partner Terms "
                   f"(version {CURRENT_TERMS_VERSION}) to onboard a restaurant")
    r = Restaurant(owner_id=user.id, city_id=city.id if city else None,
                   is_verified=False, verification_status="pending",
                   terms_version=CURRENT_TERMS_VERSION,
                   terms_accepted_at=utcnow(),
                   **data.model_dump(exclude={"terms_accepted"}))
    db.add(r)
    db.flush()
    db.add(RestaurantUser(restaurant_id=r.id, user_id=user.id, role="owner"))
    if user.role == "key_account_manager":
        # A KAM-onboarded restaurant is automatically in that KAM's portfolio.
        db.add(KAMRestaurantMapping(kam_user_id=user.id, restaurant_id=r.id,
                                    assigned_by=user.id))
    log_audit(db, user.id, "restaurant.create", "restaurant", r.id,
              {"name": r.name, "city": r.city, "onboarded_by_role": user.role,
               "verification_status": "pending"})
    db.commit()
    db.refresh(r)
    return restaurant_out(r)


@router.patch("/admin/restaurants/{rid}/verify")
def verify_restaurant(rid: int, data: RestaurantVerifyIn, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    # Super Admin: anywhere. City Manager: only restaurants in their city.
    # KAM: only restaurants mapped to them, and never one they onboarded
    # themselves (owner_id == kam id) — approval must be independent.
    if user.role == "super_admin":
        pass
    elif user.role == "city_manager" and can_access_restaurant(db, user, rid):
        pass
    elif (user.role == "key_account_manager" and rid in kam_mapped_ids(db, user.id)
          and r.owner_id != user.id):
        pass
    else:
        raise HTTPException(status_code=403, detail="Only a Super Admin, the City Manager of this city, or a Key Account Manager mapped to this restaurant (who did not onboard it) can verify a restaurant")
    if data.approved:
        r.is_verified = True
        r.verification_status = "approved"
        r.rejection_reason = None
        # Re-activating on approval (e.g. after an FSSAI suspension) only
        # when the licence is currently valid.
        if not fssai_expired(r):
            r.is_active = True
        # Phase 2 Founding 50: an approved restaurant with an existing
        # subscription claims a slot (if any remain); subscribing after
        # approval claims it at subscribe time instead.
        from app.models import Subscription
        sub = (db.query(Subscription).filter_by(restaurant_id=rid)
               .filter(Subscription.status.in_(("active", "trial", "past_due")))
               .order_by(Subscription.id.desc()).first())
        if sub and maybe_assign_founding(db, sub):
            sub.current_period_end = sub.trial_ends_at
            sub.ends_at = sub.trial_ends_at
    else:
        r.is_verified = False
        r.verification_status = "rejected"
        r.rejection_reason = data.rejection_reason
    r.verified_by = user.id
    r.verified_at = utcnow()
    log_audit(db, user.id, "restaurant.verify", "restaurant", rid,
              {"approved": data.approved, "verification_status": r.verification_status,
               "rejection_reason": r.rejection_reason, "verified_by": user.id})
    db.commit()
    db.refresh(r)
    return restaurant_out(r)


@router.patch("/restaurants/{rid}/fssai")
def renew_fssai(rid: int, data: FssaiRenewalIn, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    """FSSAI renewal: shop owner of the restaurant, mapped KAM, City Manager
    of its city, or Super Admin. Sets verification_status='pending' (back in
    the re-verification queue); re-activation happens only via the verify
    endpoint after staff approval."""
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    allowed = (user.role == "super_admin"
               or (user.role == "city_manager" and can_access_restaurant(db, user, rid))
               or (user.role == "key_account_manager" and rid in kam_mapped_ids(db, user.id))
               or (user.role == "shop_owner" and is_restaurant_member(db, user, rid)))
    if not allowed:
        raise HTTPException(status_code=403, detail="Not allowed to renew FSSAI for this restaurant")
    if data.fssai_license_number:
        r.fssai_license_number = data.fssai_license_number
    if data.fssai_document_url:
        r.fssai_document_url = data.fssai_document_url
    r.fssai_valid_until = data.fssai_valid_until
    r.verification_status = "pending"
    r.is_verified = False
    log_audit(db, user.id, "restaurant.fssai_renew", "restaurant", rid,
              {"fssai_valid_until": str(data.fssai_valid_until)})
    db.commit()
    db.refresh(r)
    return restaurant_out(r)


# ---------- Outlets / staff / export — Phase 2 entitlement enforcement ----------
# Entitlements are checked server-side here; the apps only reflect them.

@router.post("/restaurants/{rid}/outlets", status_code=201)
def create_outlet(rid: int, data: OutletCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    # Starter allows 1 outlet total (the restaurant itself) — a 2nd outlet
    # is blocked with 403; Growth allows 3, Pro 10, Founding trial = Growth.
    billing_service.require_entitlement(db, rid, "max_outlets")
    outlet = RestaurantOutlet(restaurant_id=rid, name=data.name, address=data.address,
                              city=data.city, phone=data.phone,
                              pickup_counter=data.pickup_counter,
                              pickup_instructions=data.pickup_instructions,
                              slot_capacity=data.slot_capacity,
                              max_concurrent_orders=data.max_concurrent_orders,
                              max_orders_per_15min=data.max_orders_per_15min)
    db.add(outlet)
    db.commit()
    db.refresh(outlet)
    return {"id": outlet.id, "restaurant_id": rid, "name": outlet.name,
            "address": outlet.address, "city": outlet.city, "phone": outlet.phone,
            "is_active": outlet.is_active}


@router.post("/restaurants/{rid}/staff", status_code=201)
def add_restaurant_staff(rid: int, data: RestaurantStaffAddIn,
                         user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    """Add a staff account to a restaurant — Pro plan (or an active
    Founding trial) only; otherwise 403."""
    require_restaurant_access(rid, user, db)
    forbid_limited_restaurant_staff(db, user, rid, "adding staff")
    billing_service.require_entitlement(db, rid, "staff_accounts")
    member = db.get(User, data.user_id)
    if not member:
        raise HTTPException(status_code=404, detail="User not found")
    existing = db.query(RestaurantUser).filter_by(restaurant_id=rid, user_id=data.user_id).first()
    if existing:
        existing.is_active = True
        existing.role = data.role
        db.commit()
        return {"restaurant_id": rid, "user_id": data.user_id, "role": data.role}
    db.add(RestaurantUser(restaurant_id=rid, user_id=data.user_id, role=data.role))
    db.commit()
    return {"restaurant_id": rid, "user_id": data.user_id, "role": data.role}


@router.get("/restaurants/{rid}/export.csv")
def export_orders_csv(rid: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """CSV export of the restaurant's orders — Pro plan (or an active
    Founding trial) only; otherwise 403."""
    from fastapi.responses import PlainTextResponse
    from app.models import Order
    require_restaurant_access(rid, user, db)
    billing_service.require_entitlement(db, rid, "csv_export")
    orders = db.query(Order).filter_by(restaurant_id=rid).order_by(Order.id).all()
    lines = ["order_id,status,payment_status,subtotal_paise,gst_paise,total_paise,created_at"]
    for o in orders:
        lines.append(f"{o.id},{o.status},{o.payment_status},{o.subtotal_paise},"
                     f"{o.gst_paise},{o.total_paise},{o.created_at.isoformat() if o.created_at else ''}")
    return PlainTextResponse("\n".join(lines), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename=orders-{rid}.csv"})


# ---------- Phase 1 — advertising / promotions (restaurant scope) ----------
# The Super Admin creates/activates add-ons via /admin/addons; restaurants
# see their own add-ons here and can request one (inactive until NahiQ
# activates it). Creation is blocked while the addons_enabled flag is off.

def _addon_out(a) -> dict:
    return {"id": a.id, "restaurant_id": a.restaurant_id, "addon_type": a.addon_type,
            "duration_days": a.duration_days, "price_paise": a.price_paise,
            "starts_at": a.starts_at.isoformat() if a.starts_at else None,
            "ends_at": a.ends_at.isoformat() if a.ends_at else None,
            "is_active": a.is_active, "sponsored_badge": a.sponsored_badge}


@router.get("/restaurants/{rid}/promotions")
def list_restaurant_promotions(rid: int, user: User = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    from app.models import PromotionAddon
    rows = (db.query(PromotionAddon).filter_by(restaurant_id=rid)
            .order_by(PromotionAddon.id.desc()).all())
    return [_addon_out(a) for a in rows]


@router.post("/restaurants/{rid}/promotions", status_code=201)
def request_restaurant_promotion(rid: int, data: dict, user: User = Depends(get_current_user),
                                 db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    from app.models import PlatformSetting, PromotionAddon
    flag = db.query(PlatformSetting).filter_by(key="addons_enabled").first()
    if not flag or (flag.value or "").strip().lower() not in ("true", "1", "yes"):
        raise HTTPException(status_code=403,
                            detail="Promotions are currently disabled by NahiQ (addons_enabled flag is off)")
    if data.get("addon_type") not in ("featured", "zone", "sponsored"):
        raise HTTPException(status_code=400, detail="addon_type must be featured, zone or sponsored")
    addon = PromotionAddon(restaurant_id=rid, addon_type=data["addon_type"],
                           duration_days=int(data.get("duration_days", 7)),
                           price_paise=int(data.get("price_paise", 0)),
                           sponsored_badge=bool(data.get("sponsored_badge", False)),
                           is_active=False)
    db.add(addon)
    db.commit()
    db.refresh(addon)
    return _addon_out(addon)


# ---------- Menus ----------
@router.get("/restaurants/{rid}/menu")
def get_menu(rid: int, db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    cats = (db.query(MenuCategory)
            .filter_by(restaurant_id=rid)
            .filter(MenuCategory.deleted_at.is_(None))
            .order_by(MenuCategory.sort_order, MenuCategory.id)
            .all())
    items = db.query(MenuItem).filter_by(restaurant_id=rid).filter(MenuItem.deleted_at.is_(None)).all()
    return {"restaurant_id": rid,
            "categories": [{"id": c.id, "name": c.name, "description": c.description,
                            "image_url": c.image_url, "sort_order": c.sort_order,
                            "items": [menu_item_out(i) for i in items if i.category_id == c.id]} for c in cats],
            "uncategorised": [menu_item_out(i) for i in items if i.category_id is None]}


@router.post("/restaurants/{rid}/categories", status_code=201)
def create_menu_category(rid: int, data: MenuCategoryCreate, user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    c = MenuCategory(restaurant_id=rid, **data.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "restaurant_id": c.restaurant_id, "name": c.name,
            "description": c.description, "image_url": c.image_url, "sort_order": c.sort_order}


@router.patch("/menu-categories/{cid}")
def update_menu_category(cid: int, data: MenuCategoryUpdate, user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    c = db.get(MenuCategory, cid)
    if not c or c.deleted_at:
        raise HTTPException(status_code=404, detail="Category not found")
    require_restaurant_access(c.restaurant_id, user, db)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "restaurant_id": c.restaurant_id, "name": c.name,
            "description": c.description, "image_url": c.image_url, "sort_order": c.sort_order}


@router.delete("/menu-categories/{cid}")
def delete_menu_category(cid: int, user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    c = db.get(MenuCategory, cid)
    if not c or c.deleted_at:
        raise HTTPException(status_code=404, detail="Category not found")
    require_restaurant_access(c.restaurant_id, user, db)
    c.deleted_at = utcnow()
    c.is_active = False
    db.commit()
    return {"deleted": True, "id": cid}


@router.post("/restaurants/{rid}/menu-items", status_code=201)
def add_menu_item(rid: int, data: MenuItemCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    if data.category_id and not db.get(MenuCategory, data.category_id):
        raise HTTPException(status_code=400, detail="Category not found")
    item = MenuItem(restaurant_id=rid, **data.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return menu_item_out(item)


@router.patch("/menu-items/{mid}")
def update_menu_item(mid: int, data: MenuItemUpdate, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    item = db.get(MenuItem, mid)
    if not item or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found")
    require_restaurant_access(item.restaurant_id, user, db)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    db.refresh(item)
    return menu_item_out(item)


@router.delete("/menu-items/{mid}")
def delete_menu_item(mid: int, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    item = db.get(MenuItem, mid)
    if not item or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found")
    require_restaurant_access(item.restaurant_id, user, db)
    item.deleted_at = utcnow()
    item.is_available = False
    db.commit()
    return {"deleted": True, "id": mid}

# ---------- Phase 4 — variants / add-ons / customisation groups ----------
# Server-side pricing for these lives in app/services/order_service.py
# (price_customisations); these endpoints are the CRUD the portal needs.

def _variant_out(v: ItemVariant) -> dict:
    return {"id": v.id, "menu_item_id": v.menu_item_id, "name": v.name,
            "price_delta_paise": v.price_delta_paise, "is_available": v.is_available}


def _addon_out(a: ItemAddon) -> dict:
    return {"id": a.id, "menu_item_id": a.menu_item_id, "name": a.name,
            "price_paise": a.price_paise, "is_available": a.is_available}


def _group_out(g: ItemCustomisationGroup) -> dict:
    return {"id": g.id, "menu_item_id": g.menu_item_id, "name": g.name,
            "min_selections": g.min_selections, "max_selections": g.max_selections,
            "is_required": g.is_required}


def _menu_item_or_404(db, mid):
    item = db.get(MenuItem, mid)
    if not item or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found")
    return item


@router.get("/menu-items/{mid}/variants")
def list_variants(mid: int, db: Session = Depends(get_db)):
    item = _menu_item_or_404(db, mid)
    return [_variant_out(v) for v in db.query(ItemVariant).filter_by(menu_item_id=item.id).all()]


@router.post("/menu-items/{mid}/variants", status_code=201)
def create_variant(mid: int, data: VariantCreate, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    item = _menu_item_or_404(db, mid)
    require_restaurant_access(item.restaurant_id, user, db)
    v = ItemVariant(menu_item_id=item.id, **data.model_dump())
    db.add(v)
    db.commit()
    db.refresh(v)
    return _variant_out(v)


@router.patch("/variants/{vid}")
def update_variant(vid: int, data: VariantUpdate, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    v = db.get(ItemVariant, vid)
    if not v:
        raise HTTPException(status_code=404, detail="Variant not found")
    item = _menu_item_or_404(db, v.menu_item_id)
    require_restaurant_access(item.restaurant_id, user, db)
    for k, val in data.model_dump(exclude_unset=True).items():
        setattr(v, k, val)
    db.commit()
    db.refresh(v)
    return _variant_out(v)


@router.delete("/variants/{vid}")
def delete_variant(vid: int, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    v = db.get(ItemVariant, vid)
    if not v:
        raise HTTPException(status_code=404, detail="Variant not found")
    item = _menu_item_or_404(db, v.menu_item_id)
    require_restaurant_access(item.restaurant_id, user, db)
    db.delete(v)
    db.commit()
    return {"deleted": True, "id": vid}


@router.get("/menu-items/{mid}/addons")
def list_addons(mid: int, db: Session = Depends(get_db)):
    item = _menu_item_or_404(db, mid)
    return [_addon_out(a) for a in db.query(ItemAddon).filter_by(menu_item_id=item.id).all()]


@router.post("/menu-items/{mid}/addons", status_code=201)
def create_addon(mid: int, data: AddonCreate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    item = _menu_item_or_404(db, mid)
    require_restaurant_access(item.restaurant_id, user, db)
    a = ItemAddon(menu_item_id=item.id, **data.model_dump())
    db.add(a)
    db.commit()
    db.refresh(a)
    return _addon_out(a)


@router.patch("/addons/{aid}")
def update_addon(aid: int, data: AddonUpdate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    a = db.get(ItemAddon, aid)
    if not a:
        raise HTTPException(status_code=404, detail="Add-on not found")
    item = _menu_item_or_404(db, a.menu_item_id)
    require_restaurant_access(item.restaurant_id, user, db)
    for k, val in data.model_dump(exclude_unset=True).items():
        setattr(a, k, val)
    db.commit()
    db.refresh(a)
    return _addon_out(a)


@router.delete("/addons/{aid}")
def delete_addon(aid: int, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    a = db.get(ItemAddon, aid)
    if not a:
        raise HTTPException(status_code=404, detail="Add-on not found")
    item = _menu_item_or_404(db, a.menu_item_id)
    require_restaurant_access(item.restaurant_id, user, db)
    db.delete(a)
    db.commit()
    return {"deleted": True, "id": aid}


@router.get("/menu-items/{mid}/customisation-groups")
def list_customisation_groups(mid: int, db: Session = Depends(get_db)):
    item = _menu_item_or_404(db, mid)
    return [_group_out(g) for g in db.query(ItemCustomisationGroup).filter_by(menu_item_id=item.id).all()]


@router.post("/menu-items/{mid}/customisation-groups", status_code=201)
def create_customisation_group(mid: int, data: CustomisationGroupCreate,
                               user: User = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    item = _menu_item_or_404(db, mid)
    require_restaurant_access(item.restaurant_id, user, db)
    g = ItemCustomisationGroup(menu_item_id=item.id, **data.model_dump())
    db.add(g)
    db.commit()
    db.refresh(g)
    return _group_out(g)


@router.patch("/customisation-groups/{gid}")
def update_customisation_group(gid: int, data: CustomisationGroupUpdate,
                               user: User = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    g = db.get(ItemCustomisationGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Customisation group not found")
    item = _menu_item_or_404(db, g.menu_item_id)
    require_restaurant_access(item.restaurant_id, user, db)
    for k, val in data.model_dump(exclude_unset=True).items():
        setattr(g, k, val)
    db.commit()
    db.refresh(g)
    return _group_out(g)


@router.delete("/customisation-groups/{gid}")
def delete_customisation_group(gid: int, user: User = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    g = db.get(ItemCustomisationGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Customisation group not found")
    item = _menu_item_or_404(db, g.menu_item_id)
    require_restaurant_access(item.restaurant_id, user, db)
    db.delete(g)
    db.commit()
    return {"deleted": True, "id": gid}


# ---------- Phase 4 — real hours / availability ----------

def _hours_out(db, rid: int) -> list[dict]:
    rows = (db.query(RestaurantHour).filter_by(restaurant_id=rid)
            .order_by(RestaurantHour.day_of_week).all())
    return [{"day_of_week": h.day_of_week, "open_time": h.open_time,
             "close_time": h.close_time, "is_closed": h.is_closed} for h in rows]


def _availability_out(r: Restaurant) -> dict:
    return {"restaurant_id": r.id, "is_open": bool(r.accepts_orders),
            "busy_mode": bool(r.busy_mode), "accepts_orders": bool(r.accepts_orders)}


@router.get("/restaurants/{rid}/hours")
def get_hours(rid: int, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    # Public restaurants: any logged-in user may read hours. Unverified /
    # hidden restaurants: only users in scope.
    from app.services.compliance import publicly_visible

    if not publicly_visible(r):
        require_restaurant_access(rid, user, db)
    return {"restaurant_id": rid, "hours": _hours_out(db, rid),
            "availability": _availability_out(r)}


@router.put("/restaurants/{rid}/hours")
def put_hours(rid: int, data: RestaurantHoursPut, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    require_restaurant_access(rid, user, db)
    for h in data.hours:
        if h.open_time >= h.close_time and not h.is_closed:
            raise HTTPException(status_code=400,
                                detail=f"Day {h.day_of_week}: open_time must be before close_time")
        row = (db.query(RestaurantHour)
               .filter_by(restaurant_id=rid, day_of_week=h.day_of_week).first())
        if row:
            row.open_time, row.close_time, row.is_closed = h.open_time, h.close_time, h.is_closed
        else:
            db.add(RestaurantHour(restaurant_id=rid, day_of_week=h.day_of_week,
                                  open_time=h.open_time, close_time=h.close_time,
                                  is_closed=h.is_closed))
    log_audit(db, user.id, "restaurant.hours_update", "restaurant", rid,
              {"days": [h.day_of_week for h in data.hours]})
    db.commit()
    return {"restaurant_id": rid, "hours": _hours_out(db, rid),
            "availability": _availability_out(r)}


@router.patch("/restaurants/{rid}/availability")
def patch_availability(rid: int, data: AvailabilityPatch, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    require_restaurant_access(rid, user, db)
    # Busy mode is a Growth/Pro entitlement: enabling it on Starter (without
    # a founding trial) is 403. Turning it off is always allowed.
    if data.busy_mode is True:
        billing_service.require_entitlement(db, rid, "busy_mode")
    if data.is_open is not None:
        r.accepts_orders = data.is_open
    if data.busy_mode is not None:
        r.busy_mode = data.busy_mode
    if data.slot_overrides:
        for ov in data.slot_overrides:
            row = (db.query(SlotCapacity)
                   .filter_by(restaurant_id=rid, day_of_week=ov.day_of_week,
                              slot_start=ov.slot_start).first())
            if row:
                row.capacity = ov.capacity
            else:
                db.add(SlotCapacity(restaurant_id=rid, day_of_week=ov.day_of_week,
                                    slot_start=ov.slot_start, capacity=ov.capacity))
    log_audit(db, user.id, "restaurant.availability_update", "restaurant", rid,
              {"is_open": data.is_open, "busy_mode": data.busy_mode,
               "slot_overrides": len(data.slot_overrides or [])})
    db.commit()
    db.refresh(r)
    return {"restaurant_id": rid, "hours": _hours_out(db, rid),
            "availability": _availability_out(r)}


# ---------- Phase 4 — restaurant staff (Pro) ----------

def _staff_out(db, row: RestaurantUser) -> dict:
    member = db.get(User, row.user_id)
    return {"id": row.id, "restaurant_id": row.restaurant_id, "user_id": row.user_id,
            "email": member.email if member else None,
            "full_name": member.full_name if member else None,
            "role": row.role, "is_active": row.is_active}


@router.get("/restaurants/{rid}/staff")
def list_restaurant_staff(rid: int, user: User = Depends(get_current_user),
                          db: Session = Depends(get_db)):
    """Staff list — Pro plan (or an active Founding trial) only; otherwise
    403 so the portal shows an upgrade prompt instead of a crash."""
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    require_restaurant_access(rid, user, db)
    billing_service.require_entitlement(db, rid, "staff_accounts")
    rows = db.query(RestaurantUser).filter_by(restaurant_id=rid).all()
    return [_staff_out(db, row) for row in rows]


@router.post("/restaurants/{rid}/staff/invite", status_code=201)
def invite_restaurant_staff(rid: int, data: RestaurantStaffInviteIn,
                            user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    """Invite a staff member by email (cashier/kds/pickup-verifier/manager).
    Pro-gated. Limited staff cannot invite (or manage) other staff. A new
    account is created without a usable password — the invitee signs in
    with OTP on their phone (set `phone`) or via password reset; no
    password is ever returned in a response."""
    import secrets as _secrets

    from app.core.security import hash_password

    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    require_restaurant_access(rid, user, db)
    forbid_limited_restaurant_staff(db, user, rid, "inviting staff")
    billing_service.require_entitlement(db, rid, "staff_accounts")
    member = db.query(User).filter_by(email=data.email).first()
    created = False
    if not member:
        if data.phone and db.query(User).filter_by(phone=data.phone).first():
            raise HTTPException(status_code=400, detail="Phone already registered")
        member = User(email=data.email, full_name=data.full_name, phone=data.phone,
                      password_hash=hash_password(_secrets.token_urlsafe(24)),
                      role="customer", is_verified=False)
        db.add(member)
        db.flush()
        created = True
    existing = (db.query(RestaurantUser)
                .filter_by(restaurant_id=rid, user_id=member.id).first())
    if existing and existing.is_active:
        raise HTTPException(status_code=400, detail="This person is already staff at this restaurant")
    if existing:
        existing.is_active = True
        existing.role = data.role
    else:
        db.add(RestaurantUser(restaurant_id=rid, user_id=member.id, role=data.role))
    log_audit(db, user.id, "restaurant.staff_invite", "restaurant", rid,
              {"invited_user_id": member.id, "role": data.role, "created_account": created})
    db.commit()
    row = (db.query(RestaurantUser)
           .filter_by(restaurant_id=rid, user_id=member.id).first())
    d = _staff_out(db, row)
    d["created_account"] = created
    return d


@router.patch("/restaurants/{rid}/staff/{user_id}")
def update_restaurant_staff(rid: int, user_id: int, data: RestaurantStaffUpdate,
                            user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    require_restaurant_access(rid, user, db)
    forbid_limited_restaurant_staff(db, user, rid, "managing staff")
    billing_service.require_entitlement(db, rid, "staff_accounts")
    row = (db.query(RestaurantUser)
           .filter_by(restaurant_id=rid, user_id=user_id).first())
    if not row:
        raise HTTPException(status_code=404, detail="Staff member not found")
    for k, val in data.model_dump(exclude_unset=True).items():
        setattr(row, k, val)
    db.commit()
    db.refresh(row)
    return _staff_out(db, row)


@router.delete("/restaurants/{rid}/staff/{user_id}")
def remove_restaurant_staff(rid: int, user_id: int, user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    require_restaurant_access(rid, user, db)
    forbid_limited_restaurant_staff(db, user, rid, "removing staff")
    billing_service.require_entitlement(db, rid, "staff_accounts")
    row = (db.query(RestaurantUser)
           .filter_by(restaurant_id=rid, user_id=user_id).first())
    if not row:
        raise HTTPException(status_code=404, detail="Staff member not found")
    row.is_active = False
    log_audit(db, user.id, "restaurant.staff_remove", "restaurant", rid,
              {"removed_user_id": user_id})
    db.commit()
    return {"removed": True, "restaurant_id": rid, "user_id": user_id}
