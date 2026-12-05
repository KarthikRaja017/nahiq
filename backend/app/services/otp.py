"""OTP delivery — provider interface with DB-backed state (Phase 5).

Providers (selected by OTP_PROVIDER env):
- "demo": no SMS is sent; the code is returned to the caller ONLY when
  OTP_DEMO_MODE=true AND ENVIRONMENT != "production". In production demo
  mode is refused outright — a real provider must be configured.
- "msg91": sends via MSG91 flow API (MSG91_AUTH_KEY, MSG91_SENDER_ID).
- "twilio": sends via Twilio Messages API (TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER).

State lives in the otp_codes table (code stored only as SHA-256):
- codes expire after 10 minutes, are single-use, max OTP_MAX_ATTEMPTS
  (default 5) verification attempts, and resends are limited by
  OTP_RESEND_COOLDOWN_SECONDS (default 60s).
"""
import hashlib
import logging
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import generate_otp
from app.models import OtpCode

logger = logging.getLogger("nahiq.otp")

OTP_TTL_MINUTES = 10


class ProviderNotConfigured(Exception):
    """Raised when the selected OTP provider has no credentials."""


class OtpProvider:
    """Interface every SMS provider implements."""

    name = "base"

    def send(self, phone: str, code: str) -> None:
        raise NotImplementedError


class DemoOtpProvider(OtpProvider):
    """Dev-only provider: sends nothing; the code is returned by the API
    response (see routers/auth.py) so the flow is testable offline."""

    name = "demo"

    def send(self, phone: str, code: str) -> None:
        logger.info("Demo OTP for %s (not sent by SMS)", phone)


class Msg91OtpProvider(OtpProvider):
    """MSG91 — POST https://api.msg91.com/api/v5/flow/ with a template flow.
    Requires MSG91_AUTH_KEY; MSG91_TEMPLATE_ID is optional (flow id)."""

    name = "msg91"

    def send(self, phone: str, code: str) -> None:
        if not settings.MSG91_AUTH_KEY:
            raise ProviderNotConfigured("MSG91_AUTH_KEY is not set")
        template_id = __import__("os").environ.get("MSG91_TEMPLATE_ID", "")
        payload = {"template_id": template_id, "sender": settings.MSG91_SENDER_ID,
                   "mobiles": phone, "var1": code}
        resp = httpx.post("https://api.msg91.com/api/v5/flow/",
                          json=payload,
                          headers={"authkey": settings.MSG91_AUTH_KEY},
                          timeout=15)
        resp.raise_for_status()


class TwilioOtpProvider(OtpProvider):
    """Twilio Programmable SMS."""

    name = "twilio"

    def send(self, phone: str, code: str) -> None:
        if not (settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN
                and settings.TWILIO_FROM_NUMBER):
            raise ProviderNotConfigured(
                "TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER are not all set")
        url = (f"https://api.twilio.com/2010-04-01/Accounts/"
               f"{settings.TWILIO_ACCOUNT_SID}/Messages.json")
        resp = httpx.post(url, data={"From": settings.TWILIO_FROM_NUMBER,
                                     "To": phone,
                                     "Body": f"Your NahiQ verification code is {code}. "
                                             "It expires in 10 minutes."},
                          auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
                          timeout=15)
        resp.raise_for_status()


_PROVIDERS = {"demo": DemoOtpProvider, "msg91": Msg91OtpProvider, "twilio": TwilioOtpProvider}


def get_provider() -> OtpProvider:
    """Resolve the configured provider. Demo mode is honoured only outside
    production — in production a real provider must be configured."""
    name = settings.OTP_PROVIDER
    if name == "demo":
        if settings.ENVIRONMENT == "production":
            raise ProviderNotConfigured(
                "OTP demo mode is not allowed in production — set OTP_PROVIDER"
                " to msg91 or twilio and configure its credentials")
        if not settings.OTP_DEMO_MODE:
            raise ProviderNotConfigured(
                "OTP_DEMO_MODE is false but OTP_PROVIDER is demo — set a real provider")
        return DemoOtpProvider()
    cls = _PROVIDERS.get(name)
    if cls is None:
        raise ProviderNotConfigured(f"Unknown OTP_PROVIDER '{name}' (demo|msg91|twilio)")
    return cls()


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def request_code(db: Session, phone: str) -> dict:
    """Create (or replace) the OTP for a phone, enforcing the resend
    cooldown. Returns {"demo_code": code} only in demo mode (dev); the
    provider's send() is always attempted first for real providers."""
    now = datetime.now(timezone.utc)
    existing = (db.query(OtpCode).filter_by(phone=phone, used_at=None)
                .order_by(OtpCode.id.desc()).first())
    if existing and existing.last_sent_at:
        last = existing.last_sent_at
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        if (now - last).total_seconds() < settings.OTP_RESEND_COOLDOWN_SECONDS:
            raise ValueError(
                f"Please wait {settings.OTP_RESEND_COOLDOWN_SECONDS}s before requesting a new code")
    provider = get_provider()
    code = generate_otp()
    provider.send(phone, code)
    # Invalidate any earlier unused codes for this phone.
    db.query(OtpCode).filter_by(phone=phone, used_at=None).update({"used_at": now})
    row = OtpCode(phone=phone, code_hash=_hash(code), attempts=0,
                  expires_at=now + timedelta(minutes=OTP_TTL_MINUTES), last_sent_at=now)
    db.add(row)
    db.commit()
    out = {"sent": True, "provider": provider.name}
    if provider.name == "demo":
        out["demo_code"] = code
    return out


def verify_code(db: Session, phone: str, code: str) -> bool:
    """Check a code. Returns True on success (and consumes the code);
    raises ValueError with a safe message otherwise. Attempts are capped."""
    now = datetime.now(timezone.utc)
    row = (db.query(OtpCode).filter_by(phone=phone, used_at=None)
           .order_by(OtpCode.id.desc()).first())
    if not row:
        raise ValueError("OTP expired or not requested")
    expires = row.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if now > expires:
        raise ValueError("OTP expired or not requested")
    if row.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise ValueError("Too many incorrect attempts — request a new code")
    row.attempts += 1
    if _hash(code) != row.code_hash:
        db.commit()
        raise ValueError("Invalid OTP")
    row.used_at = now
    db.commit()
    return True
