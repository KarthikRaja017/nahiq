"""Phase 4 — kitchen & discovery hardening.

Covers: server-side variant/add-on pricing (client totals ignored),
coupons (validate + order discount), hours/availability (incl. busy-mode
gating), restaurant staff (invite permissions, limited-staff refund ban),
cart sync, addresses, favourites, reviews moderation, account deletion,
rate limiting on login, revoked-token + suspended-user rejection,
password reset, waitlist, and the two background jobs.
"""
from datetime import datetime, timedelta, timezone

from app.core.database import SessionLocal
from app.core.security import hash_password, hash_token
from app.models import (AuditLog, Coupon, Order, PasswordResetToken, PickupSlot,
                        Refund, Restaurant, Review, User, WaitlistSignup)
from app.services import billing  # noqa: F401  (ensures billing import path works)
from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, place_order, register)


def _approve(rid):
    db = SessionLocal()
    try:
        r = db.get(Restaurant, rid)
        r.is_verified = True
        r.verification_status = "approved"
        r.verified_at = datetime.now(timezone.utc)
        db.commit()
    finally:
        db.close()


def _subscribe(client, token, rid, plan_code="growth", cycle="monthly"):
    r = client.post("/api/v1/subscriptions/subscribe",
                    json={"restaurant_id": rid, "plan_code": plan_code, "billing_cycle": cycle},
                    headers=auth_headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def _setup(client, suffix, plan=None):
    owner = register(client, f"owner-{suffix}@nahiq-test.com", role="shop_owner")
    cust = register(client, f"cust-{suffix}@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], f"P4 Kitchen {suffix}")
    if plan:
        _subscribe(client, owner["access_token"], rest["id"], plan)
    return owner, cust, rest


def _add_variant_addon(client, owner_token, item_id):
    r = client.post(f"/api/v1/menu-items/{item_id}/variants",
                    json={"name": "Large", "price_delta_paise": 4000},
                    headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    variant = r.json()
    r = client.post(f"/api/v1/menu-items/{item_id}/addons",
                    json={"name": "Extra cheese", "price_paise": 3000},
                    headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    addon = r.json()
    return variant, addon


def _order_with(client, cust_token, rid, slot_id, items, **extra):
    body = {"restaurant_id": rid, "pickup_slot_id": slot_id,
            "payment_method": "UPI", "items": items}
    body.update(extra)
    return client.post("/api/v1/orders", json=body, headers=auth_headers(cust_token))


# ---------- 1. Server-side variant / add-on pricing ----------

def test_variant_addon_pricing_recomputed_and_client_total_ignored(client):
    owner, cust, rest = _setup(client, "variant")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    variant, addon = _add_variant_addon(client, owner["access_token"], item["id"])
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 2,
                      "variant_id": variant["id"], "addon_ids": [addon["id"]],
                      "unit_price_paise": 1}],
                    subtotal_paise=1, total_paise=1)
    assert r.status_code == 201, r.text
    order = r.json()
    # Unit = 9000 + 4000 (Large) + 3000 (extra cheese) = 16000; x2 = 32000.
    assert order["subtotal_paise"] == 32000
    assert order["gst_paise"] == 1600
    assert order["total_paise"] == 33600
    assert order["items"][0]["unit_price_paise"] == 16000


def test_variant_name_customisation_pricing(client):
    """The mobile sheet sends size/addOns names — the server resolves them."""
    owner, cust, rest = _setup(client, "variant-name")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    _add_variant_addon(client, owner["access_token"], item["id"])
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1,
                      "customisations": {"size": "Large", "addOns": ["Extra cheese"]}}])
    assert r.status_code == 201, r.text
    assert r.json()["subtotal_paise"] == 16000


def test_unknown_variant_rejected(client):
    owner, cust, rest = _setup(client, "variant-bad")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1, "variant_id": 99999}])
    assert r.status_code == 400


# ---------- 4. Coupons ----------

