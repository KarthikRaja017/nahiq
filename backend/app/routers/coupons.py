"""Coupons (Phase 4) — creation is Growth/Pro-gated per restaurant
(billing.require_entitlement "coupons"); platform-wide coupons are
Super Admin only. Validation is shared with order creation via
app/services/coupons.py so the rules are identical in both places."""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_restaurant, get_current_user,
                           log_audit, require_restaurant_access,
                           visible_restaurant_ids)
from app.models import Coupon, User
from app.schemas import CouponCreate, CouponUpdate, CouponValidateIn
from app.services import billing as billing_service
from app.services.coupons import validate_coupon

router = APIRouter(prefix="/coupons", tags=["coupons"])


def _ids(raw) -> list:
    if not raw:
        return []
    try:
        return [str(v) for v in json.loads(raw)]
    except (ValueError, TypeError):
        return []


def _coupon_out(c: Coupon) -> dict:
    return {"id": c.id, "code": c.code, "restaurant_id": c.restaurant_id,
            "discount_type": c.discount_type, "discount_value": c.discount_value,
            "min_order_paise": c.min_order_paise, "max_uses": c.max_uses,
            "used_count": c.used_count,
            "funding_source": getattr(c, "funding_source", "restaurant_funded"),
            "image_url": getattr(c, "image_url", None),
            "valid_from": c.valid_from.isoformat() if c.valid_from else None,
            "valid_until": c.valid_until.isoformat() if c.valid_until else None,
            "is_active": c.is_active,
            "max_discount_paise": getattr(c, "max_discount_paise", None),
            "first_order_only": bool(getattr(c, "first_order_only", False)),
            "per_customer_limit": getattr(c, "per_customer_limit", None),
            "product_ids": _ids(getattr(c, "product_ids", None)),
            "category_ids": _ids(getattr(c, "category_ids", None)),
            "outlet_ids": _ids(getattr(c, "outlet_ids", None)),
            "zone_ids": _ids(getattr(c, "zone_ids", None)),
            "created_at": c.created_at.isoformat() if c.created_at else None}


@router.post("", status_code=201)
def create_coupon(data: CouponCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    code = data.code.strip().upper()
    if data.restaurant_id is not None:
        require_restaurant_access(data.restaurant_id, user, db)
        billing_service.require_entitlement(db, data.restaurant_id, "coupons")
    elif user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403,
                            detail="Only a Super Admin can create platform-wide coupons")
    existing = (db.query(Coupon)
                .filter_by(code=code, restaurant_id=data.restaurant_id).first())
    if existing:
        raise HTTPException(status_code=400, detail=f"Coupon '{code}' already exists for this scope")
    coupon = Coupon(code=code, restaurant_id=data.restaurant_id,
                    discount_type=data.discount_type, discount_value=data.discount_value,
                    min_order_paise=data.min_order_paise, max_uses=data.max_uses,
                    valid_from=data.valid_from, valid_until=data.valid_until,
                    funding_source=getattr(data, "funding_source", None) or "restaurant_funded",
                    image_url=getattr(data, "image_url", None),
                    max_discount_paise=data.max_discount_paise,
                    first_order_only=data.first_order_only,
                    per_customer_limit=data.per_customer_limit,
                    product_ids=json.dumps([str(v) for v in data.product_ids]) if data.product_ids else None,
                    category_ids=json.dumps([str(v) for v in data.category_ids]) if data.category_ids else None,
                    outlet_ids=json.dumps([str(v) for v in data.outlet_ids]) if data.outlet_ids else None,
                    zone_ids=json.dumps([str(v) for v in data.zone_ids]) if data.zone_ids else None,
                    created_by=user.id)
    db.add(coupon)
    log_audit(db, user.id, "coupon.create", "coupon", None,
              {"code": code, "restaurant_id": data.restaurant_id,
               "discount_type": data.discount_type, "discount_value": data.discount_value})
    db.commit()
    db.refresh(coupon)
    return _coupon_out(coupon)


@router.get("")
def list_coupons(restaurant_id: int | None = None, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    query = db.query(Coupon)
    if restaurant_id is not None:
        require_restaurant_access(restaurant_id, user, db)
        query = query.filter(
            (Coupon.restaurant_id == restaurant_id) | (Coupon.restaurant_id.is_(None)))
    elif user.role == SUPER_ADMIN:
        pass
    else:
        visible = visible_restaurant_ids(db, user)
        if visible is None:
            pass
        elif not visible:
            query = query.filter(Coupon.restaurant_id.is_(None))
        else:
            query = query.filter((Coupon.restaurant_id.in_(visible))
                                 | (Coupon.restaurant_id.is_(None)))
    return [_coupon_out(c) for c in query.order_by(Coupon.id.desc()).all()]


@router.post("/validate")
def validate_coupon_endpoint(data: CouponValidateIn, user: User = Depends(get_current_user),
                             db: Session = Depends(get_db)):
    coupon, discount = validate_coupon(db, data.code, data.restaurant_id, data.subtotal_paise,
                                       user_id=user.id, items=data.items,
                                       outlet_id=data.outlet_id, zone_ids=data.zone_ids)
    return {"valid": True, "code": coupon.code, "restaurant_id": coupon.restaurant_id,
            "discount_type": coupon.discount_type, "discount_value": coupon.discount_value,
            "discount_paise": discount, "min_order_paise": coupon.min_order_paise,
            "funding_source": getattr(coupon, "funding_source", "restaurant_funded"),
            "max_discount_paise": getattr(coupon, "max_discount_paise", None)}


@router.patch("/{cid}")
def update_coupon(cid: int, data: CouponUpdate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    coupon = db.get(Coupon, cid)
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found")
    if coupon.restaurant_id is not None:
        require_restaurant_access(coupon.restaurant_id, user, db)
    elif user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a Super Admin can change platform-wide coupons")
    for k, val in data.model_dump(exclude_unset=True).items():
        if k in ("product_ids", "category_ids", "outlet_ids", "zone_ids"):
            val = json.dumps([str(v) for v in val]) if val else None
        setattr(coupon, k, val)
    db.commit()
    db.refresh(coupon)
    return _coupon_out(coupon)


@router.delete("/{cid}")
def deactivate_coupon(cid: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    coupon = db.get(Coupon, cid)
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found")
    if coupon.restaurant_id is not None:
        require_restaurant_access(coupon.restaurant_id, user, db)
    elif user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a Super Admin can remove platform-wide coupons")
    coupon.is_active = False
    db.commit()
    return {"deactivated": True, "id": cid}
