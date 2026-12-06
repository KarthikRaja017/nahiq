"""Order service — creation (server-side totals, transactional slot
reservation, idempotency), the status state machine, and pickup OTP
verification. Routers stay thin; all rules live here.
"""
import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import generate_otp
from app.models import (Cart, ItemAddon, ItemVariant, MenuItem, Order, OrderItem,
                        OrderItemCustomization, OrderStatusHistory,
                        PickupPass, PickupReservation, PickupToken,
                        PickupVerification, Restaurant,
                        ScheduledPickupReservation)
from app.services import customisation as customisation_engine
from app.services import pickup_service
from app.services import ready_time
from app.services.compliance import fssai_expired
from app.services.coupons import validate_coupon

# Real state machine — anything not listed is rejected with 422.
TRANSITIONS = {
    "PENDING_ACCEPTANCE": {"ACCEPTED", "REJECTED", "CANCELLED"},
    "ACCEPTED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"READY", "CANCELLED"},
    "READY": {"COLLECTED"},  # COLLECTED only via pickup-verify, never via PATCH
    "COLLECTED": set(),
    "REJECTED": set(),
    "CANCELLED": set(),
    "REFUND_PENDING": {"REFUNDED", "CANCELLED"},
    "REFUNDED": set(),
}
TERMINAL = {"COLLECTED", "REJECTED", "CANCELLED", "REFUNDED"}


def _record_history(db, order, from_status, to_status, changed_by, reason=None):
    db.add(OrderStatusHistory(order_id=order.id, from_status=from_status,
                              to_status=to_status, changed_by=changed_by, reason=reason))


def _active_token(db, order_id):
    return (db.query(PickupToken).filter_by(order_id=order_id, is_used=False)
            .order_by(PickupToken.id.desc()).first())


def price_customisations(db: Session, item: MenuItem, customisations) -> tuple[int, dict | None]:
    """Server-side variant/add-on price delta (paise) for one menu item,
    plus the normalised customisations dict to store on the order/cart line.

    Accepted shapes (all resolved against the DB — a name/id that does not
    belong to this item, or is unavailable, is rejected with 400):
    - {"variant_id": 7} / {"variant_name": "Large"} / {"size": "Large"}
      (the mobile CustomiseSheet sends size/addOns names)
    - {"addon_ids": [3, 4]} / {"addon_names": [...]} / {"addOns": [...]}
    - {"customisations": {...}} is NOT expected here; callers pass the dict.
    Returns (delta_paise, normalised_dict_or_None)."""
    if not customisations:
        return 0, None
    if isinstance(customisations, str):
        try:
            customisations = json.loads(customisations)
        except ValueError:
            raise HTTPException(status_code=400, detail="customisations must be a JSON object")
    if not isinstance(customisations, dict):
        raise HTTPException(status_code=400, detail="customisations must be a JSON object")
    delta = 0
    normalised: dict = {}

    def _variant_by_id(vid):
        v = db.get(ItemVariant, vid)
        if not v or v.menu_item_id != item.id:
            raise HTTPException(status_code=400, detail=f"Variant {vid} is not available for {item.name}")
        if not v.is_available:
            raise HTTPException(status_code=400, detail=f"Variant {v.name} is unavailable")
        return v

    def _variant_by_name(name):
        v = (db.query(ItemVariant).filter_by(menu_item_id=item.id)
             .filter(ItemVariant.name.ilike(str(name).strip())).first())
        if not v:
            raise HTTPException(status_code=400, detail=f"Variant '{name}' is not available for {item.name}")
        if not v.is_available:
            raise HTTPException(status_code=400, detail=f"Variant {v.name} is unavailable")
        return v

    def _addon_by_id(aid):
        a = db.get(ItemAddon, aid)
        if not a or a.menu_item_id != item.id:
            raise HTTPException(status_code=400, detail=f"Add-on {aid} is not available for {item.name}")
        if not a.is_available:
            raise HTTPException(status_code=400, detail=f"Add-on {a.name} is unavailable")
        return a

    def _addon_by_name(name):
        a = (db.query(ItemAddon).filter_by(menu_item_id=item.id)
             .filter(ItemAddon.name.ilike(str(name).strip())).first())
        if not a:
            raise HTTPException(status_code=400, detail=f"Add-on '{name}' is not available for {item.name}")
        if not a.is_available:
            raise HTTPException(status_code=400, detail=f"Add-on {a.name} is unavailable")
        return a

    variant = None
    if customisations.get("variant_id") is not None:
        variant = _variant_by_id(customisations["variant_id"])
    elif customisations.get("variant_name"):
        variant = _variant_by_name(customisations["variant_name"])
    elif customisations.get("size"):
        variant = _variant_by_name(customisations["size"])
    if variant is not None:
        delta += variant.price_delta_paise or 0
        normalised["variant_id"] = variant.id
        normalised["variant_name"] = variant.name

    addon_ids = list(customisations.get("addon_ids") or [])
    addon_names = list(customisations.get("addon_names") or customisations.get("addOns") or [])
    if customisations.get("spice"):
        normalised["spice"] = customisations["spice"]
    seen_addons: set[int] = set()
    for aid in addon_ids:
        a = _addon_by_id(aid)
        if a.id not in seen_addons:
            delta += a.price_paise or 0
            seen_addons.add(a.id)
    resolved_names = []
    for name in addon_names:
        a = _addon_by_name(name)
        if a.id not in seen_addons:
            delta += a.price_paise or 0
            seen_addons.add(a.id)
        resolved_names.append(a.name)
    if seen_addons:
        normalised["addon_ids"] = sorted(seen_addons)
    if resolved_names:
        normalised["addon_names"] = resolved_names
    # Preserve any other client keys (e.g. notes) verbatim — they carry no price.
    for k, v in customisations.items():
        if k not in normalised and k not in ("variant_id", "variant_name", "size",
                                             "addon_ids", "addon_names", "addOns", "spice"):
            normalised[k] = v
    return delta, (normalised or None)