def _make_coupon(client, owner_token, rid, **over):
    body = {"code": "WELCOME10", "restaurant_id": rid, "discount_type": "percent",
            "discount_value": 10, "min_order_paise": 0}
    body.update(over)
    r = client.post("/api/v1/coupons", json=body, headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    return r.json()


def test_coupon_validate_and_order_discount(client):
    owner, cust, rest = _setup(client, "coupon", plan="growth")
    _make_coupon(client, owner["access_token"], rest["id"])
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "welcome10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["discount_paise"] == 900
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="WELCOME10")
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["discount_paise"] == 900
    assert order["coupon_code"] == "WELCOME10"
    assert order["subtotal_paise"] == 9000
    assert order["gst_paise"] == 405  # 5% of 8100
    assert order["total_paise"] == 8505
    db = SessionLocal()
    try:
        assert db.get(Coupon, 1).used_count == 1
    finally:
        db.close()


def test_coupon_min_order_and_unknown(client):
    owner, cust, rest = _setup(client, "coupon-min", plan="growth")
    _make_coupon(client, owner["access_token"], rest["id"], min_order_paise=50000)
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "NOPE", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 404


def test_coupon_creation_gated_to_growth(client):
    owner, cust, rest = _setup(client, "coupon-gate", plan="starter")
    r = client.post("/api/v1/coupons",
                    json={"code": "X10", "restaurant_id": rest["id"],
                          "discount_type": "percent", "discount_value": 10},
                    headers=auth_headers(owner["access_token"]))
    assert r.status_code == 403


# ---------- 2. Hours / availability ----------

def _hours_payload():
    return {"hours": [{"day_of_week": d, "open_time": "09:00", "close_time": "21:00",
                       "is_closed": False} for d in range(7)]}


