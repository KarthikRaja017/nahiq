"""Security helpers: password hashing (bcrypt), JWT (python-jose), OTP, HMAC."""
import hashlib
import hmac
import random
import string
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(subject: str, role: str, extra: dict | None = None) -> str:
    """Issue a JWT. Phase 4: every token carries a ``jti`` so logout /
    password-reset can revoke exactly that session (user_sessions row,
    checked in deps.get_current_user). Tokens issued before Phase 4 have
    no jti and are still accepted until they expire."""
    now = datetime.now(timezone.utc)
    payload = {"sub": str(subject), "role": role, "iat": now,
               "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
               "jti": uuid.uuid4().hex}
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def record_session(db, token: str, device_info: str | None = None) -> None:
    """Persist the token's jti as a UserSession row so it can be revoked.
    Callers commit. No-op for tokens that cannot be decoded."""
    payload = decode_access_token(token)
    if not payload or not payload.get("jti"):
        return
    from app.models import UserSession

    db.add(UserSession(user_id=int(payload["sub"]), token_jti=payload["jti"],
                       device_info=device_info,
                       expires_at=datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
                       if payload.get("exp") else None))


def hash_token(raw: str) -> str:
    """SHA-256 hex of a one-time token (password-reset). Only the hash is stored."""
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def decode_access_token(token: str) -> dict | None:
    """Decode a locally-issued JWT.

    To switch to Supabase-issued JWTs (see backend/README.md): set
    SUPABASE_JWT_SECRET and verify with that secret / the Supabase JWKS
    instead of JWT_SECRET. Supabase tokens carry the user id in ``sub``
    and the role in ``app_metadata``/``user_metadata``; map those to the
    local ``users`` row (matched on the Supabase user id stored in
    ``users.supabase_user_id`` or on email) and issue/derive the same
    ``{sub, role}`` claims this function returns.
    """
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None


def generate_otp(length: int = 6) -> str:
    return "".join(random.choices(string.digits, k=length))


def verify_webhook_signature(raw_body: bytes, signature: str | None) -> bool:
    """HMAC-SHA256 over the raw body with PAYMENT_WEBHOOK_SECRET.

    Providers send the hex digest in X-Webhook-Signature. Razorpay sends
    its own ``X-Razorpay-Signature`` (HMAC-SHA256 of ``order_id|payment_id``
    with the Razorpay webhook secret); Cashfree sends ``x-webhook-signature``
    (HMAC-SHA256 of ``timestamp + raw_body`` with the Cashfree secret).
    The webhook router normalises each provider's header into this check —
    see app/routers/payments.py and backend/README.md.
    """
    if not signature:
        return False
    expected = hmac.new(settings.PAYMENT_WEBHOOK_SECRET.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
