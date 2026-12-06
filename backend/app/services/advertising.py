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

from app.models import AdCampaign, AdEvent, AdPackage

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


def default_dates(package: AdPackage, starts_at=None):
    """Campaign window: starts now (or the requested start), ends after
    the package duration."""
    start = starts_at or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    return start, start + timedelta(days=package.duration_days)
