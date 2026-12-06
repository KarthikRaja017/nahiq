"""Phase 4 (Scale) — loyalty points and tiers.

Rates come from platform_settings (never hardcoded in logic):
  loyalty_earn_paise_per_point  default 1000 (1 point per Rs.10 paid)
  loyalty_point_value_paise     default 100  (1 point = Rs.1 at checkout)
  loyalty_max_redeem_percent    default 20   (at most 20% of subtotal)

Rules enforced server-side:
- Points are earned only when an order reaches PAID, once per order
  (idempotent on order_id + kind='earn').
- Points are deducted only on successful payment (the redemption is
  recorded on the order at creation, the balance moves at PAID).
- On cancellation / rejection / refund the redeemed points are credited
  back and any earned points are debited (idempotent on kind='refund').

Tiers (trailing-90-day paid spend): Regular < Rs.5,000, Gold
Rs.5,000–19,999, Platinum >= Rs.20,000. Recomputed whenever points
are earned.
"""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (CustomerProfile, LoyaltyAccount, LoyaltyTransaction,
                        Order, PlatformSetting)

GOLD_THRESHOLD_PAISE = 500_000
PLATINUM_THRESHOLD_PAISE = 2_000_000

DEFAULTS = {"loyalty_earn_paise_per_point": 1000,
            "loyalty_point_value_paise": 100,
            "loyalty_max_redeem_percent": 20}


def get_setting(db: Session, key: str) -> int:
    row = db.query(PlatformSetting).filter_by(key=key).first()
    if row:
        try:
            return int(row.value)
        except (TypeError, ValueError):
            pass
    return DEFAULTS[key]


def get_account(db: Session, user_id: int) -> LoyaltyAccount:
    acct = db.query(LoyaltyAccount).filter_by(user_id=user_id).first()
    if not acct:
        acct = LoyaltyAccount(user_id=user_id, points_balance=0, lifetime_earned=0, tier="Regular")
        db.add(acct)
        db.flush()
    return acct


