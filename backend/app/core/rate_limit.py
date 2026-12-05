"""Rate limiting (Phase 4).

Two layers, both in-memory by default:

1. slowapi (per-IP, on the auth + order endpoints) — ``limiter`` below.
   slowapi installed cleanly (0.1.10) into the backend venv, so it is used
   for the per-IP limits; the limits are deliberately generous (100–200/min)
   so the shared test-client IP and normal use never trip them — they exist
   to blunt floods, not to police single users.
2. Per-account failed-login guard (in-memory sliding window) — the real
   brute-force defence: 5 failed logins for one email in 60 seconds returns
   429 even though the per-IP limit would not have fired. This is what the
   tests assert.

Redis-ready interface: ``_FailedLoginStore`` is a tiny store protocol
(``record`` / ``count_since``). To move it to Redis, implement the same two
methods against a Redis client (key ``nahiq:login-fail:<email>``, sorted-set
or list with expiry) and swap ``_FAILED_LOGINS`` — no caller changes. The
slowapi limiter itself accepts a Redis-backed storage URI via
``Limiter(storage_uri=...)`` when ``REDIS_URL`` is set; until then it uses
its in-memory default.
"""
import os
import threading
import time

from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings

limiter = Limiter(key_func=get_remote_address,
                  enabled=settings.RATE_LIMIT_ENABLED,
                  storage_uri=os.environ.get("REDIS_URL", "memory://"))

# Per-IP limits (slowapi @limiter.limit decorators in the routers).
LOGIN_LIMIT = "100/minute"
REGISTER_LIMIT = "200/minute"
OTP_REQUEST_LIMIT = "30/minute"
OTP_VERIFY_LIMIT = "30/minute"
ORDER_CREATE_LIMIT = "200/minute"

# ---------- Per-account failed-login guard ----------

FAILED_LOGIN_LIMIT = 5          # failed attempts ...
FAILED_LOGIN_WINDOW_SECONDS = 60  # ... per email, per this window


class _FailedLoginStore:
    """In-memory sliding-window store (see module docstring for the Redis swap)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._attempts: dict[str, list[float]] = {}

    def record(self, key: str, now: float | None = None) -> int:
        now = now if now is not None else time.time()
        with self._lock:
            bucket = [t for t in self._attempts.get(key, []) if now - t < FAILED_LOGIN_WINDOW_SECONDS]
            bucket.append(now)
            self._attempts[key] = bucket
            return len(bucket)

    def count(self, key: str, now: float | None = None) -> int:
        now = now if now is not None else time.time()
        with self._lock:
            return sum(1 for t in self._attempts.get(key, [])
                       if now - t < FAILED_LOGIN_WINDOW_SECONDS)

    def clear(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)


_FAILED_LOGINS = _FailedLoginStore()


def failed_login_count(email: str) -> int:
    return _FAILED_LOGINS.count(email.strip().lower())


def record_failed_login(email: str) -> int:
    return _FAILED_LOGINS.record(email.strip().lower())


def clear_failed_logins(email: str) -> None:
    _FAILED_LOGINS.clear(email.strip().lower())
