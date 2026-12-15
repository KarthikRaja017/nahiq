"""Core configuration — env-driven, no secrets committed."""
import os
from pathlib import Path

# Auto-load Supabase + payment keys from backend/.env when not already
# exported in the shell (without overriding DATABASE_URL or test env vars).
# Payment keys live here so the owner only edits backend/.env — see
# docs/razorpay-setup.md. Real shell env vars always win.
_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
_AUTO_LOAD_KEYS = {
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
    "SUPABASE_JWT_SECRET",
    "PAYMENT_PROVIDER",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "RAZORPAY_FEE_PERCENT",
    "RAZORPAY_FEE_GST_PERCENT",
    "SETTLEMENT_CYCLE",
}
if _ENV_FILE.is_file():
    for _raw in _ENV_FILE.read_text(encoding="utf-8").splitlines():
        _line = _raw.strip()
        if not _line or _line.startswith("#") or "=" not in _line:
            continue
        _k, _v = _line.split("=", 1)
        _k = _k.strip()
        if _k in _AUTO_LOAD_KEYS and _v.strip() and not os.environ.get(_k):
            os.environ[_k] = _v.strip().strip('"').strip("'")


class Settings:
    DATABASE_URL: str = os.environ.get("DATABASE_URL", "sqlite:///./nahiq.db")
    JWT_SECRET: str = os.environ.get("JWT_SECRET", "dev-only-secret-change-in-production")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", "10080"))  # 7 days
    ENVIRONMENT: str = os.environ.get("ENVIRONMENT", "development")
    OTP_DEMO_MODE: bool = os.environ.get("OTP_DEMO_MODE", "true").lower() == "true"
    # Phase 5 — SMS OTP provider. "demo" returns the code in the response
    # (dev only — see services/otp.py); "msg91" / "twilio" send real SMS.
    # Demo mode is honoured ONLY when ENVIRONMENT != "production".
    OTP_PROVIDER: str = os.environ.get("OTP_PROVIDER", "demo").lower()
    OTP_RESEND_COOLDOWN_SECONDS: int = int(os.environ.get("OTP_RESEND_COOLDOWN_SECONDS", "60"))
    OTP_MAX_ATTEMPTS: int = int(os.environ.get("OTP_MAX_ATTEMPTS", "5"))
    MSG91_AUTH_KEY: str = os.environ.get("MSG91_AUTH_KEY", "")
    MSG91_SENDER_ID: str = os.environ.get("MSG91_SENDER_ID", "NAHIQ")
    TWILIO_ACCOUNT_SID: str = os.environ.get("TWILIO_ACCOUNT_SID", "")
    TWILIO_AUTH_TOKEN: str = os.environ.get("TWILIO_AUTH_TOKEN", "")
    TWILIO_FROM_NUMBER: str = os.environ.get("TWILIO_FROM_NUMBER", "")
    # Phase 5 — live payment providers (keys absent = not configured; the
    # create-checkout endpoint answers 503 and simulated payments stay dev-only).
    PAYMENT_PROVIDER: str = os.environ.get("PAYMENT_PROVIDER", "simulated").lower()
    RAZORPAY_KEY_ID: str = os.environ.get("RAZORPAY_KEY_ID", "")
    RAZORPAY_KEY_SECRET: str = os.environ.get("RAZORPAY_KEY_SECRET", "")
    RAZORPAY_WEBHOOK_SECRET: str = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
    # Settlement ledger: gateway fee deducted from what the restaurant is
    # owed. Defaults are Razorpay's standard 2% fee + 18% GST on the fee;
    # the actual rate on the owner's account may differ (e.g. UPI pricing),
    # so both are env-configurable. See services/settlements.py.
    RAZORPAY_FEE_PERCENT: float = float(os.environ.get("RAZORPAY_FEE_PERCENT", "2"))
    RAZORPAY_FEE_GST_PERCENT: float = float(os.environ.get("RAZORPAY_FEE_GST_PERCENT", "18"))
    # Owner decision (2026-12-15): restaurants are settled WEEKLY, with the
    # gateway fee + GST deducted from each restaurant's payout (above).
    SETTLEMENT_CYCLE: str = os.environ.get("SETTLEMENT_CYCLE", "weekly").lower()
    CASHFREE_APP_ID: str = os.environ.get("CASHFREE_APP_ID", "")
    CASHFREE_SECRET_KEY: str = os.environ.get("CASHFREE_SECRET_KEY", "")
    CASHFREE_WEBHOOK_SECRET: str = os.environ.get("CASHFREE_WEBHOOK_SECRET", "")
    CASHFREE_ENVIRONMENT: str = os.environ.get("CASHFREE_ENVIRONMENT", "SANDBOX")
    RESEND_API_KEY: str = os.environ.get("RESEND_API_KEY", "")
    SENTRY_DSN: str = os.environ.get("SENTRY_DSN", "")
    FCM_SERVER_KEY: str = os.environ.get("FCM_SERVER_KEY", "")
    GST_RATE: float = float(os.environ.get("GST_RATE", "0.05"))
    PAYMENT_WEBHOOK_SECRET: str = os.environ.get("PAYMENT_WEBHOOK_SECRET", "dev-webhook-secret")
    SUPABASE_JWT_SECRET: str = os.environ.get("SUPABASE_JWT_SECRET", "")
    SUPABASE_URL: str = os.environ.get("SUPABASE_URL", "")
    # Supabase Storage signed uploads (Option A — service key stays server-side).
    SUPABASE_SERVICE_ROLE_KEY: str = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    SUPABASE_STORAGE_BUCKET: str = os.environ.get("SUPABASE_STORAGE_BUCKET", "nahiq-media")
    PICKUP_BUFFER_MINUTES: int = int(os.environ.get("PICKUP_BUFFER_MINUTES", "10"))
    PICKUP_TOKEN_TTL_MINUTES: int = 15
    # Phase 4 — background jobs (minutes). Overridable per environment.
    ORDER_ACCEPT_TIMEOUT_MINUTES: int = int(os.environ.get("ORDER_ACCEPT_TIMEOUT_MINUTES", "10"))
    UNPAID_ORDER_TIMEOUT_MINUTES: int = int(os.environ.get("UNPAID_ORDER_TIMEOUT_MINUTES", "15"))
    # CORS: comma-separated allowed origins. Required in production
    # (startup fails without it — see app/main.py); "*" in dev only.
    CORS_ORIGINS: str = os.environ.get("CORS_ORIGINS", "")
    # Rate limiting (slowapi, per-IP) — "false" disables it. The
    # per-account failed-login guard in auth.py is separate and always on.
    RATE_LIMIT_ENABLED: bool = os.environ.get("RATE_LIMIT_ENABLED", "true").lower() == "true"


# Current legal terms version (Phase 3). Stored on users/restaurants at
# acceptance time (db/migrations/007_terms.sql); bump when the terms
# change so re-acceptance can be required.
CURRENT_TERMS_VERSION: str = "1.0"


settings = Settings()
