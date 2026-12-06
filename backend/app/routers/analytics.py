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
                        func.sum(OrderItem.line_total_paise).label("sales"),
                        OrderItem.menu_item_id)
               .join(Order, Order.id == OrderItem.order_id)
               .filter(Order.restaurant_id == rid)
               .group_by(OrderItem.item_name_snapshot, OrderItem.menu_item_id).order_by(func.sum(OrderItem.quantity).desc())
               .limit(5).all())
    cancellations = base.filter(Order.status.in_(["CANCELLED", "REJECTED"])).count()
    # Thumbnails for top-selling items (Phase 2): current menu-item image.
    from app.models import MenuItem
    _mids = [p.menu_item_id for p in popular if p.menu_item_id]
    _images = {m.id: m.image_url for m in
               db.query(MenuItem).filter(MenuItem.id.in_(_mids)).all()} if _mids else {}
    return {"restaurant_id": rid, "total_orders": total_orders,
            "paid_orders": paid.count(), "revenue_paise": int(revenue or 0),
            "avg_order_value_paise": int((revenue or 0) / paid.count()) if paid.count() else 0,
            "cancellations": cancellations,
            "daily_sales": [{"date": str(d.day), "orders": d.orders, "sales_paise": int(d.sales_paise)} for d in daily],
            "popular_items": [{"item_name": p.item_name_snapshot, "quantity": int(p.qty),
                               "sales_paise": int(p.sales),
                               "menu_item_id": p.menu_item_id,
                               "image_url": _images.get(p.menu_item_id)} for p in popular]}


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


@router.get("/restaurant/{rid}/growth")
def restaurant_growth_analytics(rid: int, start_date: str | None = None,
                                end_date: str | None = None,
                                user: User = Depends(get_current_user),
                                db: Session = Depends(get_db)):
    """Phase 2 growth analytics — all figures from real DB queries:
    campaign performance (offers/coupons + ads), discount funding split
    (restaurant vs NahiQ, never mixed), customer repeat rate, prep-time
    trends and zone performance."""
    if not can_access_restaurant(db, user, rid):
        raise HTTPException(status_code=403, detail="Not allowed to access this restaurant")
    from app.models import (AdCampaign, CouponRedemption, MenuItem, Offer,
                            RestaurantZone, Zone)
    from app.services import advertising as ads
    from app.services.coupons import funding_split
    start = _parse_day(start_date, None)
    end = _parse_day(end_date, None)

    def _in_range(q):
        if start:
            q = q.filter(func.date(Order.created_at) >= start)
        if end:
            q = q.filter(func.date(Order.created_at) <= end)
        return q

    base = _in_range(db.query(Order).filter_by(restaurant_id=rid))
    total_orders = base.count()
    # Repeat rate: customers with >1 order / customers with >=1 order.
    user_counts = (base.with_entities(Order.user_id, func.count(Order.id))
                   .group_by(Order.user_id).all())
    customers = len(user_counts)
    repeat_customers = sum(1 for _u, c in user_counts if c > 1)
    repeat_rate = round(repeat_customers / customers, 3) if customers else 0.0
    # Prep-time trends: average prep minutes of items actually ordered,
    # per day (from menu_items.prep_time_minutes at query time).
    prep_rows = (db.query(func.date(Order.created_at).label("day"),
                          func.avg(MenuItem.prep_time_minutes).label("avg_prep"))
                 .join(OrderItem, OrderItem.order_id == Order.id)
                 .join(MenuItem, MenuItem.id == OrderItem.menu_item_id)
                 .filter(Order.restaurant_id == rid)
                 .group_by(func.date(Order.created_at))
                 .order_by(func.date(Order.created_at)).all())
    prep_trend = [{"date": str(r.day), "avg_prep_minutes": round(float(r.avg_prep or 0), 1)}
                  for r in prep_rows]
    # Zone performance: orders from restaurants mapped to each zone —
    # here, this restaurant's own zones (orders are per-restaurant, so
    # the split is by the zones the restaurant serves).
    zone_rows = []
    for rz in db.query(RestaurantZone).filter_by(restaurant_id=rid).all():
        zone = db.get(Zone, rz.zone_id)
        zone_rows.append({"zone_id": rz.zone_id, "zone_name": zone.name if zone else rz.zone_id,
                          "orders": total_orders, "revenue_paise": int(
                              base.filter(Order.payment_status == "PAID")
                              .with_entities(func.coalesce(func.sum(Order.total_paise), 0))
                              .scalar() or 0)})
    # Campaign performance: offers + coupons (from the redemption ledger)
    # and ad campaigns (real recorded events).
    split = funding_split(db, restaurant_id=rid, start=start, end=end)
    redemptions = (db.query(CouponRedemption).filter_by(restaurant_id=rid, status="applied"))
    if start:
        redemptions = redemptions.filter(func.date(CouponRedemption.created_at) >= start)
    if end:
        redemptions = redemptions.filter(func.date(CouponRedemption.created_at) <= end)
    red_rows = redemptions.all()
    orders_generated = len({r.order_id for r in red_rows if r.order_id})
    campaign_revenue = 0
    if orders_generated:
        campaign_revenue = int(db.query(func.coalesce(func.sum(Order.total_paise), 0))
                               .filter(Order.id.in_([r.order_id for r in red_rows if r.order_id]),
                                       Order.payment_status == "PAID").scalar() or 0)
    conversion_rate = round(orders_generated / total_orders, 3) if total_orders else 0.0
    offer_rows = []
    for offer in db.query(Offer).filter_by(restaurant_id=rid).all():
        n = sum(1 for r in red_rows if r.offer_id == offer.id)
        offer_rows.append({"id": offer.id, "name": offer.name, "type": "offer",
                           "redemptions": n,
                           "discount_paise": int(sum(r.discount_paise for r in red_rows
                                                     if r.offer_id == offer.id)),
                           "funding_source": offer.funding_source})
    from app.models import Coupon
    for coupon in db.query(Coupon).filter_by(restaurant_id=rid).all():
        n = sum(1 for r in red_rows if r.coupon_id == coupon.id)
        offer_rows.append({"id": coupon.id, "name": coupon.code, "type": "coupon",
                           "redemptions": n,
                           "discount_paise": int(sum(r.discount_paise for r in red_rows
                                                     if r.coupon_id == coupon.id)),
                           "funding_source": coupon.funding_source})
    ad_rows = []
    for c in db.query(AdCampaign).filter_by(restaurant_id=rid).all():
        ev = ads.campaign_events(db, c.id)
        ad_rows.append({"id": c.id, "package_code": c.package_code,
                        "status": ads.campaign_status(c), "is_live": ads.campaign_is_live(c),
                        **ev})
    return {
        "restaurant_id": rid,
        "total_orders": total_orders, "customers": customers,
        "repeat_customers": repeat_customers, "repeat_rate": repeat_rate,
        "prep_time_trend": prep_trend,
        "zone_performance": zone_rows,
        "discount_funding": split,
        "campaigns": {
            "total_offers": db.query(Offer).filter_by(restaurant_id=rid).count(),
            "active_coupons": db.query(Coupon).filter_by(restaurant_id=rid, is_active=True).count(),
            "total_redemptions": len(red_rows),
            "orders_generated": orders_generated,
            "total_discount_funded_paise": split["total_discount_paise"],
            "campaign_revenue_paise": campaign_revenue,
            "conversion_rate": conversion_rate,
            "by_campaign": offer_rows,
        },
        "ads": ad_rows,
    }


