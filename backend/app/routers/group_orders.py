"""Phase 3 Group Ordering.

One customer creates a shared order for a restaurant and shares the link
/app/group/{token} (mobile) or /group/{token}. Rules, all enforced server-side:
  * VIEW is public (no login) — participants can see the restaurant, items
    and deadline, but contributor names are shown first-name only.
  * ADDING items requires login (never anonymous checkout: the organiser
    checks out and pays once, from their own account).
  * Every add re-validates like a normal order line: restaurant availability
    (verified/active/open, FSSAI, not paused), item availability, current
    price, customisation options — via order_service.price_lines.
  * Deadline enforcement: adds blocked after deadline_at, and after the
    organiser checks out (status LOCKED).
  * Status: OPEN -> LOCKED (organiser checks out) -> the created order then
    follows the normal order flow (PENDING_ACCEPTANCE -> ...).
  * Prices are re-priced at checkout (current menu prices); the order lines
    snapshot the checkout prices, so later menu edits never rewrite history.
"""
import json
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import GroupOrder, GroupOrderItem, MenuItem, Restaurant, User
from app.schemas import (GroupOrderCheckoutIn, GroupOrderCreate,
                         GroupOrderItemAdd, OrderCreate, OrderItemIn)
from app.services import geo_service, order_service
from app.services.compliance import fssai_expired

router = APIRouter(prefix="/group-orders", tags=["group-orders"])


def _item_out(db, gi: GroupOrderItem) -> dict:
    user = db.get(User, gi.user_id)
    return {"id": gi.id, "menu_item_id": gi.menu_item_id,
            "item_name": gi.item_name_snapshot,
            "unit_price_paise": gi.unit_price_paise, "quantity": gi.quantity,
            "customisations": json.loads(gi.customisations) if gi.customisations else None,
            "added_by": (user.full_name or user.email or "").split(" ")[0] if user else "?",
            "added_by_user_id": gi.user_id,
            "created_at": gi.created_at.isoformat() if gi.created_at else None}


def _out(db, g: GroupOrder) -> dict:
    items = (db.query(GroupOrderItem).filter_by(group_order_id=g.id)
             .order_by(GroupOrderItem.id).all())
    total = sum(i.unit_price_paise * i.quantity for i in items)
    org = db.get(User, g.organiser_id)
    rest = db.get(Restaurant, g.restaurant_id)
    return {"id": g.id, "token": g.token, "restaurant_id": g.restaurant_id,
            "restaurant_name": rest.name if rest else None,
            "organiser_id": g.organiser_id,
            "organiser_name": (org.full_name or org.email or "").split(" ")[0] if org else "?",
            "title": g.title, "deadline_at": g.deadline_at.isoformat() if g.deadline_at else None,
            "status": g.status, "order_id": g.order_id,
            "share_path": f"/group/{g.token}",
            "items": [_item_out(db, i) for i in items],
            "item_count": len(items),
            "estimated_total_paise": total,
            "payment_note": "The organiser pays once for the whole group order at checkout.",
            "created_at": g.created_at.isoformat() if g.created_at else None}


def _get_by_token(db, token: str) -> GroupOrder:
    g = db.query(GroupOrder).filter_by(token=token).first()
    if not g:
        raise HTTPException(status_code=404, detail="Group order not found")
    return g


def _check_restaurant_available(db, restaurant: Restaurant):
    if not restaurant or restaurant.deleted_at or not restaurant.is_active or not restaurant.is_verified:
        raise HTTPException(status_code=422, detail="This restaurant is not taking orders right now")
    if fssai_expired(restaurant):
        raise HTTPException(status_code=422, detail="This restaurant's FSSAI licence has expired — orders are paused")
    cap = db.query(__import__("app.models", fromlist=["KitchenCapacity"]).KitchenCapacity).filter_by(restaurant_id=restaurant.id).first()
    if cap and cap.ordering_paused:
        raise HTTPException(status_code=422,
                            detail=cap.pause_message or "Ordering is paused at this restaurant right now")


@router.post("", status_code=201)
def create_group_order(data: GroupOrderCreate, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    restaurant = db.get(Restaurant, data.restaurant_id)
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    deadline = data.deadline_at
    if deadline.tzinfo is None:
        deadline = deadline.replace(tzinfo=timezone.utc)
    if deadline <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="deadline_at must be in the future")
    _check_restaurant_available(db, restaurant)
    g = GroupOrder(token=secrets.token_urlsafe(16), restaurant_id=restaurant.id,
                   organiser_id=user.id, title=data.title, deadline_at=deadline, status="OPEN")
    db.add(g)
    db.commit()
    db.refresh(g)
    return _out(db, g)


@router.get("/mine")
def my_group_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (db.query(GroupOrder).filter_by(organiser_id=user.id)
            .order_by(GroupOrder.id.desc()).all())
    return [_out(db, g) for g in rows]


