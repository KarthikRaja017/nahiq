"""Auto-reject job (Phase 4).

Cancels orders that stayed PENDING_ACCEPTANCE longer than the configured
timeout (default 10 min, env ORDER_ACCEPT_TIMEOUT_MINUTES) and releases
their pickup slot. Paid orders get a Refund row (status PENDING — no live
gateway call exists yet; the refund is queued for the gateway) and
payment_status REFUND_PENDING.

Run from a scheduler, never in-process:
  python -m app.jobs.auto_reject        (from backend/)
  python -m backend.app.jobs.auto_reject (from the repo root)

Idempotent: only PENDING_ACCEPTANCE orders are touched, so a re-run
finds nothing to do. Every cancellation writes an audit-log entry.
Slot release reuses pickup_service.release_slot via
order_service.transition_status — it is not duplicated here.
"""
import logging
import os
import sys
from datetime import datetime, timedelta, timezone

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.deps import log_audit
from app.models import Order, Refund
from app.services import order_service

logger = logging.getLogger("nahiq.auto_reject")


def auto_reject_orders(db: Session, timeout_minutes: int | None = None,
                       now: datetime | None = None) -> list[int]:
    """Cancel every unaccepted order older than the timeout. Returns the
    cancelled order ids."""
    timeout = timeout_minutes if timeout_minutes is not None else settings.ORDER_ACCEPT_TIMEOUT_MINUTES
    now = now or datetime.now(timezone.utc)
    # Models use plain DateTime (no tz): compare in naive UTC so SQLite
    # and Postgres behave the same.
    cutoff = now.replace(tzinfo=None) - timedelta(minutes=timeout)
    orders = (db.query(Order)
              .filter(Order.status == "PENDING_ACCEPTANCE",
                      Order.created_at < cutoff)
              .order_by(Order.id).all())
    cancelled: list[int] = []
    for order in orders:
        was_paid = order.payment_status in ("PAID", "AUTHORIZED")
        if was_paid:
            db.add(Refund(order_id=order.id, amount_paise=order.total_paise,
                          reason="Auto-cancelled: restaurant did not accept in time",
                          status="PENDING", initiated_by=None))
            order.payment_status = "REFUND_PENDING"
        order_service.transition_status(
            db, order, "CANCELLED", user=_SystemUser(),
            reason="Auto-cancelled: restaurant did not accept within "
                   f"{timeout} minutes")
        log_audit(db, None, "order.auto_rejected", "order", order.id,
                  {"timeout_minutes": timeout,
                   "refund_queued": was_paid})
        logger.info("Auto-rejected order %s (paid=%s)", order.id, was_paid)
        cancelled.append(order.id)
    db.commit()
    return cancelled


class _SystemUser:
    """Stand-in actor for transition_status, which only needs .id."""

    id = None


def run() -> dict:
    from app.core.database import Base, engine

    Base.metadata.create_all(bind=engine)  # no-op when tables already exist
    db = SessionLocal()
    try:
        ids = auto_reject_orders(db)
        result = {"auto_rejected": ids,
                  "timeout_minutes": settings.ORDER_ACCEPT_TIMEOUT_MINUTES}
        logger.info("Auto-reject job done: %s", result)
        return result
    finally:
        db.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, stream=sys.stdout)
    print(run())
