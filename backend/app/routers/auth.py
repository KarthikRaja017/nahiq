"""Auth router — register / login / OTP.

OTP (Phase 5 — app/services/otp.py): provider interface (demo / MSG91 /
Twilio) selected by OTP_PROVIDER, with DB-backed state (otp_codes table,
hashed codes, attempt limits, resend cooldown). Demo mode returns the code
only outside production; in production a real provider must be configured.

Phase 4 — security hardening:
- slowapi per-IP limits on register/login/otp (see core/rate_limit.py)
  plus a per-account failed-login guard (5 failed attempts / email / 60s).
- Every issued token is recorded as a UserSession row (jti); POST /auth/logout
  revokes it and get_current_user rejects revoked tokens.
- Password reset: POST /auth/password-reset/request + /confirm. The token
  is stored only as a SHA-256 hash, expires in 1h, single use; the reset
  link is logged in dev only (real email needs Resend — see _send_reset_link).
"""
import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import CURRENT_TERMS_VERSION, settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.rate_limit import (LOGIN_LIMIT, OTP_REQUEST_LIMIT, OTP_VERIFY_LIMIT,
                                 REGISTER_LIMIT, clear_failed_logins,
                                 failed_login_count, limiter, record_failed_login)
from app.core.security import (create_access_token, decode_access_token,
                               generate_otp, hash_password, hash_token,
                               record_session, verify_password)
from app.models import PasswordResetToken, User, UserSession
from app.schemas import (AuthOut, LoginIn, OtpRequestIn, OtpVerifyIn,
                         PasswordResetConfirmIn, PasswordResetRequestIn,
                         RegisterIn, UserOut, PUBLIC_REGISTER_ROLES)
from app.serializers import user_out

from app.services import otp as otp_service
from app.services.otp import ProviderNotConfigured

logger = logging.getLogger("nahiq.auth")
_bearer = HTTPBearer(auto_error=False)

router = APIRouter(prefix="/auth", tags=["auth"])

RESET_TOKEN_TTL_MINUTES = 60


def _issue_token(db: Session, user: User) -> str:
    """Create the JWT and record its session row (revocable via logout)."""
    token = create_access_token(user.id, user.role)
    record_session(db, token)
    db.commit()
    return token


@router.post("/register", response_model=AuthOut)
@limiter.limit(REGISTER_LIMIT)
def register(request: Request, data: RegisterIn, db: Session = Depends(get_db)):
    # Public self-registration is for customers and shop owners only.
    # City Managers and KAMs are created ONLY by a Super Admin
    # (POST /api/v1/admin/staff) — nobody can self-promote to a staff role.
    # Exception: the very first Super Admin (platform bootstrap, when no
    # Super Admin exists yet) may self-register; afterwards it is 403.
    if data.role not in PUBLIC_REGISTER_ROLES:
        if data.role == "super_admin" and not db.query(User).filter_by(role="super_admin").first():
            pass  # bootstrap the platform owner
        else:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{data.role}' cannot self-register — ask a Super Admin to create this account")
    if db.query(User).filter_by(email=data.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if data.phone and db.query(User).filter_by(phone=data.phone).first():
        raise HTTPException(status_code=400, detail="Phone already registered")
    # Phase 3 — new signups must accept the current Terms of Service.
    # (Role check above runs first, so a forbidden-role attempt still 403s.)
    if data.terms_accepted is not True:
        raise HTTPException(
            status_code=400,
            detail="You must accept the NahiQ Terms of Service (version "
                   f"{CURRENT_TERMS_VERSION}) to create an account")
    user = User(email=data.email, phone=data.phone, password_hash=hash_password(data.password),
                full_name=data.full_name, role=data.role,
                terms_version=CURRENT_TERMS_VERSION,
                terms_accepted_at=datetime.now(timezone.utc))
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"access_token": _issue_token(db, user), "user": user_out(user)}


@router.post("/login", response_model=AuthOut)
@limiter.limit(LOGIN_LIMIT)
def login(request: Request, data: LoginIn, db: Session = Depends(get_db)):
    # Per-account brute-force guard (before the password check, so an
    # attacker cannot keep guessing after 5 failures in a minute).
    if failed_login_count(data.email) >= 5:
        raise HTTPException(status_code=429,
                            detail="Too many failed login attempts for this email — try again in a minute")
    user = db.query(User).filter_by(email=data.email).first()
    if not user or not user.password_hash or not verify_password(data.password, user.password_hash):
        record_failed_login(data.email)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.is_active or user.deleted_at:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    clear_failed_logins(data.email)
    return {"access_token": _issue_token(db, user), "user": user_out(user)}


