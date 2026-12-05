"""Phase 1 compliance helpers — FSSAI validity.

One place for the rule every surface shares: a restaurant is FSSAI-valid
only while ``fssai_valid_until`` is set and >= today. A missing expiry is
NOT valid (the licence was never supplied), so legacy rows without FSSAI
data stay hidden from public discovery until they are onboarded/renewed.
"""
from datetime import date

from app.models import Restaurant


def today() -> date:
    return date.today()


def fssai_expired(r: Restaurant) -> bool:
    """True when the licence is missing or its expiry is before today."""
    return not r.fssai_valid_until or r.fssai_valid_until < today()


def fssai_status(r: Restaurant, days: int = 30) -> str:
    """valid | expiring_soon | expired — drives the admin FSSAI filter."""
    if fssai_expired(r):
        return "expired"
    if (r.fssai_valid_until - today()).days <= days:
        return "expiring_soon"
    return "valid"


def publicly_visible(r: Restaurant) -> bool:
    """The public-discovery guard (GET /restaurants list + detail):
    verified, active, not deleted, FSSAI valid and non-expired."""
    return (r.deleted_at is None and r.is_verified and r.is_active
            and not fssai_expired(r))
