"""Settlement ledger APIs.

Admin (super_admin = platform owner, the only role that pays out):
  GET  /admin/settlements?status=&restaurant_id=&week_start=YYYY-MM-DD
  GET  /admin/settlements/summary          per-restaurant payable totals,
                                            grouped by settlement week
                                            (weekly cycle, Mon-Sun IST)
  POST /admin/settlements/{id}/mark-paid   {payout_reference, paid_at?, notes?}

Restaurant (shop owner, own restaurants only; limited staff refused):
  GET  /settlements/me?restaurant_id=      summary + ledger rows

Scope is enforced server-side via visible_restaurant_ids — a shop owner
asking for another restaurant's settlements gets 403, never data.
"""
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (forbid_limited_restaurant_staff, get_current_user,
                           log_audit, require_super_admin,
                           visible_restaurant_ids)
from app.models import Restaurant, RestaurantSettlement, User
from app.services import settlements as svc

router = APIRouter(tags=["settlements"])


def _rows(db: Session, restaurant_ids: set[int] | None = None,
          status: str | None = None) -> list[RestaurantSettlement]:
    q = db.query(RestaurantSettlement)
    if restaurant_ids is not None:
        if not restaurant_ids:
            return []
        q = q.filter(RestaurantSettlement.restaurant_id.in_(restaurant_ids))
    if status:
        q = q.filter(RestaurantSettlement.status == status.upper())
    return q.order_by(RestaurantSettlement.created_at.desc(),
                      RestaurantSettlement.id.desc()).all()


@router.get("/admin/settlements")
def admin_list_settlements(status: str | None = None,
                           restaurant_id: int | None = None,
                           week_start: str | None = None,
                           user: User = Depends(require_super_admin),
                           db: Session = Depends(get_db)):
    rows = _rows(db, {restaurant_id} if restaurant_id else None, status)
    if week_start:
        try:
            wanted = date.fromisoformat(week_start)
        except ValueError:
            raise HTTPException(status_code=400,
                                detail="week_start must be YYYY-MM-DD")
        rows = [r for r in rows if r.created_at
                and svc.week_start_for(r.created_at) == wanted]
    names = svc.restaurant_names(db, rows)
    return {"settlements": [svc.settlement_dict(r, names.get(r.restaurant_id))
                            for r in rows],
            "summary": svc.summarise(rows),
            "settlement_cycle": svc.settlement_cycle(),
            "current_week": svc.current_week()}


@router.get("/admin/settlements/summary")
def admin_settlements_summary(user: User = Depends(require_super_admin),
                              db: Session = Depends(get_db)):
    """Per-restaurant payable totals for the admin settlements view,
    with each restaurant's payables grouped by settlement week and a
    due-this-week total (weekly cycle: current + earlier unpaid)."""
    rows = _rows(db)
    names = svc.restaurant_names(db, rows)
    by_restaurant: dict[int, list[RestaurantSettlement]] = {}
    for r in rows:
        by_restaurant.setdefault(r.restaurant_id, []).append(r)
    restaurants = []
    for rid, rrows in by_restaurant.items():
        restaurants.append({
            "restaurant_id": rid,
            "restaurant_name": names.get(rid) or f"Restaurant #{rid}",
            **svc.summarise(rrows),
            "weeks": svc.group_by_week(rrows),
        })
    # Most due this week first — that's the owner's weekly payout queue.
    restaurants.sort(key=lambda x: x["due_this_week_paise"], reverse=True)
    return {"restaurants": restaurants, "summary": svc.summarise(rows),
            "settlement_cycle": svc.settlement_cycle(),
            "current_week": svc.current_week(),
            "weeks": svc.group_by_week(rows)}


@router.post("/admin/settlements/{settlement_id}/mark-paid")
def admin_mark_paid(settlement_id: int, data: dict,
                    user: User = Depends(require_super_admin),
                    db: Session = Depends(get_db)):
    """Mark a settlement PAID after the owner has actually transferred
    the money (bank/NEFT/UPI). The payout reference (UTR / UPI ref) is
    required — it is the restaurant's proof of payment."""
    row = db.get(RestaurantSettlement, settlement_id)
    if not row:
        raise HTTPException(status_code=404, detail="Settlement not found")
    reference = str(data.get("payout_reference") or "").strip()
    if not reference:
        raise HTTPException(status_code=400,
                            detail="payout_reference is required (NEFT UTR / UPI reference)")
    if row.status == "PAID":
        raise HTTPException(status_code=409, detail="Settlement is already marked paid")
    if row.status == "REVERSED":
        raise HTTPException(status_code=409,
                            detail="Settlement was reversed (order refunded) and is not payable")
    paid_at = data.get("paid_at")
    if paid_at:
        try:
            parsed = datetime.fromisoformat(str(paid_at).replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=400, detail="paid_at must be an ISO date/datetime")
        row.paid_at = parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    else:
        row.paid_at = datetime.now(timezone.utc)
    row.status = "PAID"
    row.payout_reference = reference
    row.paid_by = user.id
    if data.get("notes"):
        row.notes = str(data["notes"])
    log_audit(db, user.id, "settlement.mark_paid", "restaurant_settlement", row.id,
              {"restaurant_id": row.restaurant_id, "order_id": row.order_id,
               "net_paise": row.net_paise, "payout_reference": reference})
    db.commit()
    db.refresh(row)
    restaurant = db.get(Restaurant, row.restaurant_id)
    return svc.settlement_dict(row, restaurant.name if restaurant else None)


@router.get("/settlements/me")
def my_settlements(restaurant_id: int | None = None,
                   user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    """The caller's own earnings ledger. Shop owners see only their
    restaurants; super_admin may pass restaurant_id (or see all)."""
    visible = visible_restaurant_ids(db, user)  # None = unrestricted
    if user.role == "customer":
        raise HTTPException(status_code=403, detail="Customers have no settlements")
    if restaurant_id is not None:
        if visible is not None and restaurant_id not in visible:
            raise HTTPException(status_code=403,
                                detail="Not allowed to access this restaurant")
        forbid_limited_restaurant_staff(db, user, restaurant_id,
                                        "viewing settlements")
        rows = _rows(db, {restaurant_id})
    else:
        rows = _rows(db, visible)
        # Limited staff (cashier/kds/pickup-verifier) never see payouts.
        rows = [r for r in rows
                if not _is_limited(db, user, r.restaurant_id)]
    names = svc.restaurant_names(db, rows)
    return {"summary": svc.summarise(rows),
            "settlement_cycle": svc.settlement_cycle(),
            "current_week": svc.current_week(),
            "settlements": [svc.settlement_dict(r, names.get(r.restaurant_id))
                            for r in rows]}


def _is_limited(db: Session, user: User, restaurant_id: int) -> bool:
    from app.core.deps import is_limited_restaurant_staff
    return is_limited_restaurant_staff(db, user, restaurant_id)
