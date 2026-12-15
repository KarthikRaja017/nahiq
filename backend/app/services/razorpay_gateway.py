"""Razorpay gateway helpers — order creation + exact signature checks.

Keys come ONLY from env (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET /
RAZORPAY_WEBHOOK_SECRET in backend/.env — see docs/razorpay-setup.md).
The official `razorpay` Python SDK creates Orders; signature
verification is plain HMAC-SHA256 here so it is exact and unit-testable:

- Checkout:  HMAC_SHA256("<razorpay_order_id>|<razorpay_payment_id>",
             KEY_SECRET) == razorpay_signature from Checkout.
- Webhook:   HMAC_SHA256(raw_request_body, WEBHOOK_SECRET)
             == X-Razorpay-Signature header. (Note: NOT order|payment —
             that is the checkout signature; the webhook signs the body.)
"""
import hashlib
import hmac

from app.core.config import settings


class RazorpayNotConfigured(Exception):
    """Raised when Razorpay keys (or the SDK) are missing."""


def razorpay_configured() -> bool:
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def create_razorpay_order(amount_paise: int, receipt: str, notes: dict) -> dict:
    """Create a Razorpay Order for a server-computed amount (paise, INR).
    Returns the provider's order dict (id, amount, currency, ...)."""
    if not razorpay_configured():
        raise RazorpayNotConfigured(
            "Razorpay is not configured — set RAZORPAY_KEY_ID and "
            "RAZORPAY_KEY_SECRET in backend/.env (see docs/razorpay-setup.md)")
    try:
        import razorpay
    except ImportError as exc:  # keys set but SDK not installed yet
        raise RazorpayNotConfigured(
            "razorpay SDK is not installed — run: pip install -r requirements.txt"
        ) from exc
    client = razorpay.Client(
        auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
    return client.order.create({
        "amount": int(amount_paise),
        "currency": "INR",
        "receipt": receipt,
        "notes": notes,
        "payment_capture": 1,  # auto-capture: payment.captured follows
    })


def verify_checkout_signature(razorpay_order_id: str, razorpay_payment_id: str,
                              signature: str | None,
                              key_secret: str | None = None) -> bool:
    secret = settings.RAZORPAY_KEY_SECRET if key_secret is None else key_secret
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(),
                        f"{razorpay_order_id}|{razorpay_payment_id}".encode(),
                        hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_webhook_signature(raw_body: bytes, signature: str | None,
                             webhook_secret: str | None = None) -> bool:
    secret = settings.RAZORPAY_WEBHOOK_SECRET if webhook_secret is None else webhook_secret
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
