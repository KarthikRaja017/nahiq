"""Orders — scoped reads, status state machine, pickup OTP verification."""
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_order, can_access_restaurant,
                           get_current_user, log_audit, visible_restaurant_ids)
from app.core.rate_limit import ORDER_CREATE_LIMIT, limiter
from app.models import Invoice, Order, PickupToken, User
from app.schemas import OrderCreate, OrderStatusUpdate, PickupVerifyIn
from app.serializers import order_out
from app.services import order_service
from app.services.invoices import (generate_order_invoice, invoice_html,
                                   invoice_out)

router = APIRouter(prefix="/orders", tags=["orders"])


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
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(order)
    return order_out(order, pickup_otp=_active_otp(db, order.id))


@router.get("")
def list_orders(mine: bool = False, restaurant_id: int | None = None,
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(Order).filter(Order.deleted_at.is_(None))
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
    return [order_out(o) for o in orders]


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
    return order_out(order, pickup_otp=otp)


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
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(order)
    return order_out(order)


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
    return order_out(order)
