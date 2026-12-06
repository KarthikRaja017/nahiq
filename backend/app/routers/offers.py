"""Offers (Phase 2) — % / fixed / BOGO / free-item, product- or
category-specific, with validity, eligibility, outlet + zone scope and
funding source. Creation is Growth/Pro-gated per restaurant
(billing.require_entitlement "coupons"); platform-wide offers are
Super Admin only and appear to customers as NahiQ promotions.

Offers are discoverable (not a nav tab): GET /offers/active?restaurant_id=
feeds Home promos, restaurant pages, menu pages and cart/checkout.
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_restaurant, get_current_user,
                           log_audit, require_restaurant_access,
                           visible_restaurant_ids)
from app.models import Offer, User
from app.schemas import OfferCreate, OfferUpdate, OfferValidateIn
from app.services import billing as billing_service
from app.services.offers import (active_offers_for_restaurant, offer_out,
                                 validate_offer)

router = APIRouter(prefix="/offers", tags=["offers"])


def _dump_ids(vals) -> str | None:
    if not vals:
        return None
    return json.dumps([str(v) for v in vals])


@router.post("", status_code=201)
def create_offer(data: OfferCreate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    if data.restaurant_id is not None:
        require_restaurant_access(data.restaurant_id, user, db)
        billing_service.require_entitlement(db, data.restaurant_id, "coupons")
        if data.funding_source == "nahiq_funded":
            raise HTTPException(status_code=403,
                                detail="Only a Super Admin can create NahiQ-funded offers")
    elif user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403,
                            detail="Only a Super Admin can create platform-wide offers")
    if data.discount_type == "percent" and data.discount_value > 100:
        raise HTTPException(status_code=400, detail="percent discount_value must be <= 100")
    if data.discount_type == "bogo" and not (data.buy_quantity and data.free_quantity):
        raise HTTPException(status_code=400,
                            detail="BOGO offers need buy_quantity and free_quantity")
    if data.discount_type == "free_item" and not data.free_item_id:
        raise HTTPException(status_code=400, detail="free_item offers need free_item_id")
    offer = Offer(
        restaurant_id=data.restaurant_id, name=data.name, description=data.description,
        discount_type=data.discount_type, discount_value=data.discount_value,
        min_order_paise=data.min_order_paise, max_discount_paise=data.max_discount_paise,
        buy_quantity=data.buy_quantity, free_quantity=data.free_quantity,
        free_item_id=data.free_item_id, product_ids=_dump_ids(data.product_ids),
        category_ids=_dump_ids(data.category_ids), outlet_ids=_dump_ids(data.outlet_ids),
        zone_ids=_dump_ids(data.zone_ids), customer_eligibility=data.customer_eligibility,
        target_audience=data.target_audience, min_inactive_days=data.min_inactive_days,
        valid_from=data.valid_from, valid_until=data.valid_until,
        funding_source=data.funding_source, image_url=data.image_url,
        created_by=user.id)
    db.add(offer)
    log_audit(db, user.id, "offer.create", "offer", None,
              {"name": data.name, "restaurant_id": data.restaurant_id,
               "discount_type": data.discount_type,
               "funding_source": data.funding_source})
    db.commit()
    db.refresh(offer)
    return offer_out(offer)


@router.get("")
def list_offers(restaurant_id: int | None = None, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    query = db.query(Offer)
    if restaurant_id is not None:
        require_restaurant_access(restaurant_id, user, db)
        query = query.filter((Offer.restaurant_id == restaurant_id)
                             | (Offer.restaurant_id.is_(None)))
    elif user.role == SUPER_ADMIN:
        pass
    else:
        visible = visible_restaurant_ids(db, user)
        if visible is None:
            pass
        elif not visible:
            query = query.filter(Offer.restaurant_id.is_(None))
        else:
            query = query.filter((Offer.restaurant_id.in_(visible))
                                 | (Offer.restaurant_id.is_(None)))
    return [offer_out(o) for o in query.order_by(Offer.id.desc()).all()]


@router.get("/active")
def active_offers(restaurant_id: int, db: Session = Depends(get_db)):
    """Live offers for a restaurant (+ live platform offers) — what Home
    promos, the restaurant page, the menu page and cart/checkout show.
    Public: no auth needed to *see* an offer; applying one is validated
    server-side at order time."""
    return [offer_out(o) for o in active_offers_for_restaurant(db, restaurant_id)]


@router.post("/validate")
def validate_offer_endpoint(data: OfferValidateIn, user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    offer, discount = validate_offer(db, data.offer_id, data.restaurant_id,
                                     data.items or [], data.subtotal_paise,
                                     user_id=user.id, outlet_id=data.outlet_id,
                                     zone_ids=data.zone_ids)
    return {"valid": True, "offer_id": offer.id, "name": offer.name,
            "discount_type": offer.discount_type,
            "discount_paise": discount,
            "funding_source": offer.funding_source,
            "min_order_paise": offer.min_order_paise}


@router.patch("/{oid}")
def update_offer(oid: int, data: OfferUpdate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    offer = db.get(Offer, oid)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.restaurant_id is not None:
        require_restaurant_access(offer.restaurant_id, user, db)
    elif user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a Super Admin can change platform-wide offers")
    updates = data.model_dump(exclude_unset=True)
    for list_field in ("product_ids", "category_ids", "outlet_ids", "zone_ids"):
        if list_field in updates:
            updates[list_field] = _dump_ids(updates[list_field])
    for k, val in updates.items():
        setattr(offer, k, val)
    db.commit()
    db.refresh(offer)
    return offer_out(offer)


@router.delete("/{oid}")
def deactivate_offer(oid: int, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    offer = db.get(Offer, oid)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.restaurant_id is not None:
        require_restaurant_access(offer.restaurant_id, user, db)
    elif user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a Super Admin can remove platform-wide offers")
    offer.is_active = False
    db.commit()
    return {"deactivated": True, "id": oid}