def _merge_customisations(item_in) -> dict | None:
    """Fold the structured variant_id/addon_ids fields into the free-form
    customisations dict so price_customisations sees one input."""
    customisations = item_in.customisations
    if isinstance(customisations, str):
        try:
            customisations = json.loads(customisations)
        except ValueError:
            customisations = None
    merged = dict(customisations) if isinstance(customisations, dict) else {}
    if getattr(item_in, "variant_id", None) is not None:
        merged["variant_id"] = item_in.variant_id
    if getattr(item_in, "addon_ids", None):
        merged["addon_ids"] = list(item_in.addon_ids)
    return merged or None


def create_order(db: Session, user, data, idempotency_key: str | None) -> Order:
    # Idempotency: same key + same user -> original order, no second charge/reservation.
    if idempotency_key:
        existing = db.query(Order).filter_by(user_id=user.id, idempotency_key=idempotency_key).first()
        if existing:
            return existing

    restaurant_id = data.restaurant_id
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant or restaurant.deleted_at:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    if fssai_expired(restaurant):
        raise HTTPException(
            status_code=422,
            detail="This restaurant's FSSAI licence has expired — orders are paused until it is renewed and re-verified")
    # Resolve items: from cart, or from the inline items list.
    raw_items = []
    cart = None
    if data.cart_id:
        cart = db.get(Cart, data.cart_id)
        if not cart or cart.user_id != user.id:
            raise HTTPException(status_code=404, detail="Cart not found")
        if cart.restaurant_id != restaurant_id:
            raise HTTPException(status_code=400, detail="Cart belongs to a different restaurant")
        raw_items = [{"menu_item_id": i.menu_item_id, "quantity": i.quantity,
                      "customisations": json.loads(i.customisations) if i.customisations else None}
                     for i in cart.items]
    elif data.items:
        raw_items = [{"menu_item_id": i.menu_item_id, "quantity": i.quantity,
                      "customisations": _merge_customisations(i)} for i in data.items]
    if not raw_items:
        raise HTTPException(status_code=400, detail="Order has no items")

    # Server recomputes totals from menu prices + variant/add-on deltas +
    # customisation-group deltas — never trusts client totals
    # (data.subtotal_paise / data.total_paise / per-item unit_price_paise
    # are ignored entirely).
    subtotal = 0
    lines = []
    max_prep = 0
    for raw in raw_items:
        item = db.get(MenuItem, raw["menu_item_id"])
        if not item or item.restaurant_id != restaurant_id or item.deleted_at:
            raise HTTPException(status_code=400, detail=f"Menu item {raw['menu_item_id']} not available for this restaurant")
        if not item.is_available:
            raise HTTPException(status_code=400, detail=f"Menu item {item.name} is unavailable")
        delta, normalised = price_customisations(db, item, raw.get("customisations"))
        # Phase 1 customisation groups: validated + priced server-side.
        group_delta, snapshots = customisation_engine.validate_and_price(
            db, item.id, item.name, raw.get("customisations"))
        delta += group_delta
        unit_price = item.price_paise + delta
        line_total = unit_price * raw["quantity"]
        subtotal += line_total
        max_prep = max(max_prep, item.prep_time_minutes or 0)
        lines.append((item, raw, unit_price, line_total, normalised, snapshots))
    # Coupon (if any) is validated server-side against the computed subtotal.
    discount = 0
    coupon = None
    coupon_code = (getattr(data, "coupon_code", None) or "").strip().upper() or None
    if coupon_code:
        coupon, discount = validate_coupon(db, coupon_code, restaurant_id, subtotal)
    discounted_subtotal = subtotal - discount
    gst = round(discounted_subtotal * settings.GST_RATE)
    total = discounted_subtotal + gst

    # Phase 1 pickup mode. Quick Pickup (default) needs no slot: the
    # ready-time engine decides whether the kitchen can meet it — an
    # unfulfillable Quick Pickup is refused with a suggested scheduled
    # time. Scheduled pickup requires a slot + time, revalidated against
    # the 15-minute window capacity.
    pickup_mode = (getattr(data, "pickup_mode", None) or "quick").lower()
    if pickup_mode not in ("quick", "scheduled"):
        raise HTTPException(status_code=400, detail="pickup_mode must be quick or scheduled")
    scheduled_at = getattr(data, "scheduled_pickup_at", None)
    if scheduled_at is not None and scheduled_at.tzinfo is None:
        scheduled_at = scheduled_at.replace(tzinfo=timezone.utc)
    if pickup_mode == "scheduled":
        if not data.pickup_slot_id or not scheduled_at:
            raise HTTPException(status_code=400,
                                detail="Scheduled pickup needs a pickup slot and a scheduled time")
        if scheduled_at <= datetime.now(timezone.utc) + timedelta(minutes=10):
            raise HTTPException(status_code=400,
                                detail="Scheduled pickup must be at least 10 minutes from now")
        if not ready_time.scheduled_window_has_capacity(db, restaurant, scheduled_at):
            raise HTTPException(status_code=409,
                                detail="That pickup window is full — please choose another time")
    else:
        estimate = ready_time.estimate_ready_time(
            db, restaurant, [{"menu_item_id": r["menu_item_id"], "quantity": r["quantity"]}
                             for r in raw_items])
        if not estimate["quick_pickup_available"]:
            raise HTTPException(
                status_code=422,
                detail="Quick Pickup is not available right now — the kitchen is at capacity. "
                       f"Try a scheduled pickup"
                       + (f" from {estimate['suggested_scheduled_time']}" if estimate["suggested_scheduled_time"] else ""))

    # One transaction: order + items + slot reservation + pickup token.
    order = Order(user_id=user.id, restaurant_id=restaurant_id, outlet_id=data.outlet_id,
                  cart_id=data.cart_id, pickup_slot_id=data.pickup_slot_id,
                  pickup_mode=pickup_mode, scheduled_pickup_at=scheduled_at,
                  status="PENDING_ACCEPTANCE", payment_status="PENDING",
                  payment_method=data.payment_method, subtotal_paise=subtotal,
                  discount_paise=discount, coupon_code=coupon_code,
                  gst_paise=gst, total_paise=total, idempotency_key=idempotency_key)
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
        # Snapshot rows are written per order line (names + prices frozen).
        if snapshots:
            customisation_engine.save_snapshots(db, oi.id, snapshots, raw["quantity"])
    if coupon is not None:
        # Increment inside the transaction: a later failure (e.g. slot full)
        # rolls the whole order — and this increment — back.
        coupon.used_count = (coupon.used_count or 0) + 1
    # Raises 409 if the slot is full — whole transaction rolls back.
    # Quick Pickup has no slot to reserve.
    if data.pickup_slot_id:
        pickup_service.reserve_slot(db, data.pickup_slot_id, order.id, restaurant_id)
    if pickup_mode == "scheduled" and scheduled_at is not None:
        ready_time.reserve_scheduled(db, order.id, restaurant_id, scheduled_at)
    # Pickup OTP: created now; expiry is refreshed to now+15min when READY.
    db.add(PickupToken(order_id=order.id, code=generate_otp(),
                       expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.PICKUP_TOKEN_TTL_MINUTES)))
    _record_history(db, order, None, "PENDING_ACCEPTANCE", user.id)
    if cart:
        cart.status = "checked_out"
    db.flush()
    db.refresh(order)
    return order


