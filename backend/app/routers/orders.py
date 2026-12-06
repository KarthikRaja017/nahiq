"""Orders — scoped reads, status state machine, pickup OTP verification."""
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_order, can_access_restaurant,
                           get_current_user, log_audit, visible_restaurant_ids)
from app.core.rate_limit import ORDER_CREATE_LIMIT, limiter
from app.models import (Invoice, Order, OrderItemCustomization, OrderStatusHistory,
                        PickupToken, User)
from app.schemas import OrderCreate, OrderStatusUpdate, PickupQrVerifyIn, PickupVerifyIn
from app.serializers import order_out
from app.services import order_service
from app.services import webhooks as webhook_service
from app.services.invoices import (generate_order_invoice, invoice_html,
                                   invoice_out)

router = APIRouter(prefix="/orders", tags=["orders"])


def _snapshots(db, order):
    """Frozen customisation selections per order line (Phase 1)."""
    out = {}
    ids = [i.id for i in order.items]
    if not ids:
        return out
    rows = db.query(OrderItemCustomization).filter(
        OrderItemCustomization.order_item_id.in_(ids)).all()
    for row in rows:
        out.setdefault(row.order_item_id, []).append(
            {"group_name": row.group_name, "option_name": row.option_name,
             "extra_price_paise": row.extra_price_paise, "quantity": row.quantity})
    return out


def _out(db, order, pickup_otp=None):
    out = order_out(order, pickup_otp=pickup_otp, item_customisations=_snapshots(db, order))
    # Thumbnails for order history / tracking: current menu-item image.
    from app.models import MenuItem
    ids = [i.get("menu_item_id") for i in out["items"] if i.get("menu_item_id")]
    if ids:
        images = {m.id: m.image_url for m in
                  db.query(MenuItem).filter(MenuItem.id.in_(ids)).all()}
        for it in out["items"]:
            it["image_url"] = images.get(it.get("menu_item_id"))
    return out


def _can_read_order(user: User, order: Order, db: Session) -> bool:
    return can_access_order(db, user, order)


def _order_or_404(db, oid):
    order = db.get(Order, oid)
    if not order or order.deleted_at:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


def _active_otp(db, order_id):
    token = (db.query(PickupToken).filter_by(order_id=order_id, is_used=False)
             .order_by(PickupToken.id.desc()).first())
    return token.code if token else None


@router.post("", status_code=201)
@limiter.limit(ORDER_CREATE_LIMIT)
def create_order(request: Request, data: OrderCreate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db),
                 idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
    key = idempotency_key or data.idempotency_key
    try:
        order = order_service.create_order(db, user, data, key)
        # Phase 4 (Scale): outbound webhook outbox — order.created is
        # enqueued in the same transaction as the order.
        webhook_service.enqueue_order_event(db, order, "order.created")
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(order)
    return _out(db, order, pickup_otp=_active_otp(db, order.id))


