"""Razorpay payments + restaurant settlement ledger.

Covers: settlement maths/rounding, checkout signature verification
(valid + tampered), webhook signature verification + idempotency
(same event twice, captured + order.paid), payments-not-configured
paths, and settlement API role enforcement. No network: Razorpay order
creation is stubbed; signatures are real HMACs with test secrets.
"""
import hashlib
import hmac
import json

from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, place_order, register)
from app.core.config import settings
from app.services.settlements import (compute_settlement, current_week,
                                      settlement_cycle, week_start_for)

KEY_SECRET = "test-key-secret"
WEBHOOK_SECRET = "test-webhook-secret"


def _setup(client):
    """Super admin + owner + restaurant + customer + one unpaid order.
    Dosa ₹90 + 5% GST = 9450 paise total."""
    admin = register(client, "admin@rzpdemo.com", role="super_admin")
    owner = register(client, "owner@rzpdemo.com", role="shop_owner")
    rest = make_restaurant(client, owner["access_token"])
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"])
    cust = register(client, "cust@rzpdemo.com", role="customer")
    r = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert r.status_code == 201, r.text
    return {"admin": admin, "owner": owner, "rest": rest, "cust": cust,
            "order": r.json()}


def _configure_razorpay(monkeypatch):
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "razorpay")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_123")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", KEY_SECRET)
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", WEBHOOK_SECRET)
    created = {}

    def fake_create(amount_paise, receipt, notes):
        created.update(amount_paise=amount_paise, receipt=receipt, notes=notes)
        return {"id": "order_test123", "amount": amount_paise, "currency": "INR"}

    monkeypatch.setattr(
        "app.routers.payments.razorpay_gateway.create_razorpay_order", fake_create)
    return created


def _checkout(client, ctx):
    r = client.post("/api/v1/payments/create-checkout",
                    json={"order_id": ctx["order"]["id"], "amount_paise": 1},
                    headers=auth_headers(ctx["cust"]["access_token"]))
    assert r.status_code == 200, r.text
    return r.json()


def _sig(razorpay_order_id, razorpay_payment_id, secret=KEY_SECRET):
    return hmac.new(secret.encode(),
                    f"{razorpay_order_id}|{razorpay_payment_id}".encode(),
                    hashlib.sha256).hexdigest()


def _settlements(client, ctx):
    r = client.get("/api/v1/admin/settlements",
                   headers=auth_headers(ctx["admin"]["access_token"]))
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Settlement maths ----------

def test_settlement_maths_defaults():
    # ₹1,000 gross -> 2% fee ₹20, 18% GST on fee ₹3.60, net ₹976.40
    assert compute_settlement(100000) == {
        "gross_paise": 100000, "fee_paise": 2000, "fee_gst_paise": 360,
        "net_paise": 97640, "fee_rate_bps": 200, "fee_gst_rate_bps": 1800}
    # ₹94.50 -> fee 189, GST 34.02 -> 34, net 9227
    s = compute_settlement(9450)
    assert (s["fee_paise"], s["fee_gst_paise"], s["net_paise"]) == (189, 34, 9227)


def test_settlement_maths_rounding_half_up():
    # 125 paise: fee 2.5 -> 3 (HALF_UP, not banker's 2), GST 0.54 -> 1
    s = compute_settlement(125)
    assert (s["fee_paise"], s["fee_gst_paise"], s["net_paise"]) == (3, 1, 121)
    # Tiny amounts never go negative.
    s = compute_settlement(101)
    assert (s["fee_paise"], s["fee_gst_paise"], s["net_paise"]) == (2, 0, 99)
    # Zero-fee configuration (e.g. a 0% UPI rate) passes gross through.
    s = compute_settlement(9450, fee_percent=0, fee_gst_percent=18)
    assert s["net_paise"] == 9450 and s["fee_paise"] == 0


# ---------- Checkout + verify ----------

def test_create_checkout_server_amount_and_receipt(client, monkeypatch):
    ctx = _setup(client)
    created = _configure_razorpay(monkeypatch)
    body = _checkout(client, ctx)
    # Client sent amount_paise=1 — ignored; server total wins.
    assert body["amount_paise"] == 9450
    assert created["amount_paise"] == 9450
    assert created["receipt"] == str(ctx["order"]["id"])
    assert body["razorpay_order_id"] == "order_test123"
    assert body["key_id"] == "rzp_test_123" and body["demo"] is False


