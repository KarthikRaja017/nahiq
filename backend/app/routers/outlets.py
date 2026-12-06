"""Phase 4 (Scale) — multi-outlet management.

Per-outlet menu/pricing overrides, hours, capacity + pickup counters,
staff assignment, and outlet-level analytics. All pages in the
restaurant dashboard scope to the selected outlet via ?outlet_id=
(list_orders and the reports router both accept it).
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_restaurant_access
from app.models import (MenuItem, Order, OutletHour, OutletItemOverride,
                        OutletStaff, RestaurantOutlet, RestaurantUser, User)
from app.schemas import (OutletHoursPut, OutletOverrideIn,
                         OutletStaffAssignIn, OutletUpdate)
from app.services import outlets as outlet_service

router = APIRouter(tags=["outlets"])


def _outlet(db, rid, oid):
    outlet = db.get(RestaurantOutlet, oid)
    if not outlet or outlet.restaurant_id != rid or outlet.deleted_at:
        raise HTTPException(status_code=404, detail="Outlet not found")
    return outlet


@router.get("/restaurants/{rid}/outlets/{oid}")
def get_outlet(rid: int, oid: int, user: User = Depends(get_current_user),
               db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    return outlet_service.outlet_detail(db, _outlet(db, rid, oid))


@router.patch("/restaurants/{rid}/outlets/{oid}")
def update_outlet(rid: int, oid: int, data: OutletUpdate,
                  user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(outlet, k, v)
    db.commit()
    db.refresh(outlet)
    return outlet_service.outlet_detail(db, outlet)


@router.delete("/restaurants/{rid}/outlets/{oid}")
def deactivate_outlet(rid: int, oid: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    outlet.is_active = False
    db.commit()
    return {"id": outlet.id, "is_active": False}


@router.put("/restaurants/{rid}/outlets/{oid}/overrides")
def set_price_override(rid: int, oid: int, data: OutletOverrideIn,
                       user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Per-outlet price / availability override for one menu item.
    price_paise NULL = keep the menu price (availability-only override)."""
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    item = db.get(MenuItem, data.menu_item_id)
    if not item or item.restaurant_id != rid or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found for this restaurant")
    ov = (db.query(OutletItemOverride)
          .filter_by(outlet_id=outlet.id, menu_item_id=item.id).first())
    if not ov:
        ov = OutletItemOverride(outlet_id=outlet.id, menu_item_id=item.id)
        db.add(ov)
    ov.price_paise = data.price_paise
    ov.is_available = data.is_available
    db.commit()
    db.refresh(ov)
    return {"outlet_id": outlet.id, "menu_item_id": item.id,
            "price_paise": ov.price_paise, "is_available": ov.is_available,
            "menu_price_paise": item.price_paise}


@router.delete("/restaurants/{rid}/outlets/{oid}/overrides/{mid}")
def clear_price_override(rid: int, oid: int, mid: int,
                         user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    ov = (db.query(OutletItemOverride)
          .filter_by(outlet_id=outlet.id, menu_item_id=mid).first())
    if not ov:
        raise HTTPException(status_code=404, detail="No override for this item at this outlet")
    db.delete(ov)
    db.commit()
    return {"deleted": True, "outlet_id": outlet.id, "menu_item_id": mid}


@router.put("/restaurants/{rid}/outlets/{oid}/hours")
def set_outlet_hours(rid: int, oid: int, data: OutletHoursPut,
                     user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    for h in data.hours:
        day = int(h.get("day_of_week"))
        if day < 0 or day > 6:
            raise HTTPException(status_code=400, detail="day_of_week must be 0 (Mon) .. 6 (Sun)")
        row = db.query(OutletHour).filter_by(outlet_id=outlet.id, day_of_week=day).first()
        if not row:
            row = OutletHour(outlet_id=outlet.id, day_of_week=day)
            db.add(row)
        row.open_time = h.get("open_time", "09:00")
        row.close_time = h.get("close_time", "22:00")
        row.is_closed = bool(h.get("is_closed", False))
    db.commit()
    return outlet_service.outlet_detail(db, outlet)


@router.post("/restaurants/{rid}/outlets/{oid}/staff", status_code=201)
def assign_outlet_staff(rid: int, oid: int, data: OutletStaffAssignIn,
                        user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Assign a restaurant staff member to this outlet. The user must
    already be a member of the restaurant (see POST /restaurants/{rid}/staff)."""
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    member = (db.query(RestaurantUser)
              .filter_by(restaurant_id=rid, user_id=data.user_id, is_active=True).first())
    if not member:
        raise HTTPException(status_code=400, detail="User is not staff of this restaurant — add them to the restaurant first")
    row = (db.query(OutletStaff)
           .filter_by(outlet_id=outlet.id, user_id=data.user_id).first())
    if not row:
        row = OutletStaff(outlet_id=outlet.id, user_id=data.user_id)
        db.add(row)
    row.role = data.role
    row.is_active = True
    db.commit()
    return {"outlet_id": outlet.id, "user_id": data.user_id, "role": row.role}


@router.get("/restaurants/{rid}/outlets/{oid}/analytics")
def outlet_analytics(rid: int, oid: int, start_date: str | None = None,
                     end_date: str | None = None,
                     user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Outlet-level analytics: orders, paid revenue, AOV, acceptance rate
    — all from real DB queries, scoped to this outlet."""
    from datetime import date as _date
    require_restaurant_access(rid, user, db)
    outlet = _outlet(db, rid, oid)
    q = db.query(Order).filter_by(restaurant_id=rid, outlet_id=outlet.id)
    if start_date:
        q = q.filter(func.date(Order.created_at) >= _date.fromisoformat(start_date))
    if end_date:
        q = q.filter(func.date(Order.created_at) <= _date.fromisoformat(end_date))
    orders = q.all()
    paid = [o for o in orders if o.payment_status == "PAID"]
    revenue = sum(o.total_paise for o in paid)
    accepted = [o for o in orders if o.status not in ("PENDING_ACCEPTANCE", "REJECTED", "CANCELLED")]
    return {"outlet_id": outlet.id, "restaurant_id": rid,
            "total_orders": len(orders), "paid_orders": len(paid),
            "revenue_paise": revenue,
            "avg_order_value_paise": revenue // len(paid) if paid else 0,
            "acceptance_rate": round(len(accepted) / len(orders), 3) if orders else None,
            "cancelled_or_rejected": sum(1 for o in orders if o.status in ("CANCELLED", "REJECTED")),
            "points_earned": sum(o.points_earned or 0 for o in orders),
            "points_redeemed": sum(o.points_redeemed or 0 for o in orders)}