def trailing_90d_spend(db: Session, user_id: int, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    since = now.replace(tzinfo=None) - timedelta(days=90)
    total = (db.query(func.coalesce(func.sum(Order.total_paise), 0))
             .filter(Order.user_id == user_id, Order.payment_status == "PAID",
                     Order.created_at >= since).scalar())
    return int(total or 0)


def tier_for_spend(spend_paise: int) -> str:
    if spend_paise >= PLATINUM_THRESHOLD_PAISE:
        return "Platinum"
    if spend_paise >= GOLD_THRESHOLD_PAISE:
        return "Gold"
    return "Regular"


def account_out(db: Session, user_id: int) -> dict:
    acct = get_account(db, user_id)
    acct.tier = tier_for_spend(trailing_90d_spend(db, user_id))
    db.flush()
    txns = (db.query(LoyaltyTransaction).filter_by(user_id=user_id)
            .order_by(LoyaltyTransaction.id.desc()).limit(20).all())
    profile = db.query(CustomerProfile).filter_by(user_id=user_id).first()
    return {
        "user_id": user_id, "points_balance": acct.points_balance,
        "lifetime_earned": acct.lifetime_earned, "tier": acct.tier,
        "trailing_90d_spend_paise": trailing_90d_spend(db, user_id),
        "earn_paise_per_point": get_setting(db, "loyalty_earn_paise_per_point"),
        "point_value_paise": get_setting(db, "loyalty_point_value_paise"),
        "max_redeem_percent": get_setting(db, "loyalty_max_redeem_percent"),
        "date_of_birth": str(profile.date_of_birth) if profile and profile.date_of_birth else None,
        "transactions": [{"id": t.id, "order_id": t.order_id, "kind": t.kind,
                          "points": t.points, "balance_after": t.balance_after,
                          "reason": t.reason,
                          "created_at": t.created_at.isoformat() if t.created_at else None}
                         for t in txns],
    }


def validate_redemption(db: Session, user_id: int, points: int, subtotal_paise: int) -> int:
    """Validate a points redemption at checkout. Returns the discount in
    paise. Raises 400 on any violation (insufficient balance, over cap)."""
    if points <= 0:
        return 0
    acct = get_account(db, user_id)
    if points > acct.points_balance:
        raise HTTPException(status_code=400,
                            detail=f"Insufficient loyalty points (balance {acct.points_balance})")
    value = points * get_setting(db, "loyalty_point_value_paise")
    cap_percent = get_setting(db, "loyalty_max_redeem_percent")
    cap = subtotal_paise * cap_percent // 100
    if value > cap:
        raise HTTPException(
            status_code=400,
            detail=f"Points redemption is capped at {cap_percent}% of the subtotal "
                   f"(max {cap // 100} points worth Rs.{cap / 100:.0f} on this order)")
    if value > subtotal_paise:
        raise HTTPException(status_code=400, detail="Points discount cannot exceed the subtotal")
    return value


def _apply(db: Session, acct: LoyaltyAccount, user_id: int, order_id: int | None,
           kind: str, delta: int, reason: str) -> LoyaltyTransaction:
    acct.points_balance += delta
    if acct.points_balance < 0:  # never go negative — clamp and record the shortfall
        delta += -acct.points_balance
        acct.points_balance = 0
    if kind == "earn":
        acct.lifetime_earned += max(delta, 0)
    txn = LoyaltyTransaction(user_id=user_id, order_id=order_id, kind=kind,
                             points=delta, balance_after=acct.points_balance, reason=reason)
    db.add(txn)
    db.flush()
    return txn


def earn_for_paid_order(db: Session, order: Order) -> int:
    """Credit points for a PAID order. Idempotent: a second call for the
    same order is a no-op. Returns points earned (0 if already earned or
    the order is not PAID)."""
    if order.payment_status != "PAID":
        return 0
    existing = (db.query(LoyaltyTransaction)
                .filter_by(order_id=order.id, kind="earn").first())
    if existing:
        return 0
    rate = get_setting(db, "loyalty_earn_paise_per_point")
    points = int(order.total_paise) // rate if rate > 0 else 0
    acct = get_account(db, order.user_id)
    if points > 0:
        _apply(db, acct, order.user_id, order.id, "earn", points,
               f"Points for paid order #{order.id}")
    order.points_earned = points
    acct.tier = tier_for_spend(trailing_90d_spend(db, order.user_id))
    db.flush()
    return points


def deduct_redemption_on_payment(db: Session, order: Order) -> int:
    """Deduct the points the customer redeemed on this order. Called only
    from the PAID transition (never at order creation). Idempotent."""
    if order.payment_status != "PAID" or not order.points_redeemed:
        return 0
    existing = (db.query(LoyaltyTransaction)
                .filter_by(order_id=order.id, kind="redeem").first())
    if existing:
        return 0
    acct = get_account(db, order.user_id)
    _apply(db, acct, order.user_id, order.id, "redeem", -int(order.points_redeemed),
           f"Points redeemed on order #{order.id}")
    db.flush()
    return int(order.points_redeemed)


def refund_for_cancelled_order(db: Session, order: Order) -> dict:
    """On cancellation / rejection / refund: credit back redeemed points
    and debit any earned points. Idempotent per kind per order."""
    result = {"redeemed_refunded": 0, "earned_reversed": 0}
    acct = get_account(db, order.user_id)
    if order.points_redeemed:
        # A refund row covers the redeemed-points credit-back; the earned
        # reversal is a separate row with the same kind — distinguish by
        # reason, so each half is idempotent on its own.
        redeemed_back = (db.query(LoyaltyTransaction)
                         .filter_by(order_id=order.id, kind="refund")
                         .filter(LoyaltyTransaction.reason.like("Redeemed points refunded%")).first())
        if not redeemed_back:
            _apply(db, acct, order.user_id, order.id, "refund", int(order.points_redeemed),
                   f"Redeemed points refunded for cancelled order #{order.id}")
            result["redeemed_refunded"] = int(order.points_redeemed)
    earned = (db.query(LoyaltyTransaction)
              .filter_by(order_id=order.id, kind="earn").first())
    if earned and earned.points > 0:
        reversed_row = (db.query(LoyaltyTransaction)
                        .filter_by(order_id=order.id, kind="refund")
                        .filter(LoyaltyTransaction.reason.like("Earned points reversed%")).first())
        if not reversed_row:
            _apply(db, acct, order.user_id, order.id, "refund", -int(earned.points),
                   f"Earned points reversed for cancelled order #{order.id}")
            result["earned_reversed"] = int(earned.points)
    db.flush()
    return result


def mark_paid(db: Session, order: Order) -> dict:
    """Shared PAID side-effects for every payment path (simulated-paid
    and the provider webhook): earn points, deduct redeemed points."""
    return {"points_earned": earn_for_paid_order(db, order),
            "points_redeemed": deduct_redemption_on_payment(db, order)}
