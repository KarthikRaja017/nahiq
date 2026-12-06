"""Phase 4 (Scale) — aggregator intake.

A signed inbound webhook (see docs/integrations.md) that accepts an
order.created payload from an aggregator, validates the HMAC signature,
dedupes by (aggregator, external_order_id), prices every line from
NahiQ's own menu (the aggregator's prices are ignored — NahiQ's menu
is the price of record), and lands the order as PENDING_ACCEPTANCE,
waiting for the restaurant to accept it. This is a generic route; it
is NOT a live Zomato/Swiggy integration.
"""
import json
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import (AggregatorOrder, Order, OrderItem, PickupToken,
                        Restaurant)
from app.core.security import generate_otp
from app.services import order_service


def create_aggregator_order(db: Session, restaurant: Restaurant, aggregator: str,
                            external_order_id: str, payload: dict) -> tuple[Order, bool]:
    """Returns (order, is_duplicate). Raises 400 on a bad payload."""
    existing = (db.query(AggregatorOrder)
                .filter_by(aggregator=aggregator, external_order_id=external_order_id).first())
    if existing:
        order = db.get(Order, existing.order_id) if existing.order_id else None
        if order:
            return order, True
        raise HTTPException(status_code=409, detail="Duplicate external order id (no order attached)")

    customer_id = payload.get("customer_user_id")
    items_in = payload.get("items") or []
    if not customer_id or not items_in:
        raise HTTPException(status_code=400, detail="customer_user_id and items are required")
    raw_items = [{"menu_item_id": i.get("menu_item_id"), "quantity": int(i.get("quantity", 1)),
                  "customisations": i.get("customisations")}
                 for i in items_in]
    # Server-side pricing from NahiQ's menu; aggregator prices ignored.
    lines, subtotal, _prep = order_service.price_lines(db, restaurant.id, raw_items)
    gst = round(subtotal * settings.GST_RATE)
    total = subtotal + gst
    order = Order(user_id=customer_id, restaurant_id=restaurant.id,
                  outlet_id=payload.get("outlet_id"),
                  status="PENDING_ACCEPTANCE", payment_status="PENDING",
                  payment_method=payload.get("payment_method", "UPI"),
                  subtotal_paise=subtotal, discount_paise=0, gst_paise=gst,
                  total_paise=total, pickup_mode="quick", source="aggregator")
    db.add(order)
    db.flush()
    for item, raw, unit_price, line_total, normalised, snapshots in lines:
        oi = OrderItem(order_id=order.id, menu_item_id=item.id,
                       item_name_snapshot=item.name, unit_price_paise=unit_price,
                       quantity=raw["quantity"],
                       customisations=json.dumps(normalised) if normalised else None,
                       line_total_paise=line_total)
        db.add(oi)
        db.flush()
        if snapshots:
            from app.services import customisation as customisation_engine
            customisation_engine.save_snapshots(db, oi.id, snapshots, raw["quantity"])
    db.add(PickupToken(order_id=order.id, code=generate_otp(),
                       expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.PICKUP_TOKEN_TTL_MINUTES)))
    db.add(AggregatorOrder(aggregator=aggregator, external_order_id=external_order_id,
                           restaurant_id=restaurant.id, order_id=order.id,
                           payload=json.dumps(payload), status="accepted"))
    db.flush()
    return order, False
