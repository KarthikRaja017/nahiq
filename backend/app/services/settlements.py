"""Restaurant settlement ledger.

Business model (owner's decision): a customer's UPI/online payment lands
in the PLATFORM OWNER's Razorpay account. The restaurant is then owed
the gross amount minus the Razorpay fee and the GST charged on that fee.
Every captured online payment creates exactly one ledger row here
(PENDING); the owner pays the restaurant out-of-band (bank transfer /
NEFT / UPI) and marks the row PAID with the payout reference in the
admin app. Razorpay Route (automatic splits to linked accounts) is the
later upgrade — see docs/razorpay-setup.md.

Maths (integer paise, Decimal ROUND_HALF_UP at each step):
    fee       = round(gross * fee_percent / 100)          (default 2%)
    fee_gst   = round(fee   * fee_gst_percent / 100)      (default 18%)
    net       = gross - fee - fee_gst
Example: ₹1,000.00 gross -> fee ₹20.00, GST ₹3.60, net ₹976.40.
Rates come from RAZORPAY_FEE_PERCENT / RAZORPAY_FEE_GST_PERCENT and are
snapshotted onto the row in basis points. The fee is deducted from the
restaurant's payout (owner decision, 2026-12-15). Settlements run on a
WEEKLY cycle by default (SETTLEMENT_CYCLE): each row belongs to the
Mon-Sun settlement week (Asia/Kolkata) in which the payment was captured,
and everything still PENDING from the current or earlier weeks is "due
this week" in the admin payout queue.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Order, Payment, Restaurant, RestaurantSettlement


IST = timezone(timedelta(hours=5, minutes=30), "Asia/Kolkata")
_VALID_CYCLES = {"daily", "weekly", "monthly", "manual"}


def settlement_cycle() -> str:
    """Configured payout cycle; anything unrecognised falls back to the
    owner's decided default, weekly."""
    cycle = str(getattr(settings, "SETTLEMENT_CYCLE", "weekly") or "weekly").lower()
    return cycle if cycle in _VALID_CYCLES else "weekly"


def _as_ist(value: datetime) -> datetime:
    # DB timestamps are UTC; SQLite returns them naive. Treat naive as UTC.
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(IST)


def week_start_for(value: datetime | date) -> date:
    """Monday (IST) of the settlement week containing `value`."""
    day = _as_ist(value).date() if isinstance(value, datetime) else value
    return day - timedelta(days=day.weekday())


def _week_label(start: date) -> str:
    end = start + timedelta(days=6)
    if start.year != end.year:
        return f"{start:%d %b %Y}–{end:%d %b %Y}"
    if start.month != end.month:
        return f"{start:%d %b}–{end:%d %b %Y}"
    return f"{start:%d}–{end:%d %b %Y}"


def week_dict(start: date) -> dict:
    return {"week_start": start.isoformat(),
            "week_end": (start + timedelta(days=6)).isoformat(),
            "label": _week_label(start)}


def current_week(now: datetime | None = None) -> dict:
    return week_dict(week_start_for(now or datetime.now(timezone.utc)))


def row_week(row: RestaurantSettlement) -> dict:
    return week_dict(week_start_for(row.created_at)) if row.created_at else {
        "week_start": None, "week_end": None, "label": None}


def group_by_week(rows: list[RestaurantSettlement]) -> list[dict]:
    """Ledger totals grouped by settlement week, newest week first."""
    by_week: dict[date, list[RestaurantSettlement]] = {}
    for r in rows:
        if r.created_at:
            by_week.setdefault(week_start_for(r.created_at), []).append(r)
    return [{**week_dict(start), **summarise(wrows)}
            for start, wrows in sorted(by_week.items(), reverse=True)]


def compute_settlement(gross_paise: int, fee_percent: float | None = None,
                       fee_gst_percent: float | None = None) -> dict:
    """Pure settlement maths. Returns paise ints + the rates used (bps)."""
    fee_pct = settings.RAZORPAY_FEE_PERCENT if fee_percent is None else fee_percent
    gst_pct = settings.RAZORPAY_FEE_GST_PERCENT if fee_gst_percent is None else fee_gst_percent
    gross = Decimal(int(gross_paise))
    fee = int((gross * Decimal(str(fee_pct)) / 100).quantize(Decimal("1"), ROUND_HALF_UP))
    fee_gst = int((Decimal(fee) * Decimal(str(gst_pct)) / 100).quantize(Decimal("1"), ROUND_HALF_UP))
    return {
        "gross_paise": int(gross_paise),
        "fee_paise": fee,
        "fee_gst_paise": fee_gst,
        "net_paise": int(gross_paise) - fee - fee_gst,
        "fee_rate_bps": int(round(fee_pct * 100)),
        "fee_gst_rate_bps": int(round(gst_pct * 100)),
    }


