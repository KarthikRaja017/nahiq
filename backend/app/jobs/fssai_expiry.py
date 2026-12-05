"""FSSAI expiry job (Phase 1 compliance).

Run daily at 00:05 IST — e.g. a Render cron job, a systemd timer, or any
scheduler that can run ``python -m backend.app.jobs.fssai_expiry`` from the
``backend/`` directory. No scheduler is wired in-process: this module is
only the job itself, so it stays safe to run manually or from any cron.

What it does:
- ``suspend_expired(db)`` — restaurants whose FSSAI expired and are still
  active are suspended (``is_active=False``,
  ``verification_status='suspended_fssai_expired'``) with an audit-log
  entry each. Public discovery, pickup slots and order creation already
  reject expired licences in real time; this job is the backstop that
  also flips the stored flags.
- ``expiring_soon(db, days)`` — restaurants expiring within ``days`` days,
  for the 30/7/0-day reminders. Today it writes a ``Notification`` row for
  the restaurant owner (in-app) and logs a line; real email needs Resend
  keys (``RESEND_API_KEY``) and is intentionally not wired — see the
  ``_send_reminder`` docstring.
"""
import logging
import os
import sys
from datetime import date, timedelta

# Entrypoint is `python -m backend.app.jobs.fssai_expiry` from the repo root
# (or `python -m app.jobs.fssai_expiry` from backend/): make sure the
# backend/ directory is on sys.path so `import app...` resolves either way.
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.deps import log_audit
from app.models import Notification, Restaurant
from app.services.compliance import fssai_status

logger = logging.getLogger("nahiq.fssai_expiry")

REMINDER_DAYS = (30, 7, 0)


def suspend_expired(db: Session, today: date | None = None) -> list[Restaurant]:
    """Suspend every still-active restaurant whose FSSAI has expired."""
    today = today or date.today()
    rows = (db.query(Restaurant)
            .filter(Restaurant.deleted_at.is_(None),
                    Restaurant.is_active.is_(True),
                    Restaurant.fssai_valid_until.isnot(None),
                    Restaurant.fssai_valid_until < today)
            .all())
    for r in rows:
        r.is_active = False
        r.is_verified = False
        r.verification_status = "suspended_fssai_expired"
        log_audit(db, None, "restaurant.fssai_suspended", "restaurant", r.id,
                  {"fssai_valid_until": str(r.fssai_valid_until),
                   "reason": "FSSAI licence expired"})
        logger.warning("Suspended restaurant %s (%s): FSSAI expired %s",
                       r.id, r.name, r.fssai_valid_until)
    db.commit()
    return rows


def expiring_soon(db: Session, days: int, today: date | None = None) -> list[Restaurant]:
    """Restaurants whose FSSAI expires within ``days`` days (not yet expired)."""
    today = today or date.today()
    horizon = today + timedelta(days=days)
    return (db.query(Restaurant)
            .filter(Restaurant.deleted_at.is_(None),
                    Restaurant.fssai_valid_until.isnot(None),
                    Restaurant.fssai_valid_until >= today,
                    Restaurant.fssai_valid_until <= horizon)
            .order_by(Restaurant.fssai_valid_until).all())


def send_reminders(db: Session, today: date | None = None) -> dict[int, list[Restaurant]]:
    """30/7/0-day reminder hooks.

    Writes an in-app ``Notification`` for each restaurant owner and logs
    a line per restaurant. Real email is NOT sent here: it needs Resend
    keys (``RESEND_API_KEY`` + a verified sender domain) — wire that in
    ``_send_reminder`` when the keys exist; until then the notification
    row + log line are the reminder record.
    """
    today = today or date.today()
    out: dict[int, list[Restaurant]] = {}
    for days in REMINDER_DAYS:
        rows = expiring_soon(db, days, today=today)
        out[days] = rows
        for r in rows:
            if r.owner_id:
                db.add(Notification(
                    user_id=r.owner_id,
                    title="FSSAI licence expiring soon" if days else "FSSAI licence expires today",
                    body=(f"{r.name}: FSSAI licence {r.fssai_license_number or ''} "
                          f"expires on {r.fssai_valid_until}. Renew it in the "
                          f"restaurant portal so orders are not paused."),
                    type="system", reference_id=r.id))
            logger.info("FSSAI reminder (%s-day) restaurant %s (%s) expires %s",
                        days, r.id, r.name, r.fssai_valid_until)
    db.commit()
    return out


def run() -> dict:
    from app.core.database import Base, engine

    Base.metadata.create_all(bind=engine)  # no-op when tables already exist
    db = SessionLocal()
    try:
        suspended = suspend_expired(db)
        reminders = send_reminders(db)
        result = {"suspended": [r.id for r in suspended],
                  "reminders": {str(k): [r.id for r in v] for k, v in reminders.items()},
                  "fssai_status_counts": {
                      s: sum(1 for r in db.query(Restaurant).all() if fssai_status(r) == s)
                      for s in ("valid", "expiring_soon", "expired")}}
        logger.info("FSSAI expiry job done: %s", result)
        return result
    finally:
        db.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, stream=sys.stdout)
    print(run())
