"""Phase 4 (Scale) tests: outlet overrides/limits/capacity, reports,
webhook signature + dedupe + retry, loyalty earn/redeem/refund,
marketing frequency caps + lapsed audience."""
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, place_order, register)


def _setup(client, suffix="p4"):
    owner = register(client, f"owner-{suffix}@nahiq-test.com", role="shop_owner")
    cust = register(client, f"cust-{suffix}@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], f"Scale Kitchen {suffix}")
    return owner, cust, rest


def _subscribe(client, token, rid, plan_code="growth"):
    r = client.post("/api/v1/subscriptions/subscribe",
                    json={"restaurant_id": rid, "plan_code": plan_code, "billing_cycle": "monthly"},
                    headers=auth_headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def _outlet(client, token, rid, name="Anna Nagar", capacity_15=5):
    r = client.post(f"/api/v1/restaurants/{rid}/outlets",
                    json={"name": name, "pickup_counter": "Counter 2",
                          "pickup_instructions": "Ask at Counter 2",
                          "max_orders_per_15min": capacity_15},
                    headers=auth_headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def _paid_order(client, cust_token, rid, item_id, slot_id, outlet_id=None, points=0):
    body = {"restaurant_id": rid, "pickup_slot_id": slot_id, "payment_method": "UPI",
            "items": [{"menu_item_id": item_id, "quantity": 1}]}
    if outlet_id:
        body["outlet_id"] = outlet_id
    if points:
        body["points_redeemed"] = points
    r = client.post("/api/v1/orders", json=body, headers=auth_headers(cust_token))
    assert r.status_code == 201, r.text
    order = r.json()
    r = client.post(f"/api/v1/payments/{order['id']}/simulate-paid",
                    headers=auth_headers(cust_token))
    assert r.status_code == 200, r.text
    return order


# ---------- A. Outlets ----------

def test_outlet_price_override_respected_at_order_time(client):
    owner, cust, rest = _setup(client, "ovr")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    outlet = _outlet(client, owner["access_token"], rest["id"])
    h = auth_headers(owner["access_token"])
    r = client.put(f"/api/v1/restaurants/{rest['id']}/outlets/{outlet['id']}/overrides",
                   json={"menu_item_id": item["id"], "price_paise": 12000, "is_available": True},
                   headers=h)
    assert r.status_code == 200, r.text
    slot = get_slot(client, rest["id"])
    order = _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"],
                        outlet_id=outlet["id"])
    # Outlet price 12000 + 5% GST = 12600, not the menu price 9000.
    assert order["items"][0]["unit_price_paise"] == 12000, order
    assert order["total_paise"] == 12600, order
    assert order["outlet_id"] == outlet["id"]


def test_outlet_override_unavailable_rejected(client):
    owner, cust, rest = _setup(client, "ovr-unavail")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    outlet = _outlet(client, owner["access_token"], rest["id"])
    h = auth_headers(owner["access_token"])
    client.put(f"/api/v1/restaurants/{rest['id']}/outlets/{outlet['id']}/overrides",
               json={"menu_item_id": item["id"], "price_paise": None, "is_available": False},
               headers=h)
    slot = get_slot(client, rest["id"])
    r = client.post("/api/v1/orders",
                    json={"restaurant_id": rest["id"], "pickup_slot_id": slot["id"],
                          "outlet_id": outlet["id"], "payment_method": "UPI",
                          "items": [{"menu_item_id": item["id"], "quantity": 1}]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400, r.text
    assert "unavailable at this outlet" in r.text


def test_outlet_capacity_enforced_independently_per_outlet(client):
    owner, cust, rest = _setup(client, "cap")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    outlet_a = _outlet(client, owner["access_token"], rest["id"], "Outlet A", capacity_15=1)
    outlet_b = _outlet(client, owner["access_token"], rest["id"], "Outlet B", capacity_15=1)
    slot = get_slot(client, rest["id"])
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"],
                outlet_id=outlet_a["id"])
    # Outlet A is now at its 15-min capacity (1) — a second order there fails.
    r = client.post("/api/v1/orders",
                    json={"restaurant_id": rest["id"], "pickup_slot_id": slot["id"],
                          "outlet_id": outlet_a["id"], "payment_method": "UPI",
                          "items": [{"menu_item_id": item["id"], "quantity": 1}]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 409, r.text
    # Outlet B is independent — its first order still succeeds.
    order_b = _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"],
                          outlet_id=outlet_b["id"])
    assert order_b["outlet_id"] == outlet_b["id"]


def test_plan_outlet_limit_enforced(client):
    owner, cust, rest = _setup(client, "limit")
    _subscribe(client, owner["access_token"], rest["id"], "starter")
    h = auth_headers(owner["access_token"])
    r = client.post(f"/api/v1/restaurants/{rest['id']}/outlets",
                    json={"name": "Second outlet"}, headers=h)
    assert r.status_code == 403, r.text
    # Growth allows 3 total (restaurant + 2 outlets) — upgrade via change-plan.
    r = client.get(f"/api/v1/subscriptions/restaurant/{rest['id']}",
                   headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    sid = r.json()["id"] if isinstance(r.json(), dict) else r.json()[0]["id"]
    r = client.post(f"/api/v1/subscriptions/{sid}/change-plan",
                    json={"plan_code": "growth", "billing_cycle": "monthly"},
                    headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    assert client.post(f"/api/v1/restaurants/{rest['id']}/outlets",
                       json={"name": "Outlet 2"}, headers=h).status_code == 201
    assert client.post(f"/api/v1/restaurants/{rest['id']}/outlets",
                       json={"name": "Outlet 3"}, headers=h).status_code == 201
    r = client.post(f"/api/v1/restaurants/{rest['id']}/outlets",
                    json={"name": "Outlet 4"}, headers=h)
    assert r.status_code == 403, r.text


def test_outlet_hours_and_staff_assignment(client):
    owner, cust, rest = _setup(client, "hrs")
    _subscribe(client, owner["access_token"], rest["id"], "pro")
    outlet = _outlet(client, owner["access_token"], rest["id"])
    h = auth_headers(owner["access_token"])
    r = client.put(f"/api/v1/restaurants/{rest['id']}/outlets/{outlet['id']}/hours",
                   json={"hours": [{"day_of_week": 0, "open_time": "08:00", "close_time": "21:00", "is_closed": False}]},
                   headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["hours"][0]["open_time"] == "08:00"
    # Staff must be a restaurant member first.
    staff = register(client, "staff-hrs@nahiq-test.com", role="shop_owner")
    r = client.post(f"/api/v1/restaurants/{rest['id']}/outlets/{outlet['id']}/staff",
                    json={"user_id": staff["user"]["id"], "role": "manager"}, headers=h)
    assert r.status_code == 400, r.text  # not a restaurant member yet


# ---------- B. Reports ----------

def test_reports_from_real_db(client):
    owner, cust, rest = _setup(client, "rep")
    _subscribe(client, owner["access_token"], rest["id"], "pro")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=10000)
    # Cost price set -> margin is real; without it margin would be null.
    r = client.patch(f"/api/v1/menu-items/{item['id']}", json={"cost_price_paise": 6000},
                     headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    slot = get_slot(client, rest["id"])
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    h = auth_headers(owner["access_token"])
    r = client.get(f"/api/v1/reports/restaurant/{rest['id']}/sales", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["totals"]["paid_orders"] == 2
    assert r.json()["totals"]["revenue_paise"] == 21000  # 2 x (10000 + 5% GST)
    r = client.get(f"/api/v1/reports/restaurant/{rest['id']}/items", headers=h)
    row = r.json()["rows"][0]
    assert row["quantity"] == 2 and row["revenue_paise"] == 20000
    assert row["margin_paise"] == 20000 - 2 * 6000
    r = client.get(f"/api/v1/reports/restaurant/{rest['id']}/items?format=csv", headers=h)
    assert r.status_code == 200 and "margin_paise" in r.text
    r = client.get(f"/api/v1/reports/restaurant/{rest['id']}/cohorts", headers=h)
    assert r.json()["total_customers"] == 1 and r.json()["repeat_customers"] == 1
    r = client.get(f"/api/v1/reports/restaurant/{rest['id']}/peak-hours", headers=h)
    assert r.status_code == 200 and r.json()["rows"]
    # Scheduled export: CSV download now; email clearly not configured.
    r = client.post(f"/api/v1/reports/restaurant/{rest['id']}/scheduled-exports",
                    json={"report_type": "sales", "frequency": "weekly",
                          "email": "owner@example.com"}, headers=h)
    assert r.status_code == 201, r.text
    assert r.json()["email_status"] == "not_configured"
    exp_id = r.json()["id"]
    r = client.get(f"/api/v1/reports/scheduled-exports/{exp_id}/download", headers=h)
    assert r.status_code == 200 and "revenue_paise" in r.text


def test_admin_platform_report(client):
    owner, cust, rest = _setup(client, "plat")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=10000)
    slot = get_slot(client, rest["id"])
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    super_admin = register(client, "super-plat@nahiq-test.com", role="super_admin")
    h = auth_headers(super_admin["access_token"])
    r = client.get("/api/v1/reports/admin/platform", headers=h)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["total_orders"] == 1 and data["gmv_paise"] == 10500
    assert data["subscription_mrr_paise"] > 0
    assert data["restaurant_ranking"][0]["restaurant_name"].startswith("Scale Kitchen")
    r = client.get("/api/v1/reports/admin/platform?format=csv", headers=h)
    assert r.status_code == 200 and "revenue_paise" in r.text


# ---------- C. Webhooks ----------

def test_webhook_signature_and_delivery(client):
    owner, cust, rest = _setup(client, "wh")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    h = auth_headers(owner["access_token"])
    received = []

    def handler(request: httpx.Request) -> httpx.Response:
        received.append(request)
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)
    r = client.post(f"/api/v1/integrations/restaurants/{rest['id']}/webhooks",
                    json={"url": "https://example.com/hook",
                          "events": ["order.created", "payment.verified"]}, headers=h)
    assert r.status_code == 201, r.text
    secret = r.json()["secret"]
    endpoint_id = r.json()["id"]
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    order = _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    # Outbox rows exist for the subscribed events.
    r = client.get(f"/api/v1/integrations/restaurants/{rest['id']}/webhooks/{endpoint_id}/deliveries",
                   headers=h)
    assert r.status_code == 200, r.text
    deliveries = r.json()
    assert {d["event_type"] for d in deliveries} == {"order.created", "payment.verified"}
    # Deliver one with a mock transport and verify the HMAC signature.
    from app.core.database import SessionLocal
    from app.models import WebhookDelivery
    from app.services import webhooks as wh
    db = SessionLocal()
    try:
        delivery = db.query(WebhookDelivery).filter_by(event_id=deliveries[0]["event_id"]).first()
        wh.deliver_pending(db, delivery, transport=transport)
        db.commit()
        assert delivery.status == "sent", delivery.last_error
    finally:
        db.close()
    assert len(received) == 1
    req = received[0]
    expected = hmac.new(secret.encode(), req.content, hashlib.sha256).hexdigest()
    assert req.headers["X-NahiQ-Signature"] == expected
    assert req.headers["X-NahiQ-Event"] == deliveries[0]["event_type"]


def test_webhook_retry_then_failed(client):
    owner, cust, rest = _setup(client, "wh-retry")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    h = auth_headers(owner["access_token"])
    r = client.post(f"/api/v1/integrations/restaurants/{rest['id']}/webhooks",
                    json={"url": "https://example.com/dead"}, headers=h)
    assert r.status_code == 201, r.text
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])

    def failing(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "boom"})

    from app.core.database import SessionLocal
    from app.models import WebhookDelivery
    from app.services import webhooks as wh
    db = SessionLocal()
    try:
        transport = httpx.MockTransport(failing)
        # Two events were enqueued (order.created + payment.verified);
        # drive BOTH through all 5 attempts via the job until none pending.
        for _round in range(6):
            pending = (db.query(WebhookDelivery)
                       .filter_by(restaurant_id=rest["id"], status="pending").all())
            if not pending:
                break
            for delivery in pending:
                delivery.next_retry_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
            db.commit()
            wh.run_webhook_delivery_job(db, transport=transport)
        remaining = (db.query(WebhookDelivery)
                     .filter_by(restaurant_id=rest["id"], status="pending").count())
        failed = (db.query(WebhookDelivery)
                  .filter_by(restaurant_id=rest["id"], status="failed").count())
        assert remaining == 0 and failed >= 1
    finally:
        db.close()


def test_aggregator_intake_signature_dedupe_and_menu_pricing(client):
    owner, cust, rest = _setup(client, "agg")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    h = auth_headers(owner["access_token"])
    r = client.post(f"/api/v1/integrations/restaurants/{rest['id']}/aggregator-credentials",
                    json={"aggregator": "generic"}, headers=h)
    assert r.status_code == 201, r.text
    secret = r.json()["secret"]
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)

    def post(payload, sig_secret=secret):
        raw = json.dumps(payload).encode()
        sig = hmac.new(sig_secret.encode(), raw, hashlib.sha256).hexdigest()
        return client.post("/api/v1/integrations/aggregator/orders", content=raw,
                           headers={"X-Aggregator": "generic",
                                    "X-Aggregator-Signature": sig,
                                    "Content-Type": "application/json"})

    payload = {"restaurant_id": rest["id"], "external_order_id": "EXT-1",
               "customer_user_id": cust["user"]["id"],
               "items": [{"menu_item_id": item["id"], "quantity": 2,
                          "price_paise": 100}],  # aggregator price ignored
               "payment_method": "UPI"}
    r = post(payload)
    assert r.status_code == 201, r.text
    # Menu price 9000 x 2 = 18000 + 5% GST = 18900 (NOT the aggregator's 100).
    assert r.json()["total_paise"] == 18900, r.json()
    assert r.json()["duplicate"] is False
    # Same external id again -> the same order, flagged duplicate.
    r2 = post(payload)
    assert r2.status_code == 201, r2.text
    assert r2.json()["duplicate"] is True
    assert r2.json()["order_id"] == r.json()["order_id"]
    # Bad signature -> 401.
    r3 = post({**payload, "external_order_id": "EXT-2"}, sig_secret="whsec_wrong")
    assert r3.status_code == 401, r3.text


# ---------- D. Loyalty ----------

def test_loyalty_earned_only_on_paid_order(client):
    owner, cust, rest = _setup(client, "loy-earn")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=10000)
    slot = get_slot(client, rest["id"])
    r = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert r.status_code == 201, r.text
    order = r.json()
    h = auth_headers(cust["access_token"])
    # Unpaid: no points.
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 0
    # Paid: 10500 paise / 1000 = 10 points.
    client.post(f"/api/v1/payments/{order['id']}/simulate-paid", headers=h)
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 10
    # Paying again does not double-earn (idempotent).
    client.post(f"/api/v1/payments/{order['id']}/simulate-paid", headers=h)
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 10


def test_loyalty_redeem_validation_caps_and_refund_on_cancel(client):
    owner, cust, rest = _setup(client, "loy-red")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=10000)
    slot = get_slot(client, rest["id"])
    h = auth_headers(cust["access_token"])
    # Earn 10 points first (10500 total -> 10 pts).
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 10
    # Redeeming more than the balance -> 400.
    r = client.post("/api/v1/orders/preview",
                    json={"restaurant_id": rest["id"], "points_redeemed": 11,
                          "items": [{"menu_item_id": item["id"], "quantity": 1}]}, headers=h)
    assert r.status_code == 400, r.text
    # Redeeming over the 20% cap (subtotal 10000 -> max 2000 paise = 20 pts,
    # but balance is 10, so 10 pts = 1000 paise is within cap) succeeds.
    r = client.post("/api/v1/orders/preview",
                    json={"restaurant_id": rest["id"], "points_redeemed": 10,
                          "items": [{"menu_item_id": item["id"], "quantity": 1}]}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["points_discount_paise"] == 1000
    assert r.json()["total_paise"] == 9450  # (10000-1000) + 5% GST
    # Place + pay with redemption: balance drops only on payment.
    r = client.post("/api/v1/orders",
                    json={"restaurant_id": rest["id"], "pickup_slot_id": slot["id"],
                          "payment_method": "UPI", "points_redeemed": 10,
                          "items": [{"menu_item_id": item["id"], "quantity": 1}]}, headers=h)
    assert r.status_code == 201, r.text
    order2 = r.json()
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 10
    client.post(f"/api/v1/payments/{order2['id']}/simulate-paid", headers=h)
    # 10 redeemed, 9 earned (9450/1000) -> balance 9.
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 9
    # Cancel the order: redeemed points come back, earned points reverse.
    r = client.patch(f"/api/v1/orders/{order2['id']}/status",
                     json={"status": "CANCELLED", "reason": "changed mind"}, headers=h)
    assert r.status_code == 200, r.text
    assert client.get("/api/v1/loyalty/me", headers=h).json()["points_balance"] == 10


def test_loyalty_tier_from_trailing_spend(client):
    owner, cust, rest = _setup(client, "loy-tier")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=10000)
    slot = get_slot(client, rest["id"])
    h = auth_headers(cust["access_token"])
    _paid_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    # Rs.105 spend -> Regular.
    assert client.get("/api/v1/loyalty/me", headers=h).json()["tier"] == "Regular"