@router.get("")
def list_orders(mine: bool = False, restaurant_id: int | None = None,
                outlet_id: int | None = None,
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(Order).filter(Order.deleted_at.is_(None))
    if outlet_id is not None:
        query = query.filter_by(outlet_id=outlet_id)
    if user.role == "customer":
        # Customers only ever see their own orders.
        query = query.filter_by(user_id=user.id)
        if restaurant_id:
            query = query.filter_by(restaurant_id=restaurant_id)
    else:
        visible = visible_restaurant_ids(db, user)
        if visible is not None:  # Super Admin sees everything
            if not visible:
                query = query.filter(False)
            else:
                query = query.filter(Order.restaurant_id.in_(visible))
        if restaurant_id:
            if not can_access_restaurant(db, user, restaurant_id):
                raise HTTPException(status_code=403, detail="Not allowed to access this restaurant")
            query = query.filter_by(restaurant_id=restaurant_id)
        if mine:
            query = query.filter_by(user_id=user.id)
    orders = query.order_by(Order.id.desc()).all()
    return [_out(db, o) for o in orders]


@router.post("/preview")
def preview_order(data: dict, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    """Server totals for checkout display — subtotal, discount, GST at
    the server's rate and total. Creates nothing; the client must never
    compute GST itself (the old 5%-hardcoded display is gone)."""
    import json as _json
    restaurant_id = data.get("restaurant_id")
    if not restaurant_id:
        raise HTTPException(status_code=400, detail="restaurant_id is required")
    raw_items = []
    for raw in data.get("items") or []:
        customisations = raw.get("customisations")
        if isinstance(customisations, str):
            try:
                customisations = _json.loads(customisations)
            except ValueError:
                customisations = None
        merged = dict(customisations) if isinstance(customisations, dict) else {}
        if raw.get("variant_id") is not None:
            merged["variant_id"] = raw["variant_id"]
        if raw.get("addon_ids"):
            merged["addon_ids"] = list(raw["addon_ids"])
        raw_items.append({"menu_item_id": raw["menu_item_id"],
                          "quantity": raw.get("quantity", 1),
                          "customisations": merged or None})
    if not raw_items:
        raise HTTPException(status_code=400, detail="Order has no items")
    return order_service.preview_totals(
        db, user, restaurant_id, raw_items,
        coupon_code=(data.get("coupon_code") or "").strip().upper() or None,
        offer_id=data.get("offer_id"),
        outlet_id=data.get("outlet_id"),
        points_redeemed=int(data.get("points_redeemed") or 0))


@router.get("/{oid}/reorder-preview")
def reorder_preview(oid: int, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    """Re-check a past order against today's menu before reordering:
    availability, current prices and customisation options, with the
    exact diff per line. Only the customer who placed it may preview."""
    order = _order_or_404(db, oid)
    if order.user_id != user.id and user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Not allowed to reorder this order")
    return order_service.reorder_preview(db, user, order)


@router.get("/{oid}/invoice")
def get_order_invoice(oid: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """GST invoice for an order (JSON). Generated when the order reaches
    PAID; a PAID order without one gets it generated on demand."""
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to read this order")
    inv = db.query(Invoice).filter_by(order_id=oid, invoice_type="order").first()
    if not inv and order.payment_status == "PAID":
        inv = generate_order_invoice(db, order)
        db.commit()
    if not inv:
        raise HTTPException(status_code=404,
                            detail="Invoice not available yet — it is generated when the order is paid")
    return invoice_out(db, inv)


@router.get("/{oid}/invoice/html", response_class=HTMLResponse)
def get_order_invoice_html(oid: int, user: User = Depends(get_current_user),
                           db: Session = Depends(get_db)):
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to read this order")
    inv = db.query(Invoice).filter_by(order_id=oid, invoice_type="order").first()
    if not inv and order.payment_status == "PAID":
        inv = generate_order_invoice(db, order)
        db.commit()
    if not inv:
        raise HTTPException(status_code=404,
                            detail="Invoice not available yet — it is generated when the order is paid")
    return invoice_html(db, inv)


@router.get("/{oid}")
def get_order(oid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to read this order")
    otp = _active_otp(db, order.id) if (order.user_id == user.id or user.role == SUPER_ADMIN) else None
    return _out(db, order, pickup_otp=otp)


@router.patch("/{oid}/status")
def update_status(oid: int, data: OrderStatusUpdate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    order = _order_or_404(db, oid)
    # Customers may cancel their own order; staff in scope (Super Admin, the
    # City Manager of this city, the mapped KAM, the shop owner) manage the rest.
    allowed = False
    if user.role == SUPER_ADMIN or can_access_restaurant(db, user, order.restaurant_id):
        allowed = True
    if order.user_id == user.id and data.status == "CANCELLED" and order.status in ("PENDING_ACCEPTANCE", "ACCEPTED"):
        allowed = True
    if not allowed:
        raise HTTPException(status_code=403, detail="Not allowed to update this order")
    try:
        order = order_service.transition_status(db, order, data.status, user, data.reason)
        if data.status in ("REJECTED", "CANCELLED") or data.status.startswith("REFUND"):
            log_audit(db, user.id, f"order.{data.status.lower()}", "order", oid,
                      {"status": data.status, "reason": data.reason})
        # Phase 4 (Scale): outbound webhook events for status changes.
        _events = {"ACCEPTED": "order.accepted", "READY": "order.ready",
                   "CANCELLED": "order.cancelled", "REJECTED": "order.cancelled"}
        if data.status in _events:
            webhook_service.enqueue_order_event(db, order, _events[data.status])
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(order)
    return _out(db, order)


@router.post("/{oid}/pickup-verify")
def pickup_verify(oid: int, data: PickupVerifyIn, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to verify this order")
    try:
        order = order_service.verify_pickup(db, order, data.otp, user)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(order)
    return _out(db, order)


@router.post("/{oid}/pickup-pass", status_code=201)
def issue_pickup_pass(oid: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """Issue the single-use Quick Pickup Pass (QR token + OTP) for a READY
    order. The raw values are returned ONCE — only hashes are stored.
    The customer (owner) or staff in scope may issue it."""
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to issue a pickup pass for this order")
    try:
        result = order_service.issue_pickup_pass(db, order, user)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    return result


@router.post("/{oid}/pickup-verify-qr")
def pickup_verify_qr(oid: int, data: PickupQrVerifyIn, user: User = Depends(get_current_user),
                     db: Session = Depends(get_db)):
    """Staff verifies a pickup by scanning the customer's QR pass.
    Single-use: a second attempt with the same (or any) token is
    rejected once the order leaves READY."""
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to verify this order")
    try:
        order = order_service.verify_pickup_qr(db, order, data.qr_token, user)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(order)
    return _out(db, order)


@router.get("/{oid}/history")
def order_history(oid: int, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    order = _order_or_404(db, oid)
    if not _can_read_order(user, order, db):
        raise HTTPException(status_code=403, detail="Not allowed to read this order")
    rows = (db.query(OrderStatusHistory).filter_by(order_id=oid)
            .order_by(OrderStatusHistory.id).all())
    return [{"id": r.id, "from_status": r.from_status, "to_status": r.to_status,
             "changed_by": r.changed_by, "reason": r.reason,
             "created_at": r.created_at.isoformat() if r.created_at else None}
            for r in rows]