@router.get("/{token}")
def view_group_order(token: str, db: Session = Depends(get_db)):
    """Public view — no login required to VIEW."""
    return _out(db, _get_by_token(db, token))


@router.post("/{token}/items", status_code=201)
def add_group_item(token: str, data: GroupOrderItemAdd,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Adding requires login. Validated exactly like a normal order line."""
    g = _get_by_token(db, token)
    if g.status != "OPEN":
        raise HTTPException(status_code=409,
                            detail=f"This group order is {g.status} — no more items can be added")
    deadline = g.deadline_at
    if deadline.tzinfo is None:
        deadline = deadline.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > deadline:
        raise HTTPException(status_code=409, detail="The group order deadline has passed")
    restaurant = db.get(Restaurant, g.restaurant_id)
    _check_restaurant_available(db, restaurant)
    # price_lines validates item availability, current price and
    # customisation options (variants/add-ons/groups) server-side.
    lines, _subtotal, _prep = order_service.price_lines(
        db, g.restaurant_id,
        [{"menu_item_id": data.menu_item_id, "quantity": data.quantity,
          "customisations": data.customisations}])
    item, _raw, unit_price, _lt, normalised, _snaps = lines[0]
    gi = GroupOrderItem(group_order_id=g.id, user_id=user.id,
                        menu_item_id=item.id, item_name_snapshot=item.name,
                        unit_price_paise=unit_price, quantity=data.quantity,
                        customisations=json.dumps(normalised) if normalised else None)
    db.add(gi)
    db.commit()
    db.refresh(gi)
    return _item_out(db, gi)


@router.delete("/{token}/items/{item_id}")
def remove_group_item(token: str, item_id: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    g = _get_by_token(db, token)
    if g.organiser_id != user.id:
        raise HTTPException(status_code=403, detail="Only the organiser can remove items")
    if g.status != "OPEN":
        raise HTTPException(status_code=409, detail=f"This group order is {g.status}")
    gi = db.get(GroupOrderItem, item_id)
    if not gi or gi.group_order_id != g.id:
        raise HTTPException(status_code=404, detail="Item not found in this group order")
    db.delete(gi)
    db.commit()
    return {"removed": True, "id": item_id}


@router.post("/{token}/checkout", status_code=201)
def checkout_group_order(token: str, data: GroupOrderCheckoutIn,
                         user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    """Organiser-only checkout: aggregates all contributions, re-prices
    server-side at current menu prices, creates one normal order and
    locks the group. The organiser pays once."""
    g = _get_by_token(db, token)
    if g.organiser_id != user.id:
        raise HTTPException(status_code=403, detail="Only the organiser can check out this group order")
    if g.status != "OPEN":
        raise HTTPException(status_code=409, detail=f"This group order is already {g.status}")
    deadline = g.deadline_at
    if deadline.tzinfo is None:
        deadline = deadline.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > deadline:
        raise HTTPException(status_code=409, detail="The group order deadline has passed")
    items = (db.query(GroupOrderItem).filter_by(group_order_id=g.id)
             .order_by(GroupOrderItem.id).all())
    if not items:
        raise HTTPException(status_code=400, detail="This group order has no items yet")
    # Aggregate identical lines (same item + same customisations).
    agg: dict[str, dict] = {}
    for gi in items:
        key = f"{gi.menu_item_id}|{gi.customisations or ''}"
        if key not in agg:
            cust = json.loads(gi.customisations) if gi.customisations else None
            agg[key] = {"menu_item_id": gi.menu_item_id, "quantity": 0,
                        "customisations": cust}
        agg[key]["quantity"] += gi.quantity
    order_items = [OrderItemIn(menu_item_id=v["menu_item_id"], quantity=v["quantity"],
                               customisations=v["customisations"]) for v in agg.values()]
    order_data = OrderCreate(restaurant_id=g.restaurant_id, items=order_items,
                             payment_method=data.payment_method,
                             pickup_mode=data.pickup_mode,
                             scheduled_pickup_at=data.scheduled_pickup_at,
                             pickup_slot_id=data.pickup_slot_id)
    try:
        order = order_service.create_order(db, user, order_data,
                                           idempotency_key=f"group-{g.token}")
    except HTTPException:
        db.rollback()
        raise
    g.status = "LOCKED"
    g.order_id = order.id
    db.commit()
    db.refresh(order)
    from app.routers.orders import _out as _order_out
    return {"group_order": _out(db, g), "order": _order_out(db, order)}


@router.post("/{token}/cancel")
def cancel_group_order(token: str, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    g = _get_by_token(db, token)
    if g.organiser_id != user.id:
        raise HTTPException(status_code=403, detail="Only the organiser can cancel this group order")
    if g.status != "OPEN":
        raise HTTPException(status_code=409, detail=f"This group order is already {g.status}")
    g.status = "CANCELLED"
    db.commit()
    return _out(db, g)
