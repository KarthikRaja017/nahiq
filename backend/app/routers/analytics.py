"""Analytics — scoped: Super Admin (all), City Manager (their city),
KAM (mapped restaurants only), Shop Owner (own restaurants). Customers: 403."""
from datetime import date as _date
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (can_access_restaurant, get_current_user, require_staff,
                           scope_summary, visible_restaurant_ids)
from app.models import Order, OrderItem, Restaurant, User

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _parse_day(v: str | None, default: _date | None) -> _date | None:
    if not v:
        return default
    try:
        return _date.fromisoformat(v)
    except ValueError:
        raise HTTPException(status_code=400, detail="Dates must be YYYY-MM-DD")


def _scoped_orders(db: Session, user, start: _date | None, end: _date | None,
                   city_id: int | None = None, area: str | None = None):
    """Orders in the caller's scope, optionally date/city/area filtered.
    Date range is inclusive on created_at (UTC date)."""
    visible = visible_restaurant_ids(db, user)
    query = db.query(Order).filter(Order.deleted_at.is_(None))
    if visible is None:
        ids = None
    else:
        ids = sorted(visible)
        if not ids:
            return query.filter(False), []
    if ids is not None:
        query = query.filter(Order.restaurant_id.in_(ids))
    if start:
        query = query.filter(func.date(Order.created_at) >= start)
    if end:
        query = query.filter(func.date(Order.created_at) <= end)
    if city_id is not None or area:
        rests = db.query(Restaurant.id)
        if city_id is not None:
            rests = rests.filter(Restaurant.city_id == city_id)
        if area:
            rests = rests.filter(Restaurant.area.ilike(f"%{area}%"))
        scoped_ids = {r[0] for r in rests.all()}
        if ids is not None:
            scoped_ids &= set(ids)
        if not scoped_ids:
            return query.filter(False), []
        query = query.filter(Order.restaurant_id.in_(sorted(scoped_ids)))
        ids = sorted(scoped_ids)
    return query, (ids if ids is not None else [r.id for r in db.query(Restaurant.id).all()])


def _restaurant_stats(db: Session, rid: int) -> dict:
    base = db.query(Order).filter_by(restaurant_id=rid)
    total_orders = base.count()
    paid = base.filter(Order.payment_status == "PAID")
    revenue = db.query(func.coalesce(func.sum(Order.total_paise), 0)).filter(
        Order.restaurant_id == rid, Order.payment_status == "PAID").scalar()
    daily = (db.query(func.date(Order.created_at).label("day"), func.count(Order.id).label("orders"),
                      func.coalesce(func.sum(Order.total_paise), 0).label("sales_paise"))
             .filter(Order.restaurant_id == rid).group_by(func.date(Order.created_at))
             .order_by(func.date(Order.created_at)).all())
    popular = (db.query(OrderItem.item_name_snapshot, func.sum(OrderItem.quantity).label("qty"),
                        func.sum(OrderItem.line_total_paise).label("sales"))
               .join(Order, Order.id == OrderItem.order_id)
               .filter(Order.restaurant_id == rid)
               .group_by(OrderItem.item_name_snapshot).order_by(func.sum(OrderItem.quantity).desc())
               .limit(5).all())
    cancellations = base.filter(Order.status.in_(["CANCELLED", "REJECTED"])).count()
    return {"restaurant_id": rid, "total_orders": total_orders,
            "paid_orders": paid.count(), "revenue_paise": int(revenue or 0),
            "avg_order_value_paise": int((revenue or 0) / paid.count()) if paid.count() else 0,
            "cancellations": cancellations,
            "daily_sales": [{"date": str(d.day), "orders": d.orders, "sales_paise": int(d.sales_paise)} for d in daily],
            "popular_items": [{"item_name": p.item_name_snapshot, "quantity": int(p.qty),
                               "sales_paise": int(p.sales)} for p in popular]}