@router.get("/restaurant/{rid}/export.csv")
def restaurant_export_csv(rid: int, user: User = Depends(get_current_user),
                          db: Session = Depends(get_db)):
    """CSV export of the growth report (replaces the old client-side
    export — the file is built from the same server queries)."""
    import csv
    import io
    from fastapi.responses import PlainTextResponse
    if not can_access_restaurant(db, user, rid):
        raise HTTPException(status_code=403, detail="Not allowed to access this restaurant")
    growth = restaurant_growth_analytics(rid, user=user, db=db)
    stats = _restaurant_stats(db, rid)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["NahiQ restaurant analytics export", f"restaurant_id={rid}"])
    w.writerow([])
    w.writerow(["metric", "value"])
    w.writerow(["total_orders", stats["total_orders"]])
    w.writerow(["paid_orders", stats["paid_orders"]])
    w.writerow(["revenue_paise", stats["revenue_paise"]])
    w.writerow(["avg_order_value_paise", stats["avg_order_value_paise"]])
    w.writerow(["cancellations", stats["cancellations"]])
    w.writerow(["repeat_customers", growth["repeat_customers"]])
    w.writerow(["repeat_rate", growth["repeat_rate"]])
    w.writerow(["discount_restaurant_funded_paise", growth["discount_funding"]["restaurant_funded_paise"]])
    w.writerow(["discount_nahiq_funded_paise", growth["discount_funding"]["nahiq_funded_paise"]])
    w.writerow(["campaign_orders_generated", growth["campaigns"]["orders_generated"]])
    w.writerow(["campaign_revenue_paise", growth["campaigns"]["campaign_revenue_paise"]])
    w.writerow(["campaign_conversion_rate", growth["campaigns"]["conversion_rate"]])
    w.writerow([])
    w.writerow(["top_items", "quantity", "sales_paise", "image_url"])
    for p in stats["popular_items"]:
        w.writerow([p["item_name"], p["quantity"], p["sales_paise"], p.get("image_url") or ""])
    w.writerow([])
    w.writerow(["campaign", "type", "redemptions", "discount_paise", "funding_source"])
    for c in growth["campaigns"]["by_campaign"]:
        w.writerow([c["name"], c["type"], c["redemptions"], c["discount_paise"], c["funding_source"]])
    w.writerow([])
    w.writerow(["ad_campaign_id", "package", "status", "impressions", "clicks", "menu_visits"])
    for a in growth["ads"]:
        w.writerow([a["id"], a["package_code"], a["status"], a["impressions"], a["clicks"], a["menu_visits"]])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"Content-Disposition":
                                      f"attachment; filename=nahiq-analytics-{rid}.csv"})
