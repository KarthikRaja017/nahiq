"""Customer endpoints (Phase 4) — cart sync, saved addresses, favourites,
and account deletion (app-store compliance).

Cart sync: GET/POST /carts/me works on the caller's single active cart;
POST replaces its items (server recomputes unit prices from menu prices +
variant/add-on deltas — the client never sets a price).
Account deletion: DELETE /customers/me soft-deletes the user and
anonymises the profile (email/phone/name replaced, sessions revoked,
addresses soft-deleted, favourites removed). Orders are kept (they are
financial records) but no longer link to an identifiable person.
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, log_audit, utcnow
from app.models import (Cart, CartItem, CustomerAddress, CustomerFavourite,
                        CustomerProfile, MenuItem, Restaurant, User, UserSession)
from app.schemas import (CartSyncIn, CustomerAddressIn, CustomerAddressUpdate,
                         FavouriteIn)
from app.serializers import cart_out
from app.services.order_service import price_customisations

router = APIRouter(tags=["customers"])


# ---------- Cart sync ----------

def _active_cart(db: Session, user: User) -> Cart | None:
    return (db.query(Cart).filter_by(user_id=user.id, status="active")
            .order_by(Cart.id.desc()).first())


def _empty_cart(user: User) -> dict:
    return {"id": None, "user_id": user.id, "restaurant_id": None,
            "status": "empty", "items": []}


@router.get("/carts/me")
def get_my_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = _active_cart(db, user)
    return cart_out(cart) if cart else _empty_cart(user)


@router.post("/carts/me")
def sync_my_cart(data: CartSyncIn, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    restaurant = db.get(Restaurant, data.restaurant_id)
    if not restaurant or restaurant.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    cart = _active_cart(db, user)
    if cart and cart.restaurant_id != data.restaurant_id:
        cart.status = "abandoned"
        db.flush()
        cart = None
    if not cart:
        cart = Cart(user_id=user.id, restaurant_id=data.restaurant_id, status="active")
        db.add(cart)
        db.flush()
    if data.items is not None:
        for old in list(cart.items):
            db.delete(old)
        db.flush()
        for raw in data.items:
            item = db.get(MenuItem, raw.menu_item_id)
            if not item or item.deleted_at or item.restaurant_id != data.restaurant_id:
                raise HTTPException(
                    status_code=400,
                    detail=f"Menu item {raw.menu_item_id} not available for this restaurant")
            merged = dict(raw.customisations) if isinstance(raw.customisations, dict) else {}
            if raw.variant_id is not None:
                merged["variant_id"] = raw.variant_id
            if raw.addon_ids:
                merged["addon_ids"] = list(raw.addon_ids)
            delta, normalised = price_customisations(db, item, merged or None)
            db.add(CartItem(cart_id=cart.id, menu_item_id=item.id, quantity=raw.quantity,
                            customisations=json.dumps(normalised) if normalised else None,
                            unit_price_paise=item.price_paise + delta))
    db.commit()
    db.refresh(cart)
    return cart_out(cart)


@router.delete("/carts/me")
def clear_my_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = _active_cart(db, user)
    if cart:
        cart.status = "abandoned"
        db.commit()
    return {"cleared": True}


# ---------- Saved addresses ----------

def _address_out(a: CustomerAddress) -> dict:
    return {"id": a.id, "label": a.label, "address_line1": a.address_line1,
            "address_line2": a.address_line2, "city": a.city, "state": a.state,
            "pincode": a.pincode, "latitude": a.latitude, "longitude": a.longitude,
            "is_default": a.is_default}


@router.get("/customers/me/addresses")
def list_addresses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (db.query(CustomerAddress)
            .filter_by(user_id=user.id).filter(CustomerAddress.deleted_at.is_(None))
            .order_by(CustomerAddress.is_default.desc(), CustomerAddress.id).all())
    return [_address_out(a) for a in rows]


@router.post("/customers/me/addresses", status_code=201)
def create_address(data: CustomerAddressIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    if data.is_default:
        db.query(CustomerAddress).filter_by(user_id=user.id, is_default=True).update(
            {"is_default": False})
    addr = CustomerAddress(user_id=user.id, **data.model_dump())
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return _address_out(addr)


@router.patch("/customers/me/addresses/{aid}")
def update_address(aid: int, data: CustomerAddressUpdate,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    addr = db.get(CustomerAddress, aid)
    if not addr or addr.user_id != user.id or addr.deleted_at:
        raise HTTPException(status_code=404, detail="Address not found")
    updates = data.model_dump(exclude_unset=True)
    if updates.get("is_default"):
        db.query(CustomerAddress).filter_by(user_id=user.id, is_default=True).update(
            {"is_default": False})
    for k, v in updates.items():
        setattr(addr, k, v)
    db.commit()
    db.refresh(addr)
    return _address_out(addr)


@router.delete("/customers/me/addresses/{aid}")
def delete_address(aid: int, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    addr = db.get(CustomerAddress, aid)
    if not addr or addr.user_id != user.id or addr.deleted_at:
        raise HTTPException(status_code=404, detail="Address not found")
    addr.deleted_at = utcnow()
    addr.is_default = False
    db.commit()
    return {"deleted": True, "id": aid}


# ---------- Favourites ----------

@router.get("/customers/me/favourites")
def list_favourites(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(CustomerFavourite).filter_by(user_id=user.id).all()
    out = []
    for fav in rows:
        r = db.get(Restaurant, fav.restaurant_id)
        if not r or r.deleted_at:
            continue
        out.append({"restaurant_id": r.id, "name": r.name, "city": r.city,
                    "area": r.area, "cuisine_type": r.cuisine_type,
                    "image_url": r.image_url, "rating": r.rating,
                    "is_veg": r.is_veg})
    return out


@router.post("/customers/me/favourites", status_code=201)
def add_favourite(data: FavouriteIn, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    r = db.get(Restaurant, data.restaurant_id)
    if not r or r.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    existing = (db.query(CustomerFavourite)
                .filter_by(user_id=user.id, restaurant_id=data.restaurant_id).first())
    if existing:
        return {"favourited": True, "restaurant_id": data.restaurant_id}
    db.add(CustomerFavourite(user_id=user.id, restaurant_id=data.restaurant_id))
    db.commit()
    return {"favourited": True, "restaurant_id": data.restaurant_id}


@router.delete("/customers/me/favourites/{rid}")
def remove_favourite(rid: int, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    fav = (db.query(CustomerFavourite)
           .filter_by(user_id=user.id, restaurant_id=rid).first())
    if not fav:
        raise HTTPException(status_code=404, detail="Favourite not found")
    db.delete(fav)
    db.commit()
    return {"removed": True, "restaurant_id": rid}


# ---------- Favourite items (Phase 2) ----------

@router.get("/customers/me/favourite-items")
def list_favourite_items(user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    from app.models import CustomerFavouriteItem
    out = []
    for fav in db.query(CustomerFavouriteItem).filter_by(user_id=user.id).all():
        item = db.get(MenuItem, fav.menu_item_id)
        if not item or item.deleted_at:
            continue
        rest = db.get(Restaurant, item.restaurant_id)
        out.append({"menu_item_id": item.id, "name": item.name,
                    "description": item.description,
                    "price_paise": item.price_paise, "is_veg": item.is_veg,
                    "is_available": item.is_available,
                    "image_url": item.image_url,
                    "restaurant_id": item.restaurant_id,
                    "restaurant_name": rest.name if rest else None})
    return out


@router.post("/customers/me/favourite-items", status_code=201)
def add_favourite_item(data: dict, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    from app.models import CustomerFavouriteItem
    from app.schemas import FavouriteItemIn
    parsed = FavouriteItemIn(**data)
    item = db.get(MenuItem, parsed.menu_item_id)
    if not item or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found")
    existing = (db.query(CustomerFavouriteItem)
                .filter_by(user_id=user.id, menu_item_id=parsed.menu_item_id).first())
    if existing:
        return {"favourited": True, "menu_item_id": parsed.menu_item_id}
    db.add(CustomerFavouriteItem(user_id=user.id, menu_item_id=parsed.menu_item_id))
    db.commit()
    return {"favourited": True, "menu_item_id": parsed.menu_item_id}


@router.delete("/customers/me/favourite-items/{mid}")
def remove_favourite_item(mid: int, user: User = Depends(get_current_user),
                          db: Session = Depends(get_db)):
    from app.models import CustomerFavouriteItem
    fav = (db.query(CustomerFavouriteItem)
           .filter_by(user_id=user.id, menu_item_id=mid).first())
    if not fav:
        raise HTTPException(status_code=404, detail="Favourite item not found")
    db.delete(fav)
    db.commit()
    return {"removed": True, "menu_item_id": mid}


# ---------- My profile (Phase 2) ----------

@router.get("/customers/me/profile")
def get_my_profile(user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    profile = db.query(CustomerProfile).filter_by(user_id=user.id).first()
    return {"user_id": user.id, "email": user.email, "phone": user.phone,
            "full_name": user.full_name, "role": user.role,
            "display_name": profile.display_name if profile else None,
            "avatar_url": profile.avatar_url if profile else None,
            "dietary_preference": profile.dietary_preference if profile else None,
            "date_of_birth": profile.date_of_birth.isoformat() if profile and profile.date_of_birth else None}


@router.patch("/customers/me/profile")
def update_my_profile(data: dict, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    from app.schemas import CustomerProfileIn
    parsed = CustomerProfileIn(**data)
    profile = db.query(CustomerProfile).filter_by(user_id=user.id).first()
    if not profile:
        profile = CustomerProfile(user_id=user.id)
        db.add(profile)
    if parsed.display_name is not None:
        profile.display_name = parsed.display_name
        user.full_name = parsed.display_name
    if parsed.avatar_url is not None:
        profile.avatar_url = parsed.avatar_url
    if parsed.dietary_preference is not None:
        if parsed.dietary_preference not in ("veg", "non_veg", "vegan", "jain"):
            raise HTTPException(status_code=400,
                                detail="dietary_preference must be veg, non_veg, vegan or jain")
        profile.dietary_preference = parsed.dietary_preference
    if parsed.date_of_birth is not None:
        profile.date_of_birth = parsed.date_of_birth
    db.commit()
    db.refresh(profile)
    return {"user_id": user.id, "email": user.email, "phone": user.phone,
            "full_name": user.full_name,
            "display_name": profile.display_name, "avatar_url": profile.avatar_url,
            "dietary_preference": profile.dietary_preference,
            "date_of_birth": profile.date_of_birth.isoformat() if profile.date_of_birth else None}


# ---------- Account deletion ----------

@router.delete("/customers/me")
def delete_my_account(user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """Soft-delete + anonymise (app-store compliance). The row stays so
    orders/invoices (financial records) keep referential integrity, but
    the email, phone and name are replaced and the account can never log
    in again (is_active=False, deleted_at set, all sessions revoked)."""
    now = utcnow()
    log_audit(db, user.id, "customer.account_delete", "user", user.id,
              {"email_domain": (user.email or "").split("@")[-1]})
    user.email = f"deleted-{user.id}@deleted.nahiq.local"
    user.phone = None
    user.full_name = "Deleted user"
    user.password_hash = None
    user.is_active = False
    user.deleted_at = now
    db.query(UserSession).filter_by(user_id=user.id, revoked_at=None).update(
        {"revoked_at": now})
    db.query(CustomerAddress).filter_by(user_id=user.id).update(
        {"deleted_at": now, "is_default": False,
         "address_line1": None, "address_line2": None})
    db.query(CustomerFavourite).filter_by(user_id=user.id).delete()
    profile = db.query(CustomerProfile).filter_by(user_id=user.id).first()
    if profile:
        profile.display_name = None
        profile.avatar_url = None
        profile.date_of_birth = None
    db.commit()
    return {"deleted": True,
            "message": "Your account has been deleted and your profile anonymised."}
