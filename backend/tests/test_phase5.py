"""Phase 5 tests: DB-backed OTP provider interface + payment checkout structure."""
from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, place_order, register)
from app.core.config import settings


def _seeded_order(client):
    owner = register(client, "owner5@nahiqdemo.com", role="shop_owner")
    rest = make_restaurant(client, owner["access_token"])
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"])
    cust = register(client, "cust5@nahiqdemo.com", role="customer")
    order = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert order.status_code == 201, order.text
    return order.json(), cust["access_token"]


def test_otp_request_returns_demo_code_and_verifies(client):
    r = client.post("/api/v1/auth/otp/request", json={"phone": "+919876543210"})
    assert r.status_code == 200, r.text
    assert r.json()["demo_code"]
    code = r.json()["demo_code"]
    r2 = client.post("/api/v1/auth/otp/verify", json={"phone": "+919876543210", "code": code})
    assert r2.status_code == 200, r2.text
    assert r2.json()["access_token"]
    # Single use: the same code must not verify twice.
    r3 = client.post("/api/v1/auth/otp/verify", json={"phone": "+919876543210", "code": code})
    assert r3.status_code == 400


def test_otp_wrong_code_and_resend_cooldown(client):
    r = client.post("/api/v1/auth/otp/request", json={"phone": "+919876543211"})
    assert r.status_code == 200
    bad = client.post("/api/v1/auth/otp/verify", json={"phone": "+919876543211", "code": "000000"})
    assert bad.status_code == 400
    # Immediate re-request hits the resend cooldown.
    again = client.post("/api/v1/auth/otp/request", json={"phone": "+919876543211"})
    assert again.status_code == 429


def test_otp_unknown_provider_is_503(client, monkeypatch):
    monkeypatch.setattr(settings, "OTP_PROVIDER", "carrier-pigeon")
    r = client.post("/api/v1/auth/otp/request", json={"phone": "+919876543212"})
    assert r.status_code == 503


def test_create_checkout_simulated_dev(client):
    order, token = _seeded_order(client)
    r = client.post("/api/v1/payments/create-checkout", json={"order_id": order["id"]},
                    headers=auth_headers(token))
    assert r.status_code == 200, r.text
    assert r.json()["provider"] == "simulated"


def test_create_checkout_live_provider_without_keys_is_503(client, monkeypatch):
    order, token = _seeded_order(client)
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "razorpay")
    r = client.post("/api/v1/payments/create-checkout", json={"order_id": order["id"]},
                    headers=auth_headers(token))
    assert r.status_code == 503, r.text
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "cashfree")
    r = client.post("/api/v1/payments/create-checkout", json={"order_id": order["id"]},
                    headers=auth_headers(token))
    assert r.status_code == 503, r.text