def test_hours_get_put(client):
    owner, cust, rest = _setup(client, "hours")
    r = client.put(f"/api/v1/restaurants/{rest['id']}/hours", json=_hours_payload(),
                   headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    assert len(r.json()["hours"]) == 7
    # A customer may read hours only once the restaurant is publicly visible.
    _approve(rest["id"])
    r = client.get(f"/api/v1/restaurants/{rest['id']}/hours",
                   headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["hours"][0]["open_time"] == "09:00"


def test_availability_busy_mode_gated(client):
    owner, cust, rest = _setup(client, "busy-starter", plan="starter")
    r = client.patch(f"/api/v1/restaurants/{rest['id']}/availability",
                     json={"busy_mode": True}, headers=auth_headers(owner["access_token"]))
    assert r.status_code == 403
    # Turning the restaurant off needs no entitlement.
    r = client.patch(f"/api/v1/restaurants/{rest['id']}/availability",
                     json={"is_open": False}, headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["availability"]["is_open"] is False

    owner2, cust2, rest2 = _setup(client, "busy-growth", plan="growth")
    r = client.patch(f"/api/v1/restaurants/{rest2['id']}/availability",
                     json={"busy_mode": True,
                           "slot_overrides": [{"day_of_week": None, "slot_start": None,
                                               "capacity": 5}]},
                     headers=auth_headers(owner2["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["availability"]["busy_mode"] is True


# ---------- 3. Restaurant staff ----------

def test_staff_invite_permissions(client):
    owner, cust, rest = _setup(client, "staff-starter", plan="starter")
    # A customer cannot invite staff at all.
    r = client.post(f"/api/v1/restaurants/{rest['id']}/staff/invite",
                    json={"email": "cashier@nahiq-test.com", "full_name": "Cashier",
                          "role": "cashier"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 403
    # Starter owner: Pro-gated.
    r = client.post(f"/api/v1/restaurants/{rest['id']}/staff/invite",
                    json={"email": "cashier@nahiq-test.com", "full_name": "Cashier",
                          "role": "cashier"},
                    headers=auth_headers(owner["access_token"]))
    assert r.status_code == 403

    owner2, cust2, rest2 = _setup(client, "staff-pro", plan="pro")
    r = client.post(f"/api/v1/restaurants/{rest2['id']}/staff/invite",
                    json={"email": "cashier@nahiq-test.com", "full_name": "Cashier One",
                          "phone": "+919999900001", "role": "cashier"},
                    headers=auth_headers(owner2["access_token"]))
    assert r.status_code == 201, r.text
    staff = r.json()
    assert staff["role"] == "cashier"
    r = client.get(f"/api/v1/restaurants/{rest2['id']}/staff",
                   headers=auth_headers(owner2["access_token"]))
    assert r.status_code == 200, r.text
    assert len(r.json()) == 2  # owner + invited cashier
    cashier_user_id = staff["user_id"]
    r = client.patch(f"/api/v1/restaurants/{rest2['id']}/staff/{cashier_user_id}",
                     json={"role": "kds"}, headers=auth_headers(owner2["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["role"] == "kds"

    # Limited staff (kds) cannot issue refunds — even for their own restaurant.
    db = SessionLocal()
    try:
        u = db.query(User).filter_by(email="cashier@nahiq-test.com").first()
        u.password_hash = hash_password("cashierpass")
        db.commit()
        cashier_id = u.id
    finally:
        db.close()
    r = client.post("/api/v1/auth/login",
                    json={"email": "cashier@nahiq-test.com", "password": "cashierpass"})
    assert r.status_code == 200, r.text
    cashier_token = r.json()["access_token"]
    item = add_menu_item(client, owner2["access_token"], rest2["id"], price=9000)
    slot = get_slot(client, rest2["id"])
    order = place_order(client, cust2["access_token"], rest2["id"], item["id"], slot["id"])
    assert order.status_code == 201, order.text
    oid = order.json()["id"]
    r = client.post(f"/api/v1/payments/{oid}/simulate-paid",
                    headers=auth_headers(cust2["access_token"]))
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/refunds", json={"order_id": oid},
                    headers=auth_headers(cashier_token))
    assert r.status_code == 403
    # Remove the staff member again.
    r = client.delete(f"/api/v1/restaurants/{rest2['id']}/staff/{cashier_id}",
                      headers=auth_headers(owner2["access_token"]))
    assert r.status_code == 200, r.text


# ---------- 5. Customer endpoints ----------

def test_cart_sync_with_server_pricing(client):
    owner, cust, rest = _setup(client, "cart-sync")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    variant, addon = _add_variant_addon(client, owner["access_token"], item["id"])
    r = client.post("/api/v1/carts/me",
                    json={"restaurant_id": rest["id"],
                          "items": [{"menu_item_id": item["id"], "quantity": 2,
                                     "variant_id": variant["id"],
                                     "addon_ids": [addon["id"]]}]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["items"][0]["unit_price_paise"] == 16000
    r = client.get("/api/v1/carts/me", headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert len(r.json()["items"]) == 1


def test_addresses_crud(client):
    owner, cust, rest = _setup(client, "addr")
    r = client.post("/api/v1/customers/me/addresses",
                    json={"label": "home", "address_line1": "1 Main Rd",
                          "city": "Chennai", "pincode": "600017", "is_default": True},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 201, r.text
    aid = r.json()["id"]
    r = client.get("/api/v1/customers/me/addresses",
                   headers=auth_headers(cust["access_token"]))
    assert len(r.json()) == 1
    r = client.patch(f"/api/v1/customers/me/addresses/{aid}",
                     json={"address_line1": "2 Main Rd"},
                     headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200 and r.json()["address_line1"] == "2 Main Rd"
    r = client.delete(f"/api/v1/customers/me/addresses/{aid}",
                      headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200
    r = client.get("/api/v1/customers/me/addresses",
                   headers=auth_headers(cust["access_token"]))
    assert r.json() == []


def test_favourites(client):
    owner, cust, rest = _setup(client, "fav")
    r = client.post("/api/v1/customers/me/favourites",
                    json={"restaurant_id": rest["id"]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get("/api/v1/customers/me/favourites",
                   headers=auth_headers(cust["access_token"]))
    assert [f["restaurant_id"] for f in r.json()] == [rest["id"]]
    r = client.delete(f"/api/v1/customers/me/favourites/{rest['id']}",
                      headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200


def _collected_order(client, owner, cust, rest):
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    order = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert order.status_code == 201, order.text
    oid = order.json()["id"]
    for status in ("ACCEPTED", "PREPARING", "READY"):
        r = client.patch(f"/api/v1/orders/{oid}/status", json={"status": status},
                         headers=auth_headers(owner["access_token"]))
        assert r.status_code == 200, r.text
    r = client.get(f"/api/v1/orders/{oid}", headers=auth_headers(cust["access_token"]))
    otp = r.json()["pickup_otp"]
    r = client.post(f"/api/v1/orders/{oid}/pickup-verify", json={"otp": otp},
                    headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    return oid


def test_review_report_and_moderation(client):
    owner, cust, rest = _setup(client, "review-mod")
    oid = _collected_order(client, owner, cust, rest)
    r = client.post("/api/v1/reviews", json={"order_id": oid, "rating": 5,
                                             "comment": "Great dosa"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    r = client.post(f"/api/v1/reviews/{rid}/report", json={"reason": "spam"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["is_flagged"] is True
    assert r.json()["reported_count"] == 1
    r = client.patch(f"/api/v1/reviews/{rid}/moderate", json={"is_hidden": True},
                     headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    r = client.get(f"/api/v1/restaurants/{rest['id']}/reviews")
    assert r.json() == []


def test_account_deletion(client):
    owner, cust, rest = _setup(client, "del-account")
    token = cust["access_token"]
    uid = cust["user"]["id"]
    r = client.delete("/api/v1/customers/me", headers=auth_headers(token))
    assert r.status_code == 200, r.text
    # The same token is now useless (user inactive + deleted).
    r = client.get("/api/v1/auth/me", headers=auth_headers(token))
    assert r.status_code == 401
    db = SessionLocal()
    try:
        u = db.get(User, uid)
        assert u.is_active is False and u.deleted_at is not None
        assert u.email.startswith("deleted-") and u.phone is None
    finally:
        db.close()


# ---------- 8. Auth hardening ----------

def test_rate_limit_login(client):
    user = register(client, "ratelimit@nahiq-test.com")
    for _ in range(5):
        r = client.post("/api/v1/auth/login",
                        json={"email": "ratelimit@nahiq-test.com", "password": "wrongpass"})
        assert r.status_code == 401, r.text
    r = client.post("/api/v1/auth/login",
                    json={"email": "ratelimit@nahiq-test.com", "password": "wrongpass"})
    assert r.status_code == 429


def test_revoked_token_rejected(client):
    user = register(client, "logout@nahiq-test.com")
    token = user["access_token"]
    r = client.post("/api/v1/auth/logout", headers=auth_headers(token))
    assert r.status_code == 200, r.text
    r = client.get("/api/v1/auth/me", headers=auth_headers(token))
    assert r.status_code == 401


def test_suspended_user_rejected(client):
    user = register(client, "suspended@nahiq-test.com")
    db = SessionLocal()
    try:
        u = db.get(User, user["user"]["id"])
        u.is_active = False
        db.commit()
    finally:
        db.close()
    r = client.get("/api/v1/auth/me", headers=auth_headers(user["access_token"]))
    assert r.status_code == 401


def test_password_reset_flow(client):
    user = register(client, "reset@nahiq-test.com")
    r = client.post("/api/v1/auth/password-reset/request",
                    json={"email": "reset@nahiq-test.com"})
    assert r.status_code == 200, r.text
    # Unknown email gets the same message (no enumeration).
    r = client.post("/api/v1/auth/password-reset/request",
                    json={"email": "nobody@nahiq-test.com"})
    assert r.status_code == 200
    db = SessionLocal()
    try:
        assert db.query(PasswordResetToken).filter_by(user_id=user["user"]["id"]).count() == 1
        # Simulate the emailed link: a known raw token stored only hashed.
        db.add(PasswordResetToken(user_id=user["user"]["id"],
                                  token_hash=hash_token("test-reset-token-1234567890"),
                                  expires_at=datetime.now(timezone.utc) + timedelta(hours=1)))
        db.commit()
    finally:
        db.close()
    r = client.post("/api/v1/auth/password-reset/confirm",
                    json={"token": "test-reset-token-1234567890",
                          "new_password": "newpass123"})
    assert r.status_code == 200, r.text
    # Single use: the same token fails now.
    r = client.post("/api/v1/auth/password-reset/confirm",
                    json={"token": "test-reset-token-1234567890",
                          "new_password": "newpass123"})
    assert r.status_code == 400
    # Old sessions revoked + new password works.
    r = client.get("/api/v1/auth/me", headers=auth_headers(user["access_token"]))
    assert r.status_code == 401
    r = client.post("/api/v1/auth/login",
                    json={"email": "reset@nahiq-test.com", "password": "newpass123"})
    assert r.status_code == 200, r.text


# ---------- 7. Waitlist ----------

def test_waitlist(client):
    r = client.post("/api/v1/waitlist", json={"email": "fan@nahiq-test.com",
                                              "source": "homepage"})
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/waitlist", json={"email": "fan@nahiq-test.com",
                                              "source": "homepage"})
    assert r.status_code == 200  # deduped, still ok
    db = SessionLocal()
    try:
        assert db.query(WaitlistSignup).filter_by(email="fan@nahiq-test.com").count() == 1
    finally:
        db.close()


# ---------- 6. Background jobs ----------

def _backdate_order(oid, minutes_ago):
    db = SessionLocal()
    try:
        o = db.get(Order, oid)
        o.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=minutes_ago)
        db.commit()
    finally:
        db.close()


def test_auto_reject_paid_order_refunds_and_releases_slot(client):
    from app.jobs.auto_reject import auto_reject_orders

    owner, cust, rest = _setup(client, "auto-reject")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    order = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert order.status_code == 201, order.text
    oid = order.json()["id"]
    r = client.post(f"/api/v1/payments/{oid}/simulate-paid",
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    _backdate_order(oid, 20)
    db = SessionLocal()
    try:
        ids = auto_reject_orders(db)
    finally:
        db.close()
    assert ids == [oid]
    db = SessionLocal()
    try:
        o = db.get(Order, oid)
        assert o.status == "CANCELLED" and o.payment_status == "REFUND_PENDING"
        assert db.query(Refund).filter_by(order_id=oid).count() == 1
        assert db.get(PickupSlot, slot["id"]).reserved_count == 0
        assert db.query(AuditLog).filter_by(action="order.auto_rejected",
                                            entity_id=oid).count() == 1
        # Idempotent: a second run finds nothing.
        assert auto_reject_orders(db) == []
    finally:
        db.close()


def test_unpaid_expiry_cancels_and_releases_slot(client):
    from app.jobs.unpaid_expiry import expire_unpaid_orders

    owner, cust, rest = _setup(client, "unpaid")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    order = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert order.status_code == 201, order.text
    oid = order.json()["id"]
    _backdate_order(oid, 20)
    db = SessionLocal()
    try:
        ids = expire_unpaid_orders(db)
    finally:
        db.close()
    assert ids == [oid]
    db = SessionLocal()
    try:
        o = db.get(Order, oid)
        assert o.status == "CANCELLED" and o.payment_status == "PENDING"
        assert db.get(PickupSlot, slot["id"]).reserved_count == 0
        assert expire_unpaid_orders(db) == []
    finally:
        db.close()


def test_jobs_leave_fresh_orders_alone(client):
    from app.jobs.auto_reject import auto_reject_orders
    from app.jobs.unpaid_expiry import expire_unpaid_orders

    owner, cust, rest = _setup(client, "jobs-fresh")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    order = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert order.status_code == 201, order.text
    db = SessionLocal()
    try:
        assert auto_reject_orders(db) == []
        assert expire_unpaid_orders(db) == []
    finally:
        db.close()
