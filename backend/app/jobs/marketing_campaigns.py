"""Automated marketing campaigns job (Phase 4, Scale).

Evaluates every active campaign against real customer data and queues
coupon + in-app notification sends (status "queued" — email/SMS stay
behind the provider interface; nothing is claimed as sent). Enforces
the 1-message-per-customer-per-7-days cap and the per-period
uniqueness (see services/marketing.py). Run from a scheduler:
  python -m app.jobs.marketing_campaigns   (from backend/)
Idempotent: re-running in the same period queues nothing new.
"""
import logging
import os
import sys

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from app.core.database import SessionLocal
from app.services import marketing as marketing_service

logger = logging.getLogger("nahiq.marketing_campaigns")


def main() -> list[dict]:
    db = SessionLocal()
    try:
        results = marketing_service.run_all_active_campaigns(db)
    finally:
        db.close()
    logger.info("Marketing job: %s", results)
    print(results)
    return results


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()
