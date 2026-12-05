"""Phase 2 — pricing, billing, Founding 50, entitlements, GST invoices."""
from datetime import datetime, timezone

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.database import SessionLocal
from app.models import Restaurant, Subscription, SubscriptionPlan
from app.services.billing import (discount_percent_for_outlets,
                                  price_subscription)
from app.services.invoices import financial_year, fy_code
from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, place_order, register)


def _login(client, email, password="pass1234"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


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


def _setup(client, suffix="p2"):
    owner = register(client, f"owner-{suffix}@nahiq-test.com", role="shop_owner")
    cust = register(client, f"cust-{suffix}@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], f"Billing Kitchen {suffix}")
    return owner, cust, rest


def _subscribe(client, token, rid, plan_code="growth", cycle="monthly"):
    r = client.post("/api/v1/subscriptions/subscribe",
                    json={"restaurant_id": rid, "plan_code": plan_code, "billing_cycle": cycle},
                    headers=auth_headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def _paid_order(client, owner, cust, rest):
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"])
    r = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert r.status_code == 201, r.text
    order = r.json()
    r = client.post(f"/api/v1/payments/{order['id']}/simulate-paid",
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    return order


# ---------- Launch pricing ----------

def test_plans_launch_pricing(client):
    plans = client.get("/api/v1/subscriptions/plans").json()
    by_code = {p["code"]: p for p in plans}
    assert by_code["starter"]["monthly_price_paise"] == 29900
    assert by_code["starter"]["annual_price_paise"] == 299000
    assert by_code["growth"]["monthly_price_paise"] == 59900
    assert by_code["growth"]["annual_price_paise"] == 599000
    assert by_code["growth"]["is_recommended"] is True
    assert by_code["pro"]["monthly_price_paise"] == 99900
    assert by_code["pro"]["annual_price_paise"] == 999000
    assert by_code["growth"]["entitlements"]["coupons"] is True
    assert by_code["starter"]["entitlements"]["coupons"] is False
    assert by_code["pro"]["entitlements"]["csv_export"] is True


def test_discount_math():
    assert discount_percent_for_outlets(1) == 0
    assert discount_percent_for_outlets(2) == 10
    assert discount_percent_for_outlets(4) == 10
    assert discount_percent_for_outlets(5) == 15
    assert discount_percent_for_outlets(9) == 15
    assert discount_percent_for_outlets(10) is None  # custom pricing


def test_discount_pricing_from_db(client):
    db = SessionLocal()
    try:
        plan = db.query(SubscriptionPlan).filter_by(code="growth").first()
        assert price_subscription(db, plan, "monthly", 1)["subtotal_paise"] == 59900
        # 2 outlets: 59900 * 0.9 = 53910 each -> 107820
        assert price_subscription(db, plan, "monthly", 2)["subtotal_paise"] == 107820
        assert price_subscription(db, plan, "monthly", 2)["discount_percent"] == 10
        # 5 outlets: 59900 * 0.85 = 50915 each -> 254575
        assert price_subscription(db, plan, "monthly", 5)["subtotal_paise"] == 254575
        with pytest.raises(Exception):
            price_subscription(db, plan, "monthly", 10)
    finally:
        db.close()


def test_price_is_data_driven(client):
    """Change a seed price in the DB and confirm billing follows it."""
    owner, cust, rest = _setup(client, "pricedriven")
    db = SessionLocal()
    try:
        plan = db.query(SubscriptionPlan).filter_by(code="starter").first()
        plan.monthly_price_paise = 12345
        plan.price_paise = 12345
        db.commit()
    finally:
        db.close()
    sub = _subscribe(client, owner["access_token"], rest["id"], "starter")
    assert sub["pricing"]["subtotal_paise"] == 12345
    assert sub["pricing"]["unit_price_paise"] == 12345


def test_multi_outlet_discount_on_renew(client):
    owner, cust, rest = _setup(client, "discount")
    sub = _subscribe(client, owner["access_token"], rest["id"], "growth")
    assert sub["pricing"]["discount_percent"] == 0
    h = auth_headers(owner["access_token"])
    for i in range(2):
        r = client.post(f"/api/v1/restaurants/{rest['id']}/outlets",
                        json={"name": f"Outlet {i + 2}"}, headers=h)
        assert r.status_code == 201, r.text
    r = client.post(f"/api/v1/subscriptions/{sub['id']}/renew", headers=h)
    assert r.status_code == 200, r.text
    # 3 outlets at 10% off: 53910 * 3 = 161730
    assert r.json()["pricing"]["discount_percent"] == 10
    assert r.json()["pricing"]["subtotal_paise"] == 161730


# ---------- Founding 50 ----------

def test_founding_status_endpoint(client):
    r = client.get("/api/v1/subscriptions/founding-status")
    assert r.status_code == 200
    assert r.json() == {"claimed": 0, "remaining": 50, "is_available": True, "limit": 50}


def test_founding_slot_on_approved_subscribe(client):
    owner, cust, rest = _setup(client, "founding1")
    _approve(rest["id"])
    sub = _subscribe(client, owner["access_token"], rest["id"], "starter")
    assert sub["is_founding_offer"] is True
    assert sub["founding_slot_number"] == 1
    assert sub["status"] == "trial"
    trial = datetime.fromisoformat(sub["trial_ends_at"])
    lock = datetime.fromisoformat(sub["price_locked_until"])
    if trial.tzinfo is None:
        trial = trial.replace(tzinfo=timezone.utc)
    if lock.tzinfo is None:
        lock = lock.replace(tzinfo=timezone.utc)
    assert (lock - trial).days == 365
    assert (trial - datetime.now(timezone.utc)).days in (59, 60)
    r = client.get("/api/v1/subscriptions/founding-status")
    assert r.json()["claimed"] == 1 and r.json()["remaining"] == 49


def test_founding_slots_unique_and_sequential(client):
    slots = []
    for i, suffix in enumerate(("f-a", "f-b", "f-c")):
        owner, cust, rest = _setup(client, suffix)
        _approve(rest["id"])
        sub = _subscribe(client, owner["access_token"], rest["id"], "growth")
        slots.append(sub["founding_slot_number"])
    assert slots == [1, 2, 3]


def test_founding_not_assigned_when_unapproved(client):
    owner, cust, rest = _setup(client, "founding-no")
    sub = _subscribe(client, owner["access_token"], rest["id"], "starter")
    assert sub["is_founding_offer"] is False
    assert sub["founding_slot_number"] is None


def test_founding_cap_at_50(client):
    # Fill all 50 slots with direct rows (SQLite test DB does not enforce
    # FKs on these inserts), then a 51st approved restaurant gets none.
    owner = register(client, "owner-cap@nahiq-test.com", role="shop_owner")
    rest = make_restaurant(client, owner["access_token"], "Cap Kitchen")
    _approve(rest["id"])
    db = SessionLocal()
    try:
        plan = db.query(SubscriptionPlan).filter_by(code="starter").first()
        for slot in range(1, 51):
            db.add(Subscription(restaurant_id=1000 + slot, plan_id=plan.id,
                                status="trial", is_founding_offer=True,
                                founding_slot_number=slot))
        db.commit()
        # Duplicate slot number is rejected by the unique constraint.
        db.add(Subscription(restaurant_id=2000, plan_id=plan.id,
                            status="trial", is_founding_offer=True,
                            founding_slot_number=1))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()
    r = client.get("/api/v1/subscriptions/founding-status")
    assert r.json() == {"claimed": 50, "remaining": 0, "is_available": False, "limit": 50}
    sub = _subscribe(client, owner["access_token"], rest["id"], "starter")
    assert sub["is_founding_offer"] is False


def test_founding_assigned_on_approval_after_subscribe(client):
    owner, cust, rest = _setup(client, "founding-late")
    sub = _subscribe(client, owner["access_token"], rest["id"], "starter")
    assert sub["is_founding_offer"] is False
    dev = register(client, "dev-found@nahiq-test.com", role="super_admin")
    r = client.patch(f"/api/v1/admin/restaurants/{rest['id']}/verify",
                     json={"approved": True}, headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    got = client.get(f"/api/v1/subscriptions/restaurant/{rest['id']}",
                     headers=auth_headers(owner["access_token"])).json()
    assert got["is_founding_offer"] is True
    assert got["founding_slot_number"] == 1


# ---------- Entitlements ----------

def test_starter_blocks_second_outlet(client):
    owner, cust, rest = _setup(client, "ent-starter")
    _subscribe(client, owner["access_token"], rest["id"], "starter")
    h = auth_headers(owner["access_token"])
    r = client.post(f"/api/v1/restaurants/{rest['id']}/outlets",
                    json={"name": "Second outlet"}, headers=h)
    assert r.status_code == 403, r.text
    assert "1 outlet" in r.text


def test_entitlement_blocks_and_founding_grants(client):
    owner, cust, rest = _setup(client, "ent-growth")
    _subscribe(client, owner["access_token"], rest["id"], "growth")
    h = auth_headers(owner["access_token"])
    # Growth: coupons + busy mode allowed, staff + CSV export blocked.
    for feature, allowed in (("coupons", True), ("busy_mode", True),
                             ("staff_accounts", False), ("csv_export", False)):
        r = client.get(f"/api/v1/subscriptions/entitlements?restaurant_id={rest['id']}&feature={feature}",
                       headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["allowed"] is allowed, feature
    r = client.get(f"/api/v1/restaurants/{rest['id']}/export.csv", headers=h)
    assert r.status_code == 403, r.text
    r = client.post(f"/api/v1/restaurants/{rest['id']}/staff",
                    json={"user_id": owner["user"]["id"]}, headers=h)
    assert r.status_code == 403, r.text


def test_pro_allows_staff_and_csv(client):
    owner, cust, rest = _setup(client, "ent-pro")
    _subscribe(client, owner["access_token"], rest["id"], "pro")
    h = auth_headers(owner["access_token"])
    r = client.get(f"/api/v1/restaurants/{rest['id']}/export.csv", headers=h)
    assert r.status_code == 200, r.text
    assert r.text.startswith("order_id,status")
    r = client.post(f"/api/v1/restaurants/{rest['id']}/staff",
                    json={"user_id": cust["user"]["id"]}, headers=h)
    assert r.status_code == 201, r.text


def test_founding_trial_grants_pro_features(client):
    owner, cust, rest = _setup(client, "ent-found")
    _approve(rest["id"])
    _subscribe(client, owner["access_token"], rest["id"], "starter")
    h = auth_headers(owner["access_token"])
    r = client.get(f"/api/v1/subscriptions/entitlements?restaurant_id={rest['id']}&feature=csv_export",
                   headers=h)
    assert r.json()["allowed"] is True
    r = client.get(f"/api/v1/restaurants/{rest['id']}/export.csv", headers=h)
    assert r.status_code == 200, r.text


# ---------- Subscribe / renew / cancel / change-plan ----------

def test_subscribe_renew_cancel_change_plan(client):
    owner, cust, rest = _setup(client, "lifecycle")
    sub = _subscribe(client, owner["access_token"], rest["id"], "starter", "annual")
    assert sub["billing_cycle"] == "annual"
    assert sub["pricing"]["subtotal_paise"] == 299000
    assert sub["invoice_number"].startswith("NHQ-SUB-")
    h = auth_headers(owner["access_token"])
    r = client.post(f"/api/v1/subscriptions/{sub['id']}/change-plan",
                    json={"plan_code": "growth", "billing_cycle": "monthly"}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["pricing"]["subtotal_paise"] == 59900
    assert r.json()["plan"]["code"] == "growth"
    r = client.post(f"/api/v1/subscriptions/{sub['id']}/renew", headers=h)
    assert r.status_code == 200, r.text
    r = client.post(f"/api/v1/subscriptions/{sub['id']}/cancel", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["cancel_at_period_end"] is True
    # Access continues until period end: status stays active.
    assert r.json()["status"] == "active"


def test_subscription_gst_18_percent(client):
    owner, cust, rest = _setup(client, "subgst")
    sub = _subscribe(client, owner["access_token"], rest["id"], "growth")
    # 59900 subtotal, 18% GST = 10782 (CGST 5391 + SGST 5391), total 70682.
    assert sub["pricing"]["tax_paise"] == 10782
    assert sub["pricing"]["cgst_paise"] == 5391
    assert sub["pricing"]["sgst_paise"] == 5391
    assert sub["pricing"]["total_paise"] == 70682
    invs = client.get("/api/v1/subscriptions/invoices",
                      headers=auth_headers(owner["access_token"])).json()
    inv = next(i for i in invs if i["id"] == sub["invoice_id"])
    assert inv["subtotal_paise"] == 59900 and inv["total_paise"] == 70682
    assert inv["platform_fee_paise"] == 0


# ---------- GST invoices ----------

def test_order_invoice_gst_math_and_numbering(client):
    owner, cust, rest = _setup(client, "inv1")
    order1 = _paid_order(client, owner, cust, rest)
    order2 = _paid_order(client, owner, cust, rest)
    h = auth_headers(cust["access_token"])
    inv1 = client.get(f"/api/v1/orders/{order1['id']}/invoice", headers=h).json()
    inv2 = client.get(f"/api/v1/orders/{order2['id']}/invoice", headers=h).json()
    code = fy_code(datetime.now(timezone.utc))
    assert inv1["invoice_number"] == f"NHQ-ORD-{code}-000001"
    assert inv2["invoice_number"] == f"NHQ-ORD-{code}-000002"
    assert inv1["financial_year"] == financial_year(datetime.now(timezone.utc))
    # 9000 subtotal + 5% GST (225 CGST + 225 SGST) = 9450, platform fee 0.
    assert inv1["subtotal_paise"] == 9000
    assert inv1["cgst_paise"] == 225 and inv1["sgst_paise"] == 225
    assert inv1["igst_paise"] == 0
    assert inv1["platform_fee_paise"] == 0
    assert inv1["total_paise"] == 9450
    assert inv1["line_items"][0]["description"] == "Dosa"
    assert inv1["seller_fssai"] == "10012043001234"


def test_invoice_auto_created_on_paid_order(client):
    owner, cust, rest = _setup(client, "invauto")
    order = _paid_order(client, owner, cust, rest)
    # Simulate-paid already generated it — fetching twice returns the same one.
    h = auth_headers(cust["access_token"])
    a = client.get(f"/api/v1/orders/{order['id']}/invoice", headers=h).json()
    b = client.get(f"/api/v1/orders/{order['id']}/invoice", headers=h).json()
    assert a["id"] == b["id"]


def test_invoice_html_and_scope(client):
    owner, cust, rest = _setup(client, "invhtml")
    order = _paid_order(client, owner, cust, rest)
    h = auth_headers(cust["access_token"])
    r = client.get(f"/api/v1/orders/{order['id']}/invoice/html", headers=h)
    assert r.status_code == 200, r.text
    assert "NHQ-ORD-" in r.text and "Print" in r.text
    # Another customer cannot read it.
    other = register(client, "other-inv@nahiq-test.com")
    r = client.get(f"/api/v1/orders/{order['id']}/invoice",
                   headers=auth_headers(other["access_token"]))
    assert r.status_code == 403
    # Unpaid order has no invoice yet.
    item = add_menu_item(client, owner["access_token"], rest["id"], name="Vada", price=5000)
    slot = get_slot(client, rest["id"])
    unpaid = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"]).json()
    assert client.get(f"/api/v1/orders/{unpaid['id']}/invoice", headers=h).status_code == 404


def test_addons_flag_blocks_by_default(client):
    dev = register(client, "dev-addon@nahiq-test.com", role="super_admin")
    h = auth_headers(dev["access_token"])
    r = client.post("/api/v1/admin/addons",
                    json={"restaurant_id": 1, "addon_type": "featured",
                          "duration_days": 7, "price_paise": 99900}, headers=h)
    assert r.status_code == 403, r.text
    assert "addons_enabled" in r.text