def test_verify_valid_signature_pays_and_settles_once(client, monkeypatch):
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    payload = {"order_id": ctx["order"]["id"],
               "razorpay_order_id": "order_test123",
               "razorpay_payment_id": "pay_test123",
               "razorpay_signature": _sig("order_test123", "pay_test123")}
    r = client.post("/api/v1/payments/verify", json=payload,
                    headers=auth_headers(ctx["cust"]["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["payment_status"] == "PAID"
    rows = _settlements(client, ctx)["settlements"]
    assert len(rows) == 1
    row = rows[0]
    assert row["status"] == "PENDING" and row["provider"] == "razorpay"
    assert (row["gross_paise"], row["fee_paise"], row["fee_gst_paise"],
            row["net_paise"]) == (9450, 189, 34, 9227)
    # Re-verify (double tap / retry) is a no-op, still one settlement.
    r2 = client.post("/api/v1/payments/verify", json=payload,
                     headers=auth_headers(ctx["cust"]["access_token"]))
    assert r2.status_code == 200 and r2.json()["already_paid"] is True
    assert len(_settlements(client, ctx)["settlements"]) == 1


def test_verify_tampered_signature_rejected(client, monkeypatch):
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    for bad_sig in ("0" * 64, _sig("order_test123", "pay_other"),
                    _sig("order_test123", "pay_test123", secret="wrong")):
        r = client.post("/api/v1/payments/verify", json={
            "order_id": ctx["order"]["id"],
            "razorpay_order_id": "order_test123",
            "razorpay_payment_id": "pay_test123",
            "razorpay_signature": bad_sig},
            headers=auth_headers(ctx["cust"]["access_token"]))
        assert r.status_code == 401, r.text
    # Nothing changed: order unpaid, no settlement.
    order = client.get(f"/api/v1/orders/{ctx['order']['id']}",
                       headers=auth_headers(ctx["cust"]["access_token"])).json()
    assert order["payment_status"] != "PAID"
    assert _settlements(client, ctx)["settlements"] == []


def test_verify_other_orders_signature_rejected(client, monkeypatch):
    """A genuinely valid signature for a DIFFERENT Razorpay order must
    not pay this order."""
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    r = client.post("/api/v1/payments/verify", json={
        "order_id": ctx["order"]["id"],
        "razorpay_order_id": "order_someone_else",
        "razorpay_payment_id": "pay_test123",
        "razorpay_signature": _sig("order_someone_else", "pay_test123")},
        headers=auth_headers(ctx["cust"]["access_token"]))
    assert r.status_code == 400, r.text
    assert _settlements(client, ctx)["settlements"] == []


# ---------- Webhook ----------

def _webhook_payload(ctx, event="payment.captured", amount=9450):
    return {"event": event,
            "payload": {"payment": {"entity": {
                "id": "pay_test123", "order_id": "order_test123",
                "amount": amount, "currency": "INR", "method": "upi",
                "status": "captured"}},
                        "order": {"entity": {
                            "id": "order_test123", "amount": amount,
                            "currency": "INR",
                            "receipt": str(ctx["order"]["id"]),
                            "notes": {"nahiq_order_id": str(ctx["order"]["id"])}}}}}


def _post_webhook(client, payload, secret=WEBHOOK_SECRET, event_id="evt_1"):
    raw = json.dumps(payload).encode()
    sig = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return client.post("/api/v1/payments/webhook", content=raw, headers={
        "Content-Type": "application/json",
        "X-Razorpay-Signature": sig, "x-razorpay-event-id": event_id})


def test_webhook_captured_pays_settles_and_is_idempotent(client, monkeypatch):
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    r = _post_webhook(client, _webhook_payload(ctx))
    assert r.status_code == 200, r.text
    assert r.json() == {"received": True, "duplicate": False,
                        "payment_status": "PAID"}
    # Same event redelivered: duplicate, no second settlement.
    r2 = _post_webhook(client, _webhook_payload(ctx))
    assert r2.json()["duplicate"] is True
    # order.paid for the same capture (different event id): still one row.
    r3 = _post_webhook(client, _webhook_payload(ctx, event="order.paid"),
                       event_id="evt_2")
    assert r3.status_code == 200, r3.text
    rows = _settlements(client, ctx)["settlements"]
    assert len(rows) == 1 and rows[0]["net_paise"] == 9227


def test_webhook_bad_signature_and_amount_mismatch(client, monkeypatch):
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    r = _post_webhook(client, _webhook_payload(ctx), secret="wrong-secret")
    assert r.status_code == 401
    r = _post_webhook(client, _webhook_payload(ctx, amount=100), event_id="evt_x")
    assert r.status_code == 400
    assert _settlements(client, ctx)["settlements"] == []


def test_webhook_failed_marks_failed_no_settlement(client, monkeypatch):
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    r = _post_webhook(client, _webhook_payload(ctx, event="payment.failed"))
    assert r.status_code == 200 and r.json()["payment_status"] == "FAILED"
    assert _settlements(client, ctx)["settlements"] == []


# ---------- Not configured / demo ----------

def test_payments_not_configured_paths(client, monkeypatch):
    ctx = _setup(client)
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "razorpay")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "")
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "")
    r = client.post("/api/v1/payments/create-checkout",
                    json={"order_id": ctx["order"]["id"]},
                    headers=auth_headers(ctx["cust"]["access_token"]))
    assert r.status_code == 503 and "not configured" in r.json()["detail"]
    r = client.post("/api/v1/payments/verify", json={
        "order_id": ctx["order"]["id"], "razorpay_order_id": "order_x",
        "razorpay_payment_id": "pay_x", "razorpay_signature": "x"},
        headers=auth_headers(ctx["cust"]["access_token"]))
    assert r.status_code == 503
    methods = client.get("/api/v1/payments/methods").json()
    assert methods["online_enabled"] is False and methods["demo"] is False


