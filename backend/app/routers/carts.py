"""Carts — single-restaurant only."""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import Cart, CartItem, MenuItem, User
from app.schemas import CartCreate, CartItemCreate
from app.serializers import cart_out
from app.services.order_service import price_customisations

router = APIRouter(prefix="/carts", tags=["carts"])


@router.post("", status_code=201)
def create_cart(data: CartCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = Cart(user_id=user.id, restaurant_id=data.restaurant_id, status="active")
    db.add(cart)
    db.commit()
    db.refresh(cart)
    return cart_out(cart)


@router.get("/{cid}")
def get_cart(cid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = db.get(Cart, cid)
    if not cart or cart.user_id != user.id:
        raise HTTPException(status_code=404, detail="Cart not found")
    return cart_out(cart)


@router.post("/{cid}/items", status_code=201)
def add_item(cid: int, data: CartItemCreate, user: User = Depends(get_current_user),
             db: Session = Depends(get_db)):
    cart = db.get(Cart, cid)
    if not cart or cart.user_id != user.id:
        raise HTTPException(status_code=404, detail="Cart not found")
    if cart.status != "active":
        raise HTTPException(status_code=400, detail="Cart is no longer active")
    item = db.get(MenuItem, data.menu_item_id)
    if not item or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found")
    # Single-restaurant carts only.
    if item.restaurant_id != cart.restaurant_id:
        raise HTTPException(status_code=400, detail="Cart can only contain items from one restaurant")
    # Phase 4 — server-side variant/add-on pricing (same helper as orders).
    delta, normalised = price_customisations(db, item, data.customisations)
    unit_price = item.price_paise + delta
    existing = (db.query(CartItem).filter_by(cart_id=cid, menu_item_id=item.id)
                .filter(CartItem.customisations == (json.dumps(normalised) if normalised else None)).first())
    if existing:
        existing.quantity += data.quantity
        db.commit()
        db.refresh(cart)
        return cart_out(cart)
    db.add(CartItem(cart_id=cid, menu_item_id=item.id, quantity=data.quantity,
                    customisations=json.dumps(normalised) if normalised else None,
                    unit_price_paise=unit_price))
    db.commit()
    db.refresh(cart)
    return cart_out(cart)