@router.post("/logout")
def logout(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
           user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Revoke the current session so the token cannot be reused."""
    if credentials is not None:
        payload = decode_access_token(credentials.credentials)
        jti = payload.get("jti") if payload else None
        if jti:
            session = db.query(UserSession).filter_by(token_jti=jti).first()
            if session is not None and session.revoked_at is None:
                session.revoked_at = datetime.now(timezone.utc)
                db.commit()
    return {"logged_out": True}


def _send_reset_link(email: str, raw_token: str) -> None:
    """Deliver the reset link. No Resend key exists yet, so in development
    the link is logged (never returned in the API response); in any other
    environment only the request is logged — wire Resend here when
    RESEND_API_KEY exists (see docs: Resend transactional email)."""
    link = f"/auth/reset?token={raw_token}"
    if settings.ENVIRONMENT == "development":
        logger.warning("Password reset link for %s: %s (dev only — no email sent)", email, link)
    else:
        logger.info("Password reset requested for %s", email)


@router.post("/password-reset/request")
def password_reset_request(data: PasswordResetRequestIn, db: Session = Depends(get_db)):
    """Always returns the same message (never reveals whether the email
    exists). If the account exists, a hashed, 1-hour, single-use token is
    stored and the reset link is logged in dev (see _send_reset_link)."""
    user = db.query(User).filter_by(email=data.email).first()
    if user and user.is_active and not user.deleted_at:
        raw_token = secrets.token_urlsafe(32)
        # Invalidate any earlier unused tokens for this user.
        for old in (db.query(PasswordResetToken)
                    .filter_by(user_id=user.id, used_at=None).all()):
            old.used_at = datetime.now(timezone.utc)
        db.add(PasswordResetToken(user_id=user.id, token_hash=hash_token(raw_token),
                                  expires_at=datetime.now(timezone.utc)
                                  + timedelta(minutes=RESET_TOKEN_TTL_MINUTES)))
        db.commit()
        _send_reset_link(data.email, raw_token)
    return {"message": "If an account exists for that email, a password reset link has been sent."}


@router.post("/password-reset/confirm")
def password_reset_confirm(data: PasswordResetConfirmIn, db: Session = Depends(get_db)):
    row = (db.query(PasswordResetToken)
           .filter_by(token_hash=hash_token(data.token)).first())
    now = datetime.now(timezone.utc)
    if not row or row.used_at is not None:
        raise HTTPException(status_code=400, detail="Reset link is invalid or already used")
    expires = row.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if now > expires:
        raise HTTPException(status_code=400, detail="Reset link has expired — request a new one")
    user = db.get(User, row.user_id)
    if not user or not user.is_active or user.deleted_at:
        raise HTTPException(status_code=400, detail="Reset link is invalid or already used")
    user.password_hash = hash_password(data.new_password)
    row.used_at = now
    # A password reset revokes every session for this user.
    db.query(UserSession).filter_by(user_id=user.id, revoked_at=None).update(
        {"revoked_at": now})
    db.commit()
    return {"message": "Password updated — please log in again."}


@router.post("/otp/request")
@limiter.limit(OTP_REQUEST_LIMIT)
def otp_request(request: Request, data: OtpRequestIn, db: Session = Depends(get_db)):
    """Send an OTP via the configured provider (Phase 5 — services/otp.py).
    State is DB-backed (otp_codes table, hashed codes, attempt limits,
    resend cooldown). The code is returned only in demo mode outside
    production; with a real provider it is sent by SMS and never returned."""
    try:
        return otp_service.request_code(db, data.phone)
    except ValueError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except ProviderNotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/otp/verify", response_model=AuthOut)
@limiter.limit(OTP_VERIFY_LIMIT)
def otp_verify(request: Request, data: OtpVerifyIn, db: Session = Depends(get_db)):
    try:
        otp_service.verify_code(db, data.phone, data.code)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    user = db.query(User).filter_by(phone=data.phone).first()
    if not user:
        user = User(email=f"{data.phone.replace('+', '')}@phone.nahiq.local", phone=data.phone,
                    password_hash=hash_password(generate_otp(12)), full_name=None,
                    role="customer", is_verified=True)
        db.add(user)
        db.commit()
        db.refresh(user)
    return {"access_token": _issue_token(db, user), "user": user_out(user)}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user_out(user)
