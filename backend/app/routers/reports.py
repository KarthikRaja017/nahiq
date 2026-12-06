"""Phase 4 (Scale) — advanced reports.

Every figure comes from real DB queries (no seeded/demo numbers).
Date-range filters everywhere (start_date/end_date, YYYY-MM-DD).
Every report supports ?format=csv for download.

Restaurant reports (scoped to one restaurant, ?outlet_id= optional):
  sales (daily/weekly/monthly), items (revenue + quantity + margin —
  margin only when cost_price_paise is set, otherwise null), peak hours,
  zones, customer cohorts / repeat analysis, discount funding split.
Admin platform report: GMV, orders, revenue by city/zone, restaurant
ranking, subscription MRR, ad revenue, refund rate, acceptance rate.

Scheduled exports: CSV download now; email export only when an email
provider is configured — the export record says so explicitly
(email_status: "not_configured" while RESEND_API_KEY is absent).
"""
import csv
import io
from datetime import date as _date
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import (get_current_user, require_restaurant_access,
                           require_staff)
from app.models import (AdCampaign, AdEvent, CouponRedemption, MenuItem,
                        Order, OrderItem, Refund, Restaurant,
                        RestaurantZone, ScheduledReportExport, Subscription,
                        SubscriptionPlan, User, Zone)

router = APIRouter(prefix="/reports", tags=["reports"])

REPORT_TYPES = ("sales", "items", "peak_hours", "zones", "cohorts",
                "discount_funding", "platform")


def _parse_day(v: str | None) -> _date | None:
    if not v:
        return None
    try:
        return _date.fromisoformat(v)
    except ValueError:
        raise HTTPException(status_code=400, detail="Dates must be YYYY-MM-DD")


def _csv(rows: list[dict], columns: list[str], filename: str) -> PlainTextResponse:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=columns, extrasaction="ignore")
    w.writeheader()
    for row in rows:
        w.writerow({c: ("" if row.get(c) is None else row.get(c)) for c in columns})
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename={filename}"})


def _maybe_csv(data: dict, rows: list[dict], columns: list[str], filename: str,
               fmt: str | None):
    if fmt == "csv":
        return _csv(rows, columns, filename)
    return data


def _restaurant_orders(db: Session, rid: int, start: _date | None, end: _date | None,
                       outlet_id: int | None = None):
    q = db.query(Order).filter(Order.restaurant_id == rid, Order.deleted_at.is_(None))
    if outlet_id is not None:
        q = q.filter(Order.outlet_id == outlet_id)
    if start:
        q = q.filter(func.date(Order.created_at) >= start)
    if end:
        q = q.filter(func.date(Order.created_at) <= end)
    return q


def _period_key(dt: datetime, granularity: str) -> str:
    d = dt.date() if isinstance(dt, datetime) else dt
    if granularity == "weekly":
        iso = d.isocalendar()
        return f"{iso[0]}-W{iso[1]:02d}"
    if granularity == "monthly":
        return d.strftime("%Y-%m")
    return d.isoformat()