def test_simulated_demo_settlement_labelled_and_once(client):
    ctx = _setup(client)
    methods = client.get("/api/v1/payments/methods").json()
    assert methods["provider"] == "simulated" and methods["demo"] is True
    for _ in range(2):
        r = client.post(f"/api/v1/payments/{ctx['order']['id']}/simulate-paid",
                        headers=auth_headers(ctx["cust"]["access_token"]))
        assert r.status_code == 200 and r.json()["demo"] is True
    rows = _settlements(client, ctx)["settlements"]
    assert len(rows) == 1
    assert rows[0]["provider"] == "simulated" and rows[0]["demo"] is True


# ---------- Settlement APIs + roles ----------

def test_settlement_apis_roles_and_mark_paid(client, monkeypatch):
    ctx = _setup(client)
    _configure_razorpay(monkeypatch)
    _checkout(client, ctx)
    _post_webhook(client, _webhook_payload(ctx))
    admin_h = auth_headers(ctx["admin"]["access_token"])
    owner_h = auth_headers(ctx["owner"]["access_token"])

    summary = client.get("/api/v1/admin/settlements/summary",
                         headers=admin_h).json()
    assert summary["summary"]["pending_paise"] == 9227
    assert summary["restaurants"][0]["restaurant_id"] == ctx["rest"]["id"]
    assert summary["restaurants"][0]["collected_paise"] == 9450
    assert summary["restaurants"][0]["fees_paise"] == 223

    # Shop owner cannot use the admin ledger; customer has no settlements.
    assert client.get("/api/v1/admin/settlements", headers=owner_h).status_code == 403
    assert client.get("/api/v1/settlements/me",
                      headers=auth_headers(ctx["cust"]["access_token"])).status_code == 403

    # Owner sees own earnings; another owner asking for this restaurant: 403.
    mine = client.get("/api/v1/settlements/me", headers=owner_h).json()
    assert mine["summary"]["pending_paise"] == 9227
    assert mine["settlements"][0]["order_id"] == ctx["order"]["id"]
    other = register(client, "other@rzpdemo.com", role="shop_owner")
    r = client.get(f"/api/v1/settlements/me?restaurant_id={ctx['rest']['id']}",
                   headers=auth_headers(other["access_token"]))
    assert r.status_code == 403

    row_id = mine["settlements"][0]["id"]
    # Reference is required; owner cannot mark paid (super_admin only).
    assert client.post(f"/api/v1/admin/settlements/{row_id}/mark-paid",
                       json={}, headers=admin_h).status_code == 400
    assert client.post(f"/api/v1/admin/settlements/{row_id}/mark-paid",
                       json={"payout_reference": "UTR123"},
                       headers=owner_h).status_code == 403
    r = client.post(f"/api/v1/admin/settlements/{row_id}/mark-paid",
                    json={"payout_reference": "UTR123456"}, headers=admin_h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "PAID"
    assert r.json()["payout_reference"] == "UTR123456"
    assert r.json()["paid_at"]
    # Second mark-paid conflicts; owner's pending balance is now zero.
    assert client.post(f"/api/v1/admin/settlements/{row_id}/mark-paid",
                       json={"payout_reference": "UTR999"},
                       headers=admin_h).status_code == 409
    mine = client.get("/api/v1/settlements/me", headers=owner_h).json()
    assert mine["summary"]["pending_paise"] == 0
    assert mine["summary"]["paid_paise"] == 9227


def test_full_refund_reverses_pending_settlement(client):
    ctx = _setup(client)
    client.post(f"/api/v1/payments/{ctx['order']['id']}/simulate-paid",
                headers=auth_headers(ctx["cust"]["access_token"]))
    r = client.post("/api/v1/refunds",
                    json={"order_id": ctx["order"]["id"], "reason": "test"},
                    headers=auth_headers(ctx["admin"]["access_token"]))
    assert r.status_code == 201, r.text
    rows = _settlements(client, ctx)["settlements"]
    assert rows[0]["status"] == "REVERSED"
    summary = client.get("/api/v1/admin/settlements/summary",
                         headers=auth_headers(ctx["admin"]["access_token"])).json()
    assert summary["summary"]["pending_paise"] == 0
    assert summary["summary"]["collected_paise"] == 0


# ---------- Weekly settlement cycle ----------

def test_settlement_cycle_defaults_weekly():
    assert settings.SETTLEMENT_CYCLE == "weekly"
    assert settlement_cycle() == "weekly"


def test_settlement_week_boundaries_ist():
    from datetime import date, datetime, timezone
    # Tue 15 Dec 2026 -> week Mon 14 - Sun 20 Dec 2026.
    assert week_start_for(datetime(2026, 12, 15, tzinfo=timezone.utc)) == date(2026, 12, 14)
    assert current_week(datetime(2026, 12, 15, tzinfo=timezone.utc)) == {
        "week_start": "2026-12-14", "week_end": "2026-12-20",
        "label": "14–20 Dec 2026"}
    # Sunday 20:00 UTC is already Monday 01:30 IST -> next settlement week.
    assert week_start_for(datetime(2026, 12, 13, 20, tzinfo=timezone.utc)) == date(2026, 12, 14)
    # Naive DB timestamps are UTC: Sunday 18:29 UTC = 23:59 IST Sunday.
    assert week_start_for(datetime(2026, 12, 13, 18, 29)) == date(2026, 12, 7)


def test_admin_summary_due_this_week_and_week_filter(client):
    ctx = _setup(client)
    client.post(f"/api/v1/payments/{ctx['order']['id']}/simulate-paid",
                headers=auth_headers(ctx["cust"]["access_token"]))
    admin_h = auth_headers(ctx["admin"]["access_token"])
    summary = client.get("/api/v1/admin/settlements/summary",
                         headers=admin_h).json()
    assert summary["settlement_cycle"] == "weekly"
    assert summary["summary"]["due_this_week_paise"] == 9227
    assert summary["summary"]["due_this_week_count"] == 1
    assert summary["restaurants"][0]["due_this_week_paise"] == 9227
    assert summary["current_week"]["week_start"] == summary["weeks"][0]["week_start"]
    assert summary["weeks"][0]["pending_paise"] == 9227
    assert summary["restaurants"][0]["weeks"][0]["label"] == \
        summary["current_week"]["label"]
    # Ledger rows carry their settlement week; filtering by it works.
    week = summary["current_week"]["week_start"]
    rows = client.get(f"/api/v1/admin/settlements?week_start={week}",
                      headers=admin_h).json()
    assert len(rows["settlements"]) == 1
    assert rows["settlements"][0]["settlement_week_start"] == week
    assert rows["settlements"][0]["settlement_label"] == \
        summary["current_week"]["label"]
    rows = client.get("/api/v1/admin/settlements?week_start=2020-01-06",
                      headers=admin_h).json()
    assert rows["settlements"] == []
    assert client.get("/api/v1/admin/settlements?week_start=nope",
                      headers=admin_h).status_code == 400
