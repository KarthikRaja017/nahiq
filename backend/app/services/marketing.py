"""Phase 4 (Scale) — automated marketing campaigns.

Admin creates a campaign with a rule type and audience JSON:
  lapsed      — customers with a previous order whose LAST order was at
                least min_inactive_days ago (default 30).
  first_order — customers who signed up within max_days_since_signup
                (default 7) and have never placed an order.
  birthday    — customers whose date_of_birth month is the current month
                (optionally restricted to min_tier, e.g. Gold — the tier
                perk for Gold/Platinum members).
  welcome     — same audience as first_order; kept as a separate rule so
                the welcome offer and the first-order nudge can differ.

Frequency cap (enforced, not advisory): at most ONE send per customer
per campaign per 7 days, plus a UNIQUE (campaign, user, period_key)
constraint so a duplicate run can never double-send. period_key is the
ISO week for lapsed/first_order/welcome and YYYY-MM for birthday.

Execution creates a real coupon (unique code per customer+period) and a
Notification row, and records a MarketingSend with status "queued".
Email/SMS sending stays behind the existing provider interface — with no
provider configured the message is QUEUED, never claimed as sent.
"""
import json
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (Coupon, CustomerProfile, LoyaltyAccount,
                        MarketingCampaign, MarketingSend, Notification,
                        Order, User)
logger = logging.getLogger("nahiq.marketing")

FREQUENCY_CAP_DAYS = 7
RULE_TYPES = ("lapsed", "first_order", "birthday", "welcome")


def _audience(campaign: MarketingCampaign) -> dict:
    try:
        return json.loads(campaign.audience_json or "{}")
    except ValueError:
        return {}


def _period_key(rule_type: str, now: datetime) -> str:
    if rule_type == "birthday":
        return now.strftime("%Y-%m")
    iso = now.isocalendar()
    return f"{iso[0]}-W{iso[1]:02d}"


def _last_order_dates(db: Session) -> dict[int, datetime]:
    rows = (db.query(Order.user_id, func.max(Order.created_at))
            .filter(~Order.status.in_(("CANCELLED", "REJECTED")))
            .group_by(Order.user_id).all())
    return {uid: last for uid, last in rows}


def _tier_map(db: Session) -> dict[int, str]:
    return {a.user_id: a.tier for a in db.query(LoyaltyAccount).all()}


def evaluate_audience(db: Session, campaign: MarketingCampaign,
                      now: datetime | None = None) -> list[User]:
    """Real audience evaluation against customer data. Returns the users
    who match the rule AND are inside the frequency cap."""
    now = now or datetime.now(timezone.utc)
    now_naive = now.replace(tzinfo=None)
    aud = _audience(campaign)
    min_inactive = int(aud.get("min_inactive_days", 30))
    max_signup_days = int(aud.get("max_days_since_signup", 7))
    min_tier = aud.get("min_tier")
    tier_rank = {"Regular": 0, "Gold": 1, "Platinum": 2}
    tiers = _tier_map(db)
    last_orders = _last_order_dates(db)
    users = db.query(User).filter_by(role="customer", is_active=True).all()
    matched: list[User] = []
    for user in users:
        if min_tier and tier_rank.get(tiers.get(user.id, "Regular"), 0) < tier_rank.get(min_tier, 0):
            continue
        last = last_orders.get(user.id)
        created = user.created_at or now_naive
        if campaign.rule_type == "lapsed":
            if last is None:
                continue
            if (now_naive - last).days < min_inactive:
                continue
        elif campaign.rule_type in ("first_order", "welcome"):
            if last is not None:
                continue
            if (now_naive - created).days > max_signup_days:
                continue
        elif campaign.rule_type == "birthday":
            profile = db.query(CustomerProfile).filter_by(user_id=user.id).first()
            if not profile or not profile.date_of_birth:
                continue
            if profile.date_of_birth.month != now.month:
                continue
        else:
            continue
        matched.append(user)
    # Frequency cap: no send for this campaign+user in the last 7 days.
    cap_cutoff = now_naive - timedelta(days=FREQUENCY_CAP_DAYS)
    recent = {s.user_id for s in
              db.query(MarketingSend).filter_by(campaign_id=campaign.id)
              .filter(MarketingSend.created_at >= cap_cutoff).all()}
    period = _period_key(campaign.rule_type, now)
    already_this_period = {s.user_id for s in
                           db.query(MarketingSend)
                           .filter_by(campaign_id=campaign.id, period_key=period).all()}
    return [u for u in matched if u.id not in recent and u.id not in already_this_period]