def transition_status(db: Session, order: Order, new_status: str, user, reason: str | None = None) -> Order:
    if new_status == "COLLECTED":
        raise HTTPException(status_code=422,
                            detail="COLLECTED requires pickup verification — use POST /orders/{id}/pickup-verify")
    allowed = TRANSITIONS.get(order.status, set())
    # Refund path: any non-terminal order may go REFUND_PENDING -> REFUNDED.
    if new_status == "REFUND_PENDING" and order.status not in TERMINAL:
        allowed = allowed | {"REFUND_PENDING"}
    if new_status not in allowed:
        raise HTTPException(status_code=422,
                            detail=f"Invalid transition {order.status} -> {new_status}")
    old = order.status
    order.status = new_status
    if new_status == "REJECTED":
        order.rejection_reason = reason
    if new_status == "CANCELLED":
        order.cancellation_reason = reason
    _record_history(db, order, old, new_status, user.id, reason)
    if new_status in ("REJECTED", "CANCELLED"):
        pickup_service.release_slot(db, order.id)
        for row in (db.query(ScheduledPickupReservation)
                    .filter_by(order_id=order.id, status="reserved").all()):
            row.status = "released"
        db.flush()
    if new_status == "READY":
        # Pickup OTP becomes live now: fresh code, 15-minute expiry.
        token = _active_token(db, order.id)
        if token:
            token.code = generate_otp()
            token.expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.PICKUP_TOKEN_TTL_MINUTES)
    db.flush()
    db.refresh(order)
    return order


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def issue_pickup_pass(db: Session, order: Order, user) -> dict:
    """Issue (or re-issue) the single-use Quick Pickup Pass for a READY
    order: a QR token + an OTP. Only SHA-256 hashes are stored; the raw
    values are returned once and never stored. Re-issuing invalidates
    any previous unused pass for the order. The OTP is also written to
    the active PickupToken so the OTP channel shows the same code."""
    if order.status != "READY":
        raise HTTPException(status_code=400,
                            detail=f"Order is {order.status} — a pickup pass is issued only when READY")
    qr_token = secrets.token_urlsafe(24)
    otp = generate_otp()
    for old in (db.query(PickupPass).filter_by(order_id=order.id)
                .filter(PickupPass.used_at.is_(None)).all()):
        db.delete(old)
    db.add(PickupPass(order_id=order.id, qr_token_hash=_hash(qr_token),
                      otp_hash=_hash(otp), method="qr"))
    token = _active_token(db, order.id)
    if token:
        token.code = otp
        token.expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.PICKUP_TOKEN_TTL_MINUTES)
    db.flush()
    return {"order_id": order.id, "qr_token": qr_token, "otp": otp,
            "expires_at": (token.expires_at.isoformat() if token else None)}