@router.get("/restaurant/{rid}/sales")
def sales_report(rid: int, granularity: str = "daily",
                 start_date: str | None = None, end_date: str | None = None,
                 outlet_id: int | None = None, format: str | None = None,
                 user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if granularity not in ("daily", "weekly", "monthly"):
        raise HTTPException(status_code=400, detail="granularity must be daily, weekly or monthly")
    require_restaurant_access(rid, user, db)
    start, end = _parse_day(start_date), _parse_day(end_date)
    if start and end and start > end:
        raise HTTPException(status_code=400, detail="start_date must be <= end_date")
    orders = _restaurant_orders(db, rid, start, end, outlet_id).all()
    buckets: dict[str, dict] = {}
    for o in orders:
        key = _period_key(o.created_at, granularity)
        b = buckets.setdefault(key, {"period": key, "orders": 0, "paid_orders": 0,
                                     "revenue_paise": 0})
        b["orders"] += 1
        if o.payment_status == "PAID":
            b["paid_orders"] += 1
            b["revenue_paise"] += o.total_paise or 0
    rows = [dict(b, avg_order_value_paise=(b["revenue_paise"] // b["paid_orders"] if b["paid_orders"] else 0))
            for b in sorted(buckets.values(), key=lambda r: r["period"])]
    data = {"restaurant_id": rid, "outlet_id": outlet_id, "granularity": granularity,
            "start_date": start_date, "end_date": end_date, "rows": rows,
            "totals": {"orders": sum(r["orders"] for r in rows),
                       "paid_orders": sum(r["paid_orders"] for r in rows),
                       "revenue_paise": sum(r["revenue_paise"] for r in rows)}}
    return _maybe_csv(data, rows,
                      ["period", "orders", "paid_orders", "revenue_paise", "avg_order_value_paise"],
                      f"sales-{rid}.csv", format)


@router.get("/restaurant/{rid}/items")
def items_report(rid: int, start_date: str | None = None, end_date: str | None = None,
                 outlet_id: int | None = None, format: str | None = None,
                 user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    start, end = _parse_day(start_date), _parse_day(end_date)
    orders_q = _restaurant_orders(db, rid, start, end, outlet_id)
    order_ids = [o.id for o in orders_q.with_entities(Order.id).all()]
    rows = []
    if order_ids:
        agg = (db.query(OrderItem.menu_item_id, OrderItem.item_name_snapshot,
                        func.sum(OrderItem.quantity).label("qty"),
                        func.sum(OrderItem.line_total_paise).label("revenue"))
               .filter(OrderItem.order_id.in_(order_ids))
               .group_by(OrderItem.menu_item_id, OrderItem.item_name_snapshot)
               .order_by(func.sum(OrderItem.line_total_paise).desc()).all())
        costs = {m.id: m.cost_price_paise for m in
                 db.query(MenuItem).filter_by(restaurant_id=rid).all()}
        for menu_item_id, name, qty, revenue in agg:
            cost = costs.get(menu_item_id)
            margin = (int(revenue) - int(cost) * int(qty)) if cost is not None else None
            rows.append({"menu_item_id": menu_item_id, "item_name": name,
                         "quantity": int(qty), "revenue_paise": int(revenue),
                         "cost_price_paise": cost, "margin_paise": margin,
                         "margin_known": cost is not None})
    data = {"restaurant_id": rid, "outlet_id": outlet_id, "rows": rows}
    return _maybe_csv(data, rows,
                      ["menu_item_id", "item_name", "quantity", "revenue_paise",
                       "cost_price_paise", "margin_paise"],
                      f"items-{rid}.csv", format)


@router.get("/restaurant/{rid}/peak-hours")
def peak_hours_report(rid: int, start_date: str | None = None, end_date: str | None = None,
                      outlet_id: int | None = None, format: str | None = None,
                      user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    start, end = _parse_day(start_date), _parse_day(end_date)
    orders = _restaurant_orders(db, rid, start, end, outlet_id).all()
    buckets: dict[int, dict] = {}
    for o in orders:
        hour = o.created_at.hour if o.created_at else 0
        b = buckets.setdefault(hour, {"hour": hour, "orders": 0, "revenue_paise": 0})
        b["orders"] += 1
        if o.payment_status == "PAID":
            b["revenue_paise"] += o.total_paise or 0
    rows = [buckets[h] for h in sorted(buckets)]
    data = {"restaurant_id": rid, "outlet_id": outlet_id, "rows": rows}
    return _maybe_csv(data, rows, ["hour", "orders", "revenue_paise"],
                      f"peak-hours-{rid}.csv", format)


@router.get("/restaurant/{rid}/zones")
def zones_report(rid: int, start_date: str | None = None, end_date: str | None = None,
                 format: str | None = None,
                 user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Zone performance for this restaurant: zones it serves, with real
    ad impressions/clicks and orders attributed (via campaign) to a
    campaign running in that zone. Zones with no activity show zeros —
    never invented numbers."""
    require_restaurant_access(rid, user, db)
    start, end = _parse_day(start_date), _parse_day(end_date)
    zone_ids = [rz.zone_id for rz in db.query(RestaurantZone).filter_by(restaurant_id=rid).all()]
    zones = db.query(Zone).filter(Zone.id.in_(zone_ids)).all() if zone_ids else []
    orders = _restaurant_orders(db, rid, start, end).all()
    campaigns = {c.id: c for c in db.query(AdCampaign).filter_by(restaurant_id=rid).all()}
    events = (db.query(AdEvent).filter_by(restaurant_id=rid).all())
    rows = []
    for z in zones:
        z_campaigns = {c.id for c in campaigns.values() if c.zone_id == z.id}
        attributed = [o for o in orders if o.attributed_campaign_id in z_campaigns]
        rows.append({"zone_id": z.id, "zone_name": z.name, "zone_type": z.type,
                     "impressions": sum(1 for e in events if e.campaign_id in z_campaigns and e.event_type == "impression"),
                     "clicks": sum(1 for e in events if e.campaign_id in z_campaigns and e.event_type == "click"),
                     "attributed_orders": len(attributed),
                     "attributed_revenue_paise": sum(o.total_paise for o in attributed if o.payment_status == "PAID")})
    data = {"restaurant_id": rid, "rows": rows}
    return _maybe_csv(data, rows,
                      ["zone_id", "zone_name", "zone_type", "impressions", "clicks",
                       "attributed_orders", "attributed_revenue_paise"],
                      f"zones-{rid}.csv", format)


@router.get("/restaurant/{rid}/cohorts")
def cohorts_report(rid: int, start_date: str | None = None, end_date: str | None = None,
                   outlet_id: int | None = None, format: str | None = None,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Customer cohort / repeat analysis: how many customers ordered
    once, 2–3 times, or 4+ times in the range, and the repeat rate."""
    require_restaurant_access(rid, user, db)
    start, end = _parse_day(start_date), _parse_day(end_date)
    counts = (db.query(Order.user_id, func.count(Order.id).label("n"))
              .filter(Order.restaurant_id == rid, Order.deleted_at.is_(None),
                      ~Order.status.in_(("CANCELLED", "REJECTED")))
              .group_by(Order.user_id))
    if outlet_id is not None:
        counts = counts.filter(Order.outlet_id == outlet_id)
    if start:
        counts = counts.filter(func.date(Order.created_at) >= start)
    if end:
        counts = counts.filter(func.date(Order.created_at) <= end)
    per_customer = counts.all()
    buckets = {"ordered_once": 0, "ordered_2_3_times": 0, "ordered_4_plus_times": 0}
    for _uid, n in per_customer:
        if n == 1:
            buckets["ordered_once"] += 1
        elif n <= 3:
            buckets["ordered_2_3_times"] += 1
        else:
            buckets["ordered_4_plus_times"] += 1
    total_customers = len(per_customer)
    repeat = buckets["ordered_2_3_times"] + buckets["ordered_4_plus_times"]
    rows = [{"cohort": k, "customers": v} for k, v in buckets.items()]
    data = {"restaurant_id": rid, "outlet_id": outlet_id,
            "total_customers": total_customers, "repeat_customers": repeat,
            "repeat_rate": round(repeat / total_customers, 3) if total_customers else None,
            "rows": rows}
    return _maybe_csv(data, rows, ["cohort", "customers"], f"cohorts-{rid}.csv", format)


@router.get("/restaurant/{rid}/discount-funding")
def discount_funding_report(rid: int, start_date: str | None = None, end_date: str | None = None,
                            format: str | None = None,
                            user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Discount funding split — restaurant-funded vs NahiQ-funded — from
    the coupon/offer redemption ledger (applied redemptions only)."""
    require_restaurant_access(rid, user, db)
    start, end = _parse_day(start_date), _parse_day(end_date)
    q = (db.query(CouponRedemption.funding_source,
                  func.count(CouponRedemption.id).label("redemptions"),
                  func.coalesce(func.sum(CouponRedemption.discount_paise), 0).label("discount"))
       .filter(CouponRedemption.restaurant_id == rid, CouponRedemption.status == "applied")
       .group_by(CouponRedemption.funding_source))
    if start:
        q = q.filter(func.date(CouponRedemption.created_at) >= start)
    if end:
        q = q.filter(func.date(CouponRedemption.created_at) <= end)
    rows = [{"funding_source": src, "redemptions": int(n), "discount_paise": int(d)}
            for src, n, d in q.all()]
    data = {"restaurant_id": rid, "rows": rows,
            "total_discount_paise": sum(r["discount_paise"] for r in rows)}
    return _maybe_csv(data, rows, ["funding_source", "redemptions", "discount_paise"],
                      f"discount-funding-{rid}.csv", format)


# ---------- Scheduled exports ----------

@router.post("/restaurant/{rid}/scheduled-exports", status_code=201)
def create_scheduled_export(rid: int, data: dict, user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    if data.get("report_type") not in REPORT_TYPES:
        raise HTTPException(status_code=400, detail=f"report_type must be one of {REPORT_TYPES}")
    if data.get("frequency") not in ("daily", "weekly", "monthly"):
        raise HTTPException(status_code=400, detail="frequency must be daily, weekly or monthly")
    email = (data.get("email") or "").strip() or None
    exp = ScheduledReportExport(
        restaurant_id=rid, report_type=data["report_type"],
        frequency=data.get("frequency", "weekly"), email=email,
        granularity=data.get("granularity", "daily"), created_by=user.id)
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return _export_out(db, exp)


def _export_out(db, exp: ScheduledReportExport) -> dict:
    email_configured = bool(settings.RESEND_API_KEY)
    return {"id": exp.id, "restaurant_id": exp.restaurant_id,
            "report_type": exp.report_type, "frequency": exp.frequency,
            "email": exp.email, "granularity": exp.granularity,
            "email_status": ("configured" if email_configured else "not_configured")
            if exp.email else "no_email_csv_only",
            "email_note": (None if email_configured else
                           "Email export is unavailable: no email provider is configured "
                           "(RESEND_API_KEY). CSV download works now."),
            "last_run_at": exp.last_run_at.isoformat() if exp.last_run_at else None}


@router.get("/restaurant/{rid}/scheduled-exports")
def list_scheduled_exports(rid: int, user: User = Depends(get_current_user),
                           db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    rows = (db.query(ScheduledReportExport).filter_by(restaurant_id=rid)
            .order_by(ScheduledReportExport.id.desc()).all())
    return [_export_out(db, e) for e in rows]


@router.get("/scheduled-exports/{eid}/download")
def download_scheduled_export(eid: int, user: User = Depends(get_current_user),
                              db: Session = Depends(get_db)):
    """Generate the scheduled report's CSV on demand from live data."""
    exp = db.get(ScheduledReportExport, eid)
    if not exp:
        raise HTTPException(status_code=404, detail="Scheduled export not found")
    if exp.restaurant_id:
        require_restaurant_access(exp.restaurant_id, user, db)
        rid = exp.restaurant_id
    else:
        require_staff(user)
        rid = None
    exp.last_run_at = datetime.now()
    db.commit()
    if exp.report_type == "platform" or rid is None:
        data = _platform_report_data(db, None, None)
        rows = data["restaurant_ranking"]
        return _csv(rows, ["restaurant_id", "restaurant_name", "city", "orders",
                           "paid_orders", "revenue_paise", "acceptance_rate"],
                    f"platform-{eid}.csv")
    handlers = {"sales": ("sales", ["period", "orders", "paid_orders", "revenue_paise", "avg_order_value_paise"]),
                "items": ("items", ["menu_item_id", "item_name", "quantity", "revenue_paise", "cost_price_paise", "margin_paise"]),
                "peak_hours": ("peak_hours", ["hour", "orders", "revenue_paise"]),
                "zones": ("zones", ["zone_id", "zone_name", "zone_type", "impressions", "clicks", "attributed_orders", "attributed_revenue_paise"]),
                "cohorts": ("cohorts", ["cohort", "customers"]),
                "discount_funding": ("discount_funding", ["funding_source", "redemptions", "discount_paise"])}
    key, columns = handlers[exp.report_type]
    # Reuse the report functions' data by calling them directly (they
    # return dicts when format is not csv).
    fn = {"sales": sales_report, "items": items_report, "peak_hours": peak_hours_report,
          "zones": zones_report, "cohorts": cohorts_report,
          "discount_funding": discount_funding_report}[key]
    data = fn(rid, granularity=exp.granularity, user=user, db=db) \
        if key == "sales" else fn(rid, user=user, db=db)
    return _csv(data["rows"], columns, f"{key}-{rid}.csv")


# ---------- Admin platform report ----------

def _platform_report_data(db: Session, start: _date | None, end: _date | None) -> dict:
    q = db.query(Order).filter(Order.deleted_at.is_(None))
    if start:
        q = q.filter(func.date(Order.created_at) >= start)
    if end:
        q = q.filter(func.date(Order.created_at) <= end)
    orders = q.all()
    paid = [o for o in orders if o.payment_status == "PAID"]
    gmv = sum(o.total_paise for o in paid)
    restaurants = {r.id: r for r in db.query(Restaurant).all()}
    by_city: dict[str, dict] = {}
    for o in paid:
        r = restaurants.get(o.restaurant_id)
        city = (r.city if r else None) or "Unknown"
        b = by_city.setdefault(city, {"city": city, "orders": 0, "revenue_paise": 0})
        b["orders"] += 1
        b["revenue_paise"] += o.total_paise or 0
    # Revenue by zone: orders attributed to a campaign running in a zone.
    campaigns = {c.id: c for c in db.query(AdCampaign).all()}
    zones = {z.id: z for z in db.query(Zone).all()}
    by_zone: dict[str, dict] = {}
    for o in orders:
        c = campaigns.get(o.attributed_campaign_id or -1)
        if not c or not c.zone_id:
            continue
        z = zones.get(c.zone_id)
        name = z.name if z else c.zone_id
        b = by_zone.setdefault(name, {"zone": name, "orders": 0, "revenue_paise": 0})
        b["orders"] += 1
        if o.payment_status == "PAID":
            b["revenue_paise"] += o.total_paise or 0
    ranking = []
    for rid, r in restaurants.items():
        ros = [o for o in orders if o.restaurant_id == rid]
        rpaid = [o for o in ros if o.payment_status == "PAID"]
        accepted = [o for o in ros if o.status not in ("PENDING_ACCEPTANCE", "REJECTED", "CANCELLED")]
        ranking.append({"restaurant_id": rid, "restaurant_name": r.name,
                        "city": r.city, "orders": len(ros),
                        "paid_orders": len(rpaid),
                        "revenue_paise": sum(o.total_paise for o in rpaid),
                        "acceptance_rate": round(len(accepted) / len(ros), 3) if ros else None})
    ranking.sort(key=lambda r: r["revenue_paise"], reverse=True)
    # Subscription MRR: monthly price of active subs; annual / 12.
    mrr = 0
    subs = (db.query(Subscription).filter(Subscription.status.in_(("active", "trial", "past_due"))).all())
    plans = {p.id: p for p in db.query(SubscriptionPlan).all()}
    for s in subs:
        plan = plans.get(s.plan_id)
        if not plan:
            continue
        monthly = plan.monthly_price_paise or plan.price_paise or 0
        if (s.billing_cycle or "monthly") == "annual":
            mrr += (plan.annual_price_paise or monthly * 12 or 0) // 12
        else:
            mrr += monthly
    # Ad revenue: campaigns actually paid (payment_status='paid'); demo
    # campaigns are counted separately and never mixed in.
    ad_paid = [c for c in campaigns.values() if c.payment_status == "paid"]
    ad_demo = [c for c in campaigns.values() if c.payment_status == "demo"]
    ad_revenue = 0
    for c in ad_paid:
        from app.models import AdPackage
        p = db.get(AdPackage, c.package_id) if c.package_id else None
        ad_revenue += p.price_paise if p else 0
    refunds = db.query(Refund).all()
    refunded_orders = {r.order_id for r in refunds}
    refund_rate = round(len(refunded_orders) / len(orders), 3) if orders else None
    accepted_all = [o for o in orders if o.status not in ("PENDING_ACCEPTANCE", "REJECTED", "CANCELLED")]
    return {"gmv_paise": gmv, "total_orders": len(orders), "paid_orders": len(paid),
            "revenue_by_city": sorted(by_city.values(), key=lambda r: r["revenue_paise"], reverse=True),
            "revenue_by_zone": sorted(by_zone.values(), key=lambda r: r["revenue_paise"], reverse=True),
            "restaurant_ranking": ranking,
            "subscription_mrr_paise": mrr,
            "active_subscriptions": len(subs),
            "ad_revenue_paise": ad_revenue,
            "ad_campaigns_paid": len(ad_paid), "ad_campaigns_demo": len(ad_demo),
            "refund_rate": refund_rate, "refunds": len(refunds),
            "acceptance_rate": round(len(accepted_all) / len(orders), 3) if orders else None}


@router.get("/admin/platform")
def platform_report(start_date: str | None = None, end_date: str | None = None,
                    format: str | None = None,
                    user=Depends(require_staff), db: Session = Depends(get_db)):
    start, end = _parse_day(start_date), _parse_day(end_date)
    if start and end and start > end:
        raise HTTPException(status_code=400, detail="start_date must be <= end_date")
    data = _platform_report_data(db, start, end)
    if format == "csv":
        return _csv(data["restaurant_ranking"],
                    ["restaurant_id", "restaurant_name", "city", "orders",
                     "paid_orders", "revenue_paise", "acceptance_rate"],
                    "platform-ranking.csv")
    return data