# ---------- E. Marketing ----------

def _set_last_order_days_ago(client, cust_email, days):
    from app.core.database import SessionLocal
    from app.models import Order, User
    db = SessionLocal()
    try:
        user = db.query(User).filter_by(email=cust_email).first()
        for o in db.query(Order).filter_by(user_id=user.id).all():
            o.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
        db.commit()
        return user.id
    finally:
        db.close()


def test_marketing_lapsed_audience_frequency_cap_and_no_dupes(client):
    owner, lapsed_cust, rest = _setup(client, "mkt-lapsed")
    fresh_cust = register(client, "cust-mkt-fresh@nahiq-test.com")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    _paid_order(client, lapsed_cust["access_token"], rest["id"], item["id"], slot["id"])
    # Lapsed customer: last order 40 days ago.
    _set_last_order_days_ago(client, "cust-mkt-lapsed@nahiq-test.com", 40)
    super_admin = register(client, "super-mkt@nahiq-test.com", role="super_admin")
    h = auth_headers(super_admin["access_token"])
    r = client.post("/api/v1/admin/marketing-campaigns",
                    json={"name": "Win back 30d", "rule_type": "lapsed",
                          "audience": {"min_inactive_days": 30, "discount_type": "percent",
                                       "discount_value": 10, "valid_days": 14}}, headers=h)
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    # Run 1: lapsed customer gets a coupon; fresh customer (no orders) does not.
    r = client.post(f"/api/v1/admin/marketing-campaigns/{cid}/run", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["queued"] == 1, r.json()
    sends = client.get(f"/api/v1/admin/marketing-campaigns/{cid}/sends", headers=h).json()
    assert len(sends) == 1 and sends[0]["status"] == "queued"
    # Run 2 (same week): frequency cap + period uniqueness -> nothing new.
    r = client.post(f"/api/v1/admin/marketing-campaigns/{cid}/run", headers=h)
    assert r.json()["queued"] == 0, r.json()
    assert len(client.get(f"/api/v1/admin/marketing-campaigns/{cid}/sends", headers=h).json()) == 1
    # Pausing stops the campaign.
    client.patch(f"/api/v1/admin/marketing-campaigns/{cid}", json={"status": "paused"}, headers=h)
    r = client.post(f"/api/v1/admin/marketing-campaigns/{cid}/run", headers=h)
    assert r.json()["status"] == "paused" and r.json()["queued"] == 0


def test_marketing_first_order_audience(client):
    owner, cust, rest = _setup(client, "mkt-first")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    super_admin = register(client, "super-mkt2@nahiq-test.com", role="super_admin")
    h = auth_headers(super_admin["access_token"])
    r = client.post("/api/v1/admin/marketing-campaigns",
                    json={"name": "Welcome", "rule_type": "first_order",
                          "audience": {"max_days_since_signup": 7, "discount_type": "flat",
                                       "discount_value": 5000, "valid_days": 7}}, headers=h)
    cid = r.json()["id"]
    r = client.post(f"/api/v1/admin/marketing-campaigns/{cid}/run", headers=h)
    # The brand-new customer (signed up today, no orders) is in the audience.
    assert r.json()["queued"] == 1, r.json()