def _make_coupon(db: Session, campaign: MarketingCampaign, user: User, period: str) -> Coupon:
    aud = _audience(campaign)
    code = f"{campaign.name.upper().replace(' ', '')[:12]}-{user.id}-{period}".replace("/", "-")[:40]
    valid_days = int(aud.get("valid_days", 14))
    coupon = Coupon(
        code=code, restaurant_id=None,
        discount_type=aud.get("discount_type", "percent"),
        discount_value=int(aud.get("discount_value", 10)),
        max_discount_paise=aud.get("max_discount_paise"),
        min_order_paise=int(aud.get("min_order_paise", 0)),
        valid_from=datetime.now(timezone.utc).replace(tzinfo=None),
        valid_until=datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=valid_days),
        is_active=True, funding_source="nahiq_funded", created_by=campaign.created_by)
    db.add(coupon)
    db.flush()
    return coupon


def run_campaign(db: Session, campaign: MarketingCampaign,
                 now: datetime | None = None) -> dict:
    """Evaluate one active campaign and queue its sends. Returns counts.
    Idempotent: re-running in the same period sends nothing new."""
    now = now or datetime.now(timezone.utc)
    if campaign.status != "active":
        return {"campaign_id": campaign.id, "status": "paused", "queued": 0, "skipped": 0}
    audience = evaluate_audience(db, campaign, now=now)
    period = _period_key(campaign.rule_type, now)
    queued = 0
    for user in audience:
        coupon = _make_coupon(db, campaign, user, period)
        db.add(Notification(
            user_id=user.id, type="promo", reference_id=coupon.id,
            title=f"Offer from NahiQ: {campaign.name}",
            body=(f"Your coupon {coupon.code} is ready — "
                  f"{coupon.discount_value}{'%' if coupon.discount_type == 'percent' else ' paise'} off. "
                  "Valid for 14 days. (Demo mode: queued in-app, no email/SMS sent.)")))
        db.add(MarketingSend(campaign_id=campaign.id, user_id=user.id,
                             coupon_id=coupon.id, period_key=period, status="queued"))
        queued += 1
    db.commit()
    return {"campaign_id": campaign.id, "status": "active", "queued": queued,
            "skipped": 0, "period_key": period}


def run_all_active_campaigns(db: Session, now: datetime | None = None) -> list[dict]:
    campaigns = (db.query(MarketingCampaign).filter_by(status="active")
                 .order_by(MarketingCampaign.id).all())
    return [run_campaign(db, c, now=now) for c in campaigns]


def campaign_stats(db: Session, campaign: MarketingCampaign) -> dict:
    sends = db.query(MarketingSend).filter_by(campaign_id=campaign.id).all()
    coupon_ids = [s.coupon_id for s in sends if s.coupon_id]
    redemptions = 0
    if coupon_ids:
        from app.models import CouponRedemption
        redemptions = (db.query(CouponRedemption)
                       .filter(CouponRedemption.coupon_id.in_(coupon_ids),
                               CouponRedemption.status == "applied").count())
    return {"campaign_id": campaign.id, "name": campaign.name,
            "rule_type": campaign.rule_type, "status": campaign.status,
            "sends": len(sends),
            "queued": sum(1 for s in sends if s.status == "queued"),
            "redemptions": redemptions}