def create_settlement_for_payment(db: Session, order: Order,
                                  payment: Payment) -> RestaurantSettlement:
    """Idempotent: one ledger row per payment. Called on every capture
    path (checkout verify, webhook, dev simulate-paid); a second call for
    the same payment returns the existing row unchanged."""
    existing = (db.query(RestaurantSettlement)
                .filter_by(payment_id=payment.id).first())
    if existing:
        # Backfill the provider payment id if the first path didn't know it.
        if not existing.provider_payment_id and payment.provider_payment_id:
            existing.provider_payment_id = payment.provider_payment_id
        return existing
    amounts = compute_settlement(payment.amount_paise or order.total_paise)
    row = RestaurantSettlement(
        restaurant_id=order.restaurant_id,
        order_id=order.id,
        payment_id=payment.id,
        provider=payment.provider or "razorpay",
        provider_payment_id=payment.provider_payment_id,
        status="PENDING",
        **amounts,
    )
    db.add(row)
    db.flush()
    return row


def reverse_pending_settlement(db: Session, order: Order) -> None:
    """A full refund before payout makes the ledger row unpayable.
    An already-PAID row is left alone — recovering that money from the
    restaurant is a manual owner decision, not a silent ledger edit."""
    rows = (db.query(RestaurantSettlement)
            .filter_by(order_id=order.id, status="PENDING").all())
    for row in rows:
        row.status = "REVERSED"
    if rows:
        db.flush()


def settlement_dict(row: RestaurantSettlement,
                    restaurant_name: str | None = None) -> dict:
    return {
        "id": row.id,
        "restaurant_id": row.restaurant_id,
        "restaurant_name": restaurant_name,
        "order_id": row.order_id,
        "payment_id": row.payment_id,
        "provider": row.provider,
        "demo": row.provider == "simulated",
        "provider_payment_id": row.provider_payment_id,
        "gross_paise": row.gross_paise,
        "fee_paise": row.fee_paise,
        "fee_gst_paise": row.fee_gst_paise,
        "total_fee_paise": row.fee_paise + row.fee_gst_paise,
        "net_paise": row.net_paise,
        "fee_rate_bps": row.fee_rate_bps,
        "fee_gst_rate_bps": row.fee_gst_rate_bps,
        "status": row.status,
        "payout_reference": row.payout_reference,
        "paid_at": row.paid_at.isoformat() if row.paid_at else None,
        "notes": row.notes,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        **{f"settlement_{k}": v for k, v in row_week(row).items()},
    }


def summarise(rows: list[RestaurantSettlement],
              now: datetime | None = None) -> dict:
    """Totals over ledger rows. REVERSED rows are excluded from money
    totals (refunded before payout — never owed, never collected).
    due_this_week = PENDING rows from the current or earlier settlement
    weeks (weekly cycle: everything still unpaid is due at this week's
    payout run)."""
    live = [r for r in rows if r.status != "REVERSED"]
    pending = [r for r in live if r.status == "PENDING"]
    paid = [r for r in live if r.status == "PAID"]
    this_week = week_start_for(now or datetime.now(timezone.utc))
    due = [r for r in pending if r.created_at
           and week_start_for(r.created_at) <= this_week]
    return {
        "count": len(live),
        "collected_paise": sum(r.gross_paise for r in live),
        "fees_paise": sum(r.fee_paise + r.fee_gst_paise for r in live),
        "net_paise": sum(r.net_paise for r in live),
        "pending_count": len(pending),
        "pending_paise": sum(r.net_paise for r in pending),
        "paid_count": len(paid),
        "paid_paise": sum(r.net_paise for r in paid),
        "due_this_week_count": len(due),
        "due_this_week_paise": sum(r.net_paise for r in due),
    }


def restaurant_names(db: Session, rows: list[RestaurantSettlement]) -> dict[int, str]:
    ids = {r.restaurant_id for r in rows}
    if not ids:
        return {}
    return {r.id: r.name for r in
            db.query(Restaurant).filter(Restaurant.id.in_(ids)).all()}
