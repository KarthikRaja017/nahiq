"""Webhook delivery job (Phase 4, Scale).

Delivers due rows from the webhook_deliveries outbox with the retry
policy in services/webhooks.py (up to 5 attempts; backoff 1m, 5m, 15m,
60m, 240m; then failed). Run from a scheduler, never in-process:
  python -m app.jobs.webhook_delivery   (from backend/)
Idempotent: only pending + due rows are attempted.
"""
import logging
import os
import sys

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from app.core.database import SessionLocal
from app.services import webhooks as webhook_service

logger = logging.getLogger("nahiq.webhook_delivery")


def main() -> dict:
    db = SessionLocal()
    try:
        result = webhook_service.run_webhook_delivery_job(db)
    finally:
        db.close()
    logger.info("Webhook delivery job: %s", result)
    print(result)
    return result


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()
