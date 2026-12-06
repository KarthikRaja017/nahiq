"""Advertising (Phase 2) — packages are data, campaigns need admin
approval before they go live, performance is real events only.

Package codes (seeded as data — never hardcoded in UI logic):
  local_boost | featured | popular_choice | zone_sponsor | monthly_spotlight

Payment: while no live gateway is configured the demo path records
payment_status='demo' and the UI labels it "Demo payment — no real money
moved". A live gateway path returns 503 without keys, reusing the
existing payment structure (payments.create_checkout).
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import AdCampaign, AdEvent, AdPackage, Order

PACKAGES = [
    ("local_boost", "Local Boost",
     "Boosted placement in nearby results in your area.", 49900, 7),
    ("featured", "Featured Restaurant",
     "Featured slot on Home and Explore, labelled Sponsored.", 99900, 14),
    ("popular_choice", "Popular Choice",
     "“Popular Choice” badge on the restaurant card and menu page.", 79900, 14),
    ("zone_sponsor", "Zone Sponsor",
     "Sponsored placement for one zone (college, IT park, food court).", 149900, 30),
    ("monthly_spotlight", "Monthly Spotlight",
     "Top-of-Home spotlight for a full month.", 299900, 30),
]


def ensure_ad_packages(db: Session) -> None:
    """Upsert the five packages (idempotent — safe to run on every start)."""
    for code, name, description, price, days in PACKAGES:
        pkg = db.query(AdPackage).filter_by(code=code).first()
        if not pkg:
            pkg = AdPackage(code=code)
            db.add(pkg)
        pkg.name = name
        pkg.description = description
        pkg.price_paise = price
        pkg.duration_days = days
        pkg.is_active = True
    db.commit()  # commit, not just flush: callers (incl. tests, where the
    # app lifespan may not run) must see the rows in later requests.


def package_out(pkg: AdPackage) -> dict:
    return {"id": pkg.id, "code": pkg.code, "name": pkg.name,
            "description": pkg.description, "price_paise": pkg.price_paise,
            "duration_days": pkg.duration_days, "is_active": pkg.is_active}


def campaign_is_live(campaign: AdCampaign, now: datetime | None = None) -> bool:
    """Live = approved and within its date window (status 'active' is set
    by approval when dates are already running; expiry is derived)."""
    now = now or datetime.now(timezone.utc)
    if campaign.status not in ("approved", "active"):
        return False
    if campaign.starts_at and campaign.starts_at.replace(tzinfo=timezone.utc) > now:
        return False
    if campaign.ends_at and campaign.ends_at.replace(tzinfo=timezone.utc) < now:
        return False
    return True


def campaign_status(campaign: AdCampaign) -> str:
    """Derived display status: an approved campaign past its end is expired."""
    if campaign.status in ("approved", "active") and campaign.ends_at:
        if datetime.now(timezone.utc) > campaign.ends_at.replace(tzinfo=timezone.utc):
            return "expired"
    return campaign.status


def campaign_events(db: Session, campaign_id: int) -> dict:
    rows = (db.query(AdEvent.event_type, func.count(AdEvent.id))
            .filter_by(campaign_id=campaign_id)
            .group_by(AdEvent.event_type).all())
    out = {"impressions": 0, "clicks": 0, "menu_visits": 0}
    # Stored event types are singular ("impression"); the output keys are
    # plural — map them, otherwise every count stays 0.
    key_map = {"impression": "impressions", "click": "clicks",
               "menu_visit": "menu_visits"}
    for event_type, count in rows:
        key = key_map.get(event_type)
        if key:
            out[key] = int(count)
    return out


def campaign_out(db: Session, c: AdCampaign) -> dict:
    pkg = db.get(AdPackage, c.package_id) if c.package_id else None
    return {
        "id": c.id, "restaurant_id": c.restaurant_id,
        "package_id": c.package_id, "package_code": c.package_code,
        "package_name": pkg.name if pkg else c.package_code,
        "package_price_paise": pkg.price_paise if pkg else None,
        "outlet_id": c.outlet_id, "zone_id": c.zone_id,
        "starts_at": c.starts_at.isoformat() if c.starts_at else None,
        "ends_at": c.ends_at.isoformat() if c.ends_at else None,
        "creative_url": c.creative_url, "status": campaign_status(c),
        "review_reason": c.review_reason,
        "reviewed_by": c.reviewed_by,
        "reviewed_at": c.reviewed_at.isoformat() if c.reviewed_at else None,
        "payment_status": c.payment_status,
        "payment_reference": c.payment_reference,
        "is_live": campaign_is_live(c),
        "created_at": c.created_at.isoformat() if c.created_at else None,
        **campaign_events(db, c.id),
    }


def live_campaign_restaurant_ids(db: Session) -> set[int]:
    """Restaurants with at least one live campaign (for the Sponsored
    label in discovery / Home / Explore)."""
    now = datetime.now(timezone.utc)
    ids = set()
    for c in (db.query(AdCampaign)
              .filter(AdCampaign.status.in_(("approved", "active"))).all()):
        if campaign_is_live(c, now):
            ids.add(c.restaurant_id)
    return ids


def record_event(db: Session, campaign_id: int, restaurant_id: int,
                 event_type: str, user_id: int | None) -> AdEvent:
    ev = AdEvent(campaign_id=campaign_id, restaurant_id=restaurant_id,
                 event_type=event_type, user_id=user_id)
    db.add(ev)
    db.flush()
    return ev


# ---------- Campaign attribution (honest rule) ----------
# An order counts as campaign-attributed ONLY when the ordering customer
# recorded an impression/click/menu_visit for that campaign on the same
# UTC calendar day, BEFORE the order was placed. The most recent such
# event wins. No event that day -> no attribution, however the customer
# found the restaurant. This is applied server-side in
# order_service.create_order and stored on Order.attributed_campaign_id.
ATTRIBUTION_RULE = ("Attributed only when the customer interacted with "
                    "the campaign (impression/click/menu_visit) on the same "
                    "UTC day, before placing the order.")

def attribute_campaign_for_order(db: Session, user_id: int,
                                 order_dt=None) -> int | None:
    from sqlalchemy import func as _func
    day = (order_dt or datetime.now(timezone.utc)).date()
    ev = (db.query(AdEvent)
          .filter(AdEvent.user_id == user_id,
                  _func.date(AdEvent.created_at) == day)
          .order_by(AdEvent.id.desc()).first())
    return ev.campaign_id if ev else None


def campaign_analytics(db: Session, campaign: AdCampaign) -> dict:
    """Daily series of real events + attributed orders/revenue/spend.
    Best-performing creative: a campaign has one creative; the field
    reports that creative with its own CTR so restaurants can compare
    across their own campaigns (see platform analytics)."""
    from collections import defaultdict
    events = db.query(AdEvent).filter_by(campaign_id=campaign.id).all()
    daily: dict[str, dict] = defaultdict(
        lambda: {"date": "", "impressions": 0, "clicks": 0, "menu_visits": 0,
                 "attributed_orders": 0, "attributed_revenue_paise": 0})
    for ev in events:
        day = str(ev.created_at.date()) if ev.created_at else "unknown"
        daily[day]["date"] = day
        key = {"impression": "impressions", "click": "clicks",
               "menu_visit": "menu_visits"}.get(ev.event_type)
        if key:
            daily[day][key] += 1
    orders = (db.query(Order).filter_by(attributed_campaign_id=campaign.id)
              .filter(Order.status.notin_(["CANCELLED", "REJECTED"])).all())
    for o in orders:
        day = str(o.created_at.date()) if o.created_at else "unknown"
        daily[day]["date"] = day
        daily[day]["attributed_orders"] += 1
        daily[day]["attributed_revenue_paise"] += o.total_paise or 0
    totals = campaign_events(db, campaign.id)
    impressions = totals["impressions"]
    clicks = totals["clicks"]
    revenue = sum(o.total_paise or 0 for o in orders)
    pkg = db.get(AdPackage, campaign.package_id) if campaign.package_id else None
    spend = pkg.price_paise if pkg else 0
    return {
        "campaign_id": campaign.id, "restaurant_id": campaign.restaurant_id,
        "package_code": campaign.package_code,
        "package_name": pkg.name if pkg else campaign.package_code,
        "status": campaign_status(campaign),
        "is_live": campaign_is_live(campaign),
        "attribution_rule": ATTRIBUTION_RULE,
        "impressions": impressions, "clicks": clicks,
        "menu_visits": totals["menu_visits"],
        "ctr_percent": round(clicks / impressions * 100, 2) if impressions else 0.0,
        "attributed_orders": len(orders),
        "attributed_revenue_paise": revenue,
        "spend_paise": spend,
        "revenue_per_rupee_spent": round(revenue / spend, 2) if spend else None,
        "best_creative": {"creative_url": campaign.creative_url,
                          "impressions": impressions, "clicks": clicks,
                          "ctr_percent": round(clicks / impressions * 100, 2) if impressions else 0.0},
        "daily_series": [daily[d] for d in sorted(daily)],
    }


def platform_campaign_analytics(db: Session, restaurant_ids: list[int] | None = None) -> dict:
    """Platform-wide campaign performance (admin): per-campaign rows +
    totals, scoped to the caller's restaurants when given."""
    q = db.query(AdCampaign)
    if restaurant_ids is not None:
        q = q.filter(AdCampaign.restaurant_id.in_(restaurant_ids))
    rows = [campaign_analytics(db, c) for c in q.order_by(AdCampaign.id.desc()).all()]
    return {
        "campaigns": rows,
        "totals": {
            "campaigns": len(rows),
            "impressions": sum(r["impressions"] for r in rows),
            "clicks": sum(r["clicks"] for r in rows),
            "menu_visits": sum(r["menu_visits"] for r in rows),
            "attributed_orders": sum(r["attributed_orders"] for r in rows),
            "attributed_revenue_paise": sum(r["attributed_revenue_paise"] for r in rows),
            "spend_paise": sum(r["spend_paise"] for r in rows),
        },
        "attribution_rule": ATTRIBUTION_RULE,
    }


def default_dates(package: AdPackage, starts_at=None):
    """Campaign window: starts now (or the requested start), ends after
    the package duration."""
    start = starts_at or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    return start, start + timedelta(days=package.duration_days)
