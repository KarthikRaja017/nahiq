"""Unpaid-expiry job (Phase 4).

Cancels orders that stayed unpaid (payment_status PENDING) longer than
the configured timeout (default 15 min, env UNPAID_ORDER_TIMEOUT_MINUTES)
and releases their pickup slot.

Run from a scheduler, never in-process:
  python -m app.jobs.unpaid_expiry        (from backend/)
  python -m backend.app.jobs.unpaid_expiry (from the repo root)

Idempotent: only PENDING_ACCEPTANCE + PENDING-payment orders are touched,
so a re-run finds nothing to do. Every cancellation writes an audit-log
entry. Slot release reuses pickup_service.release_slot via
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
from app.models import Order
from app.services import order_service

logger = logging.getLogger("nahiq.unpaid_expiry")


class _SystemUser:
    """Stand-in actor for transition_status, which only needs .id."""

    id = None


def expire_unpaid_orders(db: Session, timeout_minutes: int | None = None,
                         now: datetime | None = None) -> list[int]:
    """Cancel every unpaid, unaccepted order older than the timeout.
    Returns the cancelled order ids."""
    timeout = timeout_minutes if timeout_minutes is not None else settings.UNPAID_ORDER_TIMEOUT_MINUTES
    now = now or datetime.now(timezone.utc)
    # Models use plain DateTime (no tz): compare in naive UTC so SQLite
    # and Postgres behave the same.
    cutoff = now.replace(tzinfo=None) - timedelta(minutes=timeout)
    orders = (db.query(Order)
              .filter(Order.status == "PENDING_ACCEPTANCE",
                      Order.payment_status == "PENDING",
                      Order.created_at < cutoff)
              .order_by(Order.id).all())
    cancelled: list[int] = []
    for order in orders:
        order_service.transition_status(
            db, order, "CANCELLED", user=_SystemUser(),
            reason=f"Auto-cancelled: unpaid for over {timeout} minutes")
        log_audit(db, None, "order.unpaid_expired", "order", order.id,
                  {"timeout_minutes": timeout})
        logger.info("Expired unpaid order %s", order.id)
        cancelled.append(order.id)
    db.commit()
    return cancelled


def run() -> dict:
    from app.core.database import Base, engine

    Base.metadata.create_all(bind=engine)  # no-op when tables already exist
    db = SessionLocal()
    try:
        ids = expire_unpaid_orders(db)
        result = {"unpaid_expired": ids,
                  "timeout_minutes": settings.UNPAID_ORDER_TIMEOUT_MINUTES}
        logger.info("Unpaid-expiry job done: %s", result)
        return result
    finally:
        db.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, stream=sys.stdout)
    print(run())