def verify_pickup_qr(db: Session, order: Order, qr_token: str, verified_by) -> Order:
    """Verify a Quick Pickup Pass by QR token. Single-use: the pass is
    consumed and the order leaves READY, so any second attempt — same
    token or a new one — is rejected."""
    if order.status != "READY":
        raise HTTPException(status_code=400, detail=f"Order is {order.status}, not READY for pickup")
    token_hash = _hash(qr_token)
    passed = (db.query(PickupPass).filter_by(order_id=order.id, qr_token_hash=token_hash)
              .order_by(PickupPass.id.desc()).first())
    if not passed or passed.used_at is not None:
        raise HTTPException(status_code=400, detail="Invalid or already-used pickup pass")
    now = datetime.now(timezone.utc)
    passed.used_at = now
    passed.verified_by = verified_by.id
    passed.method = "qr"
    token = _active_token(db, order.id)
    if token:
        token.is_used = True
        token.used_at = now
    old = order.status
    order.status = "COLLECTED"
    _record_history(db, order, old, "COLLECTED", verified_by.id)
    reservation = db.query(PickupReservation).filter_by(order_id=order.id, status="reserved").first()
    if reservation:
        reservation.status = "fulfilled"
    for row in (db.query(ScheduledPickupReservation)
                .filter_by(order_id=order.id, status="reserved").all()):
        row.status = "fulfilled"
    db.flush()
    db.refresh(order)
    return order


def verify_pickup(db: Session, order: Order, otp: str, verified_by) -> Order:
    if order.status != "READY":
        raise HTTPException(status_code=400, detail=f"Order is {order.status}, not READY for pickup")
    token = _active_token(db, order.id)
    if not token:
        raise HTTPException(status_code=400, detail="No active pickup token for this order")
    now = datetime.now(timezone.utc)
    expires = token.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if now > expires:
        raise HTTPException(status_code=410, detail="Pickup OTP expired")
    if token.code != otp:
        raise HTTPException(status_code=400, detail="Invalid pickup OTP")
    token.is_used = True
    token.used_at = now
    db.add(PickupVerification(order_id=order.id, token_id=token.id,
                              verified_by=verified_by.id, method="otp", verified_at=now))
    # Consume any unused QR pass for this order as well — one pickup,
    # one verification, whichever channel was used.
    for passed in (db.query(PickupPass).filter_by(order_id=order.id)
                   .filter(PickupPass.used_at.is_(None)).all()):
        passed.used_at = now
        passed.verified_by = verified_by.id
    old = order.status
    order.status = "COLLECTED"
    _record_history(db, order, old, "COLLECTED", verified_by.id)
    reservation = db.query(PickupReservation).filter_by(order_id=order.id, status="reserved").first()
    if reservation:
        reservation.status = "fulfilled"
    for row in (db.query(ScheduledPickupReservation)
                .filter_by(order_id=order.id, status="reserved").all()):
        row.status = "fulfilled"
    db.flush()
    db.refresh(order)
    return order