@router.get("/overview")
def analytics_overview(start_date: str | None = None, end_date: str | None = None,
                       city_id: int | None = None, area: str | None = None,
                       user=Depends(require_staff), db: Session = Depends(get_db)):
    """Scoped summary: totals + per-restaurant rows for the caller's scope.
    This is what the City Manager / KAM dashboards show.

    Extended (Phase 1): ``by_restaurant`` (name/city/area, orders, paid,
    revenue, AOV, cancellations, completion rate, repeat customers),
    ``by_area`` (city+area), ``by_city`` and ``daily_series`` (per-day
    orders/revenue across the range). The legacy ``restaurants`` rows
    (with daily_sales / popular_items) and totals are kept for the
    existing admin UI."""
    start = _parse_day(start_date, None)
    end = _parse_day(end_date, None)
    if start and end and start > end:
        raise HTTPException(status_code=400, detail="start_date must be <= end_date")
    visible = visible_restaurant_ids(db, user)
    if visible is None:
        ids = [r.id for r in db.query(Restaurant.id).all()]
    else:
        ids = sorted(visible)
    rows = [_restaurant_stats(db, rid) for rid in ids]
    # Range/city/area-filtered aggregates.
    orders_q, scoped_ids = _scoped_orders(db, user, start, end, city_id, area)
    rests = {r.id: r for r in db.query(Restaurant).filter(Restaurant.id.in_(scoped_ids)).all()} if scoped_ids else {}

    def _agg(oid_list: list[int]) -> dict:
        q = orders_q.filter(Order.restaurant_id.in_(oid_list)) if oid_list else orders_q.filter(False)
        total = q.count()
        paid_q = q.filter(Order.payment_status == "PAID")
        paid = paid_q.count()
        revenue = int(q.filter(Order.payment_status == "PAID").with_entities(
            func.coalesce(func.sum(Order.total_paise), 0)).scalar() or 0)
        canc = q.filter(Order.status.in_(["CANCELLED", "REJECTED"])).count()
        collected = q.filter(Order.status == "COLLECTED").count()
        repeat = 0
        if oid_list:
            repeat = (db.query(Order.user_id).filter(Order.restaurant_id.in_(oid_list))
                      .group_by(Order.user_id).having(func.count(Order.id) > 1).count())
        return {"total_orders": total, "paid_orders": paid, "revenue_paise": revenue,
                "avg_order_value_paise": int(revenue / paid) if paid else 0,
                "cancellations": canc,
                "completion_rate": round(collected / total, 3) if total else 0.0,
                "repeat_customers": repeat}

    by_restaurant = []
    for rid in scoped_ids:
        r = rests.get(rid)
        a = _agg([rid])
        by_restaurant.append({"restaurant_id": rid, "name": r.name if r else f"#{rid}",
                              "city": r.city if r else None, "area": r.area if r else None,
                              **a})
    by_area: dict[tuple, dict] = {}
    by_city: dict[str, dict] = {}
    for row in by_restaurant:
        key = (row["city"], row["area"])
        by_area.setdefault(key, {"city": row["city"], "area": row["area"],
                                 "total_orders": 0, "paid_orders": 0, "revenue_paise": 0,
                                 "cancellations": 0})
        for k in ("total_orders", "paid_orders", "revenue_paise", "cancellations"):
            by_area[key][k] += row[k]
        by_city.setdefault(row["city"] or "—", {"city": row["city"],
                                                "total_orders": 0, "paid_orders": 0,
                                                "revenue_paise": 0, "cancellations": 0})
        for k in ("total_orders", "paid_orders", "revenue_paise", "cancellations"):
            by_city[row["city"] or "—"][k] += row[k]
    for agg in list(by_area.values()) + list(by_city.values()):
        agg["avg_order_value_paise"] = int(agg["revenue_paise"] / agg["paid_orders"]) if agg["paid_orders"] else 0
    # Daily series across the range (defaults to the last 30 days when no
    # range is given, so the chart is bounded).
    if not start and not end:
        end = datetime.now().date()
        start = end - timedelta(days=29)
    daily = []
    if start and end:
        series = (db.query(func.date(Order.created_at).label("day"),
                           func.count(Order.id).label("orders"),
                           func.coalesce(func.sum(Order.total_paise), 0).label("revenue"))
                  .select_from(Order).filter(Order.deleted_at.is_(None))
                  .filter(func.date(Order.created_at) >= start,
                          func.date(Order.created_at) <= end))
        if scoped_ids:
            series = series.filter(Order.restaurant_id.in_(scoped_ids))
        series = series.group_by(func.date(Order.created_at)).order_by(func.date(Order.created_at)).all()
        by_day = {str(d.day): {"date": str(d.day), "orders": d.orders,
                               "revenue_paise": int(d.revenue)} for d in series}
        cur = start
        while cur <= end:
            daily.append(by_day.get(str(cur), {"date": str(cur), "orders": 0, "revenue_paise": 0}))
            cur += timedelta(days=1)
    totals = _agg(scoped_ids)
    return {"scope": scope_summary(db, user),
            "total_orders": sum(r["total_orders"] for r in rows),
            "total_revenue_paise": sum(r["revenue_paise"] for r in rows),
            "total_cancellations": sum(r["cancellations"] for r in rows),
            "restaurants": rows,
            "by_restaurant": by_restaurant, "by_area": list(by_area.values()),
            "by_city": list(by_city.values()), "daily_series": daily,
            "filtered": totals}


@router.get("/restaurant/{rid}")
def restaurant_analytics(rid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not can_access_restaurant(db, user, rid):
        raise HTTPException(status_code=403, detail="Not allowed to access this restaurant")
    return _restaurant_stats(db, rid)
