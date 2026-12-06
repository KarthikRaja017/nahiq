"""Phase 2 (Growth) — offers & coupons (full server-side rules), funding
separation, redemption release, incompatible-discount rejection,
advertising approval flow, reorder re-check, order preview (server GST),
item favourites, growth analytics + CSV export."""
import hashlib
import hmac
import json

from app.core.database import SessionLocal
from app.models import Coupon, CouponRedemption, MenuItem
from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, register)


def _subscribe(client, token, rid, plan_code="growth"):
    r = client.post("/api/v1/subscriptions/subscribe",
                    json={"restaurant_id": rid, "plan_code": plan_code,
                          "billing_cycle": "monthly"},
                    headers=auth_headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def _setup(client, suffix, plan="growth"):
    owner = register(client, f"owner2-{suffix}@nahiq-test.com", role="shop_owner")
    cust = register(client, f"cust2-{suffix}@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], f"P2 Kitchen {suffix}")
    if plan:
        _subscribe(client, owner["access_token"], rest["id"], plan)
    return owner, cust, rest


def _super(client, suffix):
    return register(client, f"dev2-{suffix}@nahiq-test.com", role="super_admin")


def _make_coupon(client, owner_token, rid, code="WELCOME10", **over):
    body = {"code": code, "restaurant_id": rid, "discount_type": "percent",
            "discount_value": 10, "min_order_paise": 0}
    body.update(over)
    r = client.post("/api/v1/coupons", json=body, headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    return r.json()


def _make_offer(client, owner_token, rid, **over):
    body = {"restaurant_id": rid, "name": "Test offer", "discount_type": "percent",
            "discount_value": 20}
    body.update(over)
    r = client.post("/api/v1/offers", json=body, headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    return r.json()


def _order_with(client, cust_token, rid, slot_id, items, **extra):
    body = {"restaurant_id": rid, "pickup_slot_id": slot_id,
            "payment_method": "UPI", "items": items}
    body.update(extra)
    return client.post("/api/v1/orders", json=body, headers=auth_headers(cust_token))


def _coupon_used_count(cid):
    db = SessionLocal()
    try:
        return db.get(Coupon, cid).used_count
    finally:
        db.close()


def _redemptions(order_id):
    db = SessionLocal()
    try:
        return [{"status": r.status, "funding_source": r.funding_source,
                 "discount_paise": r.discount_paise}
                for r in db.query(CouponRedemption).filter_by(order_id=order_id).all()]
    finally:
        db.close()


# ---------- Coupon rules ----------

def test_coupon_max_discount_cap(client):
    owner, cust, rest = _setup(client, "cap")
    _make_coupon(client, owner["access_token"], rest["id"],
                 discount_type="percent", discount_value=50,
                 max_discount_paise=500)
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["discount_paise"] == 500  # 50% of 9000 = 4500, capped at 500


def test_coupon_expired_and_not_yet_valid(client):
    owner, cust, rest = _setup(client, "expiry")
    _make_coupon(client, owner["access_token"], rest["id"],
                 valid_until="2020-01-01T00:00:00Z")
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400
    assert "expired" in r.json()["detail"].lower()
    _make_coupon(client, owner["access_token"], rest["id"], code="FUTURE",
                 valid_from="2030-01-01T00:00:00Z")
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "FUTURE", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400


def test_coupon_per_customer_limit(client):
    owner, cust, rest = _setup(client, "per-cust")
    coupon = _make_coupon(client, owner["access_token"], rest["id"],
                          per_customer_limit=1)
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="WELCOME10")
    assert r.status_code == 201, r.text
    assert _coupon_used_count(coupon["id"]) == 1
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400
    assert "maximum" in r.json()["detail"].lower()


def test_coupon_first_order_only(client):
    owner, cust, rest = _setup(client, "first-only")
    _make_coupon(client, owner["access_token"], rest["id"], first_order_only=True)
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    # Fresh customer: valid.
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    # After one (non-cancelled) order: no longer first order.
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}])
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400
    assert "first order" in r.json()["detail"].lower()


def test_coupon_product_restriction(client):
    owner, cust, rest = _setup(client, "prod-restr")
    item1 = add_menu_item(client, owner["access_token"], rest["id"], name="Dosa", price=9000)
    item2 = add_menu_item(client, owner["access_token"], rest["id"], name="Biryani", price=18000)
    _make_coupon(client, owner["access_token"], rest["id"],
                 discount_type="percent", discount_value=10,
                 product_ids=[item2["id"]])
    # Order with only the non-eligible item: rejected.
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000,
                          "items": [{"menu_item_id": item1["id"],
                                     "unit_price_paise": 9000, "quantity": 1}]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400
    # Eligible item only: 10% of 18000.
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 18000,
                          "items": [{"menu_item_id": item2["id"],
                                     "unit_price_paise": 18000, "quantity": 1}]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["discount_paise"] == 1800


def test_coupon_total_usage_limit(client):
    owner, cust, rest = _setup(client, "total-limit")
    _make_coupon(client, owner["access_token"], rest["id"], max_uses=1)
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="WELCOME10")
    assert r.status_code == 201, r.text
    cust2 = register(client, "cust2b-total-limit@nahiq-test.com")
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust2["access_token"]))
    assert r.status_code == 400
    assert "usage limit" in r.json()["detail"].lower()


# ---------- Funding separation ----------

def test_funding_separation_nahiq_vs_restaurant(client):
    owner, cust, rest = _setup(client, "funding")
    dev = _super(client, "funding")
    # Platform coupon: NahiQ-funded, created by Super Admin.
    r = client.post("/api/v1/coupons",
                    json={"code": "NAHIQ20", "restaurant_id": None,
                          "discount_type": "percent", "discount_value": 20,
                          "funding_source": "nahiq_funded"},
                    headers=auth_headers(dev["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["funding_source"] == "nahiq_funded"
    _make_coupon(client, owner["access_token"], rest["id"])
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="NAHIQ20")
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["discount_paise"] == 1800
    assert order["discount_funding_source"] == "nahiq_funded"
    rows = _redemptions(order["id"])
    assert len(rows) == 1 and rows[0]["funding_source"] == "nahiq_funded"
    # Growth analytics splits the two sources — never mixed.
    r = client.get(f"/api/v1/analytics/restaurant/{rest['id']}/growth",
                   headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    split = r.json()["discount_funding"]
    assert split["nahiq_funded_paise"] == 1800
    assert split["restaurant_funded_paise"] == 0
    assert split["total_discount_paise"] == 1800


# ---------- Redemption release ----------

def test_redemption_released_on_cancel(client):
    owner, cust, rest = _setup(client, "release-cancel")
    coupon = _make_coupon(client, owner["access_token"], rest["id"])
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="WELCOME10")
    assert r.status_code == 201, r.text
    order = r.json()
    assert _coupon_used_count(coupon["id"]) == 1
    assert _redemptions(order["id"])[0]["status"] == "applied"
    r = client.patch(f"/api/v1/orders/{order['id']}/status",
                     json={"status": "CANCELLED", "reason": "changed my mind"},
                     headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert _coupon_used_count(coupon["id"]) == 0
    assert _redemptions(order["id"])[0]["status"] == "released"
    # The coupon is usable again.
    r = client.post("/api/v1/coupons/validate",
                    json={"code": "WELCOME10", "restaurant_id": rest["id"],
                          "subtotal_paise": 9000},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text


def test_redemption_released_on_payment_failure(client):
    owner, cust, rest = _setup(client, "release-fail")
    coupon = _make_coupon(client, owner["access_token"], rest["id"])
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="WELCOME10")
    assert r.status_code == 201, r.text
    order = r.json()
    assert _coupon_used_count(coupon["id"]) == 1
    payload = {"provider": "simulated", "event_id": "evt-fail-1",
               "event_type": "payment.failed", "order_id": order["id"],
               "status": "FAILED"}
    raw = json.dumps(payload).encode()
    sig = hmac.new(b"dev-webhook-secret", raw, hashlib.sha256).hexdigest()
    r = client.post("/api/v1/payments/webhook", content=raw,
                    headers={"Content-Type": "application/json",
                             "X-Webhook-Signature": sig})
    assert r.status_code == 200, r.text
    assert _coupon_used_count(coupon["id"]) == 0
    assert _redemptions(order["id"])[0]["status"] == "released"


# ---------- Offers ----------

def test_offer_percent_bogo_free_item_and_incompatible(client):
    owner, cust, rest = _setup(client, "offers")
    item = add_menu_item(client, owner["access_token"], rest["id"], name="Dosa", price=9000)
    item2 = add_menu_item(client, owner["access_token"], rest["id"], name="Coffee", price=2500)
    slot = get_slot(client, rest["id"])
    # Percent offer with a cap, discoverable via /offers/active.
    offer = _make_offer(client, owner["access_token"], rest["id"],
                        discount_type="percent", discount_value=50,
                        max_discount_paise=1000)
    r = client.get(f"/api/v1/offers/active?restaurant_id={rest['id']}")
    assert r.status_code == 200, r.text
    assert any(o["id"] == offer["id"] for o in r.json())
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    offer_id=offer["id"])
    assert r.status_code == 201, r.text
    assert r.json()["discount_paise"] == 1000  # 50% of 9000 capped at 1000
    assert r.json()["offer_id"] == offer["id"]
    # BOGO: buy 2 get 1 free on 3 dosas -> one dosa free.
    bogo = _make_offer(client, owner["access_token"], rest["id"], name="BOGO Dosa",
                       discount_type="bogo", discount_value=0,
                       buy_quantity=2, free_quantity=1)
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 3}],
                    offer_id=bogo["id"])
    assert r.status_code == 201, r.text
    assert r.json()["discount_paise"] == 9000
    # Free item: the coffee is free.
    free = _make_offer(client, owner["access_token"], rest["id"], name="Free Coffee",
                       discount_type="free_item", discount_value=0,
                       free_item_id=item2["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1},
                     {"menu_item_id": item2["id"], "quantity": 1}],
                    offer_id=free["id"])
    assert r.status_code == 201, r.text
    assert r.json()["discount_paise"] == 2500
    # Coupon + offer on one order: rejected.
    _make_coupon(client, owner["access_token"], rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="WELCOME10", offer_id=offer["id"])
    assert r.status_code == 400
    assert "cannot be combined" in r.json()["detail"].lower()


def test_offer_scheduled_not_active(client):
    owner, cust, rest = _setup(client, "offer-sched")
    offer = _make_offer(client, owner["access_token"], rest["id"],
                        valid_from="2030-01-01T00:00:00Z")
    assert offer["status"] == "scheduled"
    r = client.get(f"/api/v1/offers/active?restaurant_id={rest['id']}")
    assert r.status_code == 200
    assert all(o["id"] != offer["id"] for o in r.json())


# ---------- Advertising approval flow ----------

def test_ad_campaign_approval_flow(client):
    owner, cust, rest = _setup(client, "ads")
    dev = _super(client, "ads")
    r = client.get("/api/v1/advertising/packages")
    assert r.status_code == 200, r.text
    codes = [p["code"] for p in r.json()]
    assert codes == ["local_boost", "featured", "popular_choice",
                     "zone_sponsor", "monthly_spotlight"]
    # Owner submits: pending approval, demo payment, NOT live.
    r = client.post("/api/v1/advertising/campaigns",
                    json={"restaurant_id": rest["id"], "package_code": "featured",
                          "creative_url": "https://example.com/creative.png"},
                    headers=auth_headers(owner["access_token"]))
    assert r.status_code == 201, r.text
    campaign = r.json()
    assert campaign["status"] == "pending_approval"
    assert campaign["payment_status"] == "demo"
    assert campaign["is_live"] is False
    # Rejection needs a reason.
    r = client.post(f"/api/v1/admin/ads/{campaign['id']}/review",
                    json={"approved": False},
                    headers=auth_headers(dev["access_token"]))
    assert r.status_code == 400
    # Approve: live immediately (starts now).
    r = client.post(f"/api/v1/admin/ads/{campaign['id']}/review",
                    json={"approved": True},
                    headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "active"
    assert r.json()["is_live"] is True
    # Events are recorded from the app — real counts, starting at zero.
    r = client.post("/api/v1/advertising/events",
                    json={"campaign_id": campaign["id"], "event_type": "impression"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get(f"/api/v1/advertising/campaigns/{campaign['id']}",
                   headers=auth_headers(owner["access_token"]))
    assert r.json()["impressions"] == 1
    assert r.json()["clicks"] == 0
    # A second campaign, rejected with a reason, never goes live.
    r = client.post("/api/v1/advertising/campaigns",
                    json={"restaurant_id": rest["id"], "package_code": "local_boost"},
                    headers=auth_headers(owner["access_token"]))
    campaign2 = r.json()
    r = client.post(f"/api/v1/admin/ads/{campaign2['id']}/review",
                    json={"approved": False, "reason": "Creative is blurry"},
                    headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "rejected"
    assert r.json()["review_reason"] == "Creative is blurry"
    r = client.post("/api/v1/advertising/events",
                    json={"campaign_id": campaign2["id"], "event_type": "click"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 400  # not live — event not recorded


def test_ad_package_management_is_super_admin_only(client):
    owner, cust, rest = _setup(client, "ads-pkg")
    dev = _super(client, "ads-pkg")
    r = client.patch("/api/v1/advertising/packages/featured",
                     json={"price_paise": 123456},
                     headers=auth_headers(owner["access_token"]))
    assert r.status_code == 403
    r = client.patch("/api/v1/advertising/packages/featured",
                     json={"price_paise": 123456},
                     headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["price_paise"] == 123456


# ---------- Order preview + reorder ----------

def test_order_preview_uses_server_gst(client):
    owner, cust, rest = _setup(client, "preview")
    _make_coupon(client, owner["access_token"], rest["id"])
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    r = client.post("/api/v1/orders/preview",
                    json={"restaurant_id": rest["id"],
                          "items": [{"menu_item_id": item["id"], "quantity": 2}],
                          "coupon_code": "WELCOME10"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["subtotal_paise"] == 18000
    assert body["discount_paise"] == 1800
    assert body["gst_rate"] == 0.05
    assert body["gst_paise"] == 810  # 5% of 16200
    assert body["total_paise"] == 17010


def test_reorder_preview_shows_price_change_and_unavailable(client):
    owner, cust, rest = _setup(client, "reorder")
    item = add_menu_item(client, owner["access_token"], rest["id"], name="Dosa", price=9000)
    item2 = add_menu_item(client, owner["access_token"], rest["id"], name="Coffee", price=2500)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1},
                     {"menu_item_id": item2["id"], "quantity": 2}])
    assert r.status_code == 201, r.text
    order = r.json()
    # The restaurant changes the dosa price and delists the coffee.
    db = SessionLocal()
    try:
        db.query(MenuItem).filter_by(id=item["id"]).update({"price_paise": 11000})
        db.query(MenuItem).filter_by(id=item2["id"]).update({"is_available": False})
        db.commit()
    finally:
        db.close()
    r = client.get(f"/api/v1/orders/{order['id']}/reorder-preview",
                   headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["has_changes"] is True
    assert body["all_available"] is False
    lines = {ln["menu_item_id"]: ln for ln in body["lines"]}
    assert lines[item["id"]]["status"] == "changed"
    assert lines[item["id"]]["current_unit_price_paise"] == 11000
    assert any("Price changed" in c for c in lines[item["id"]]["changes"])
    assert lines[item2["id"]]["status"] == "unavailable"
    assert body["reorder_items"] == [{"menu_item_id": item["id"], "quantity": 1}]


# ---------- Item favourites / profile / admin ----------

def test_favourite_items_crud(client):
    owner, cust, rest = _setup(client, "fav-items")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    r = client.post("/api/v1/customers/me/favourite-items",
                    json={"menu_item_id": item["id"]},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get("/api/v1/customers/me/favourite-items",
                   headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200
    assert len(r.json()) == 1
    assert r.json()[0]["image_url"] is None or isinstance(r.json()[0]["image_url"], str)
    r = client.delete(f"/api/v1/customers/me/favourite-items/{item['id']}",
                      headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200
    r = client.get("/api/v1/customers/me/favourite-items",
                   headers=auth_headers(cust["access_token"]))
    assert r.json() == []


def test_profile_and_admin_customer_detail(client):
    owner, cust, rest = _setup(client, "profile")
    dev = _super(client, "profile")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}])
    assert r.status_code == 201, r.text
    r = client.patch("/api/v1/customers/me/profile",
                     json={"display_name": "Test Customer",
                           "dietary_preference": "veg"},
                     headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["display_name"] == "Test Customer"
    r = client.get("/api/v1/admin/customers",
                   headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    assert any(c["email"] == cust["user"]["email"] for c in r.json())
    uid = [c for c in r.json() if c["email"] == cust["user"]["email"]][0]["id"]
    r = client.get(f"/api/v1/admin/customers/{uid}",
                   headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["orders"]) == 1
    assert body["favourite_restaurants"] == []
    assert body["redemptions"] == []
    assert body["reviews"] == []
    assert body["complaints"] == []


def test_platform_promotion_coupon_and_growth_csv(client):
    owner, cust, rest = _setup(client, "promo-csv")
    dev = _super(client, "promo-csv")
    r = client.post("/api/v1/admin/promotions/coupon",
                    json={"code": "NAHIQ50", "discount_type": "flat",
                          "discount_value": 5000, "min_order_paise": 0},
                    headers=auth_headers(dev["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["funding_source"] == "nahiq_funded"
    r = client.get("/api/v1/admin/promotions",
                   headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    assert any(c["code"] == "NAHIQ50" for c in r.json()["platform_coupons"])
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}],
                    coupon_code="NAHIQ50")
    assert r.status_code == 201, r.text
    assert r.json()["discount_paise"] == 5000
    r = client.get(f"/api/v1/analytics/restaurant/{rest['id']}/growth",
                   headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["campaigns"]["total_redemptions"] == 1
    assert body["campaigns"]["orders_generated"] == 1
    assert body["campaigns"]["conversion_rate"] == 1.0
    assert body["repeat_rate"] == 0.0
    r = client.get(f"/api/v1/analytics/restaurant/{rest['id']}/export.csv",
                   headers=auth_headers(owner["access_token"]))
    assert r.status_code == 200, r.text
    assert "text/csv" in r.headers["content-type"]
    assert "nahiq_funded_paise" in r.text
    assert "5000" in r.text


def test_ready_notification_created_with_order_reference(client):
    """READY transition creates an order_ready notification carrying the
    order id, so the app can show the pickup counter + instructions."""
    owner, cust, rest = _setup(client, "ready-notif")
    item = add_menu_item(client, owner["access_token"], rest["id"], price=9000)
    slot = get_slot(client, rest["id"])
    r = _order_with(client, cust["access_token"], rest["id"], slot["id"],
                    [{"menu_item_id": item["id"], "quantity": 1}])
    assert r.status_code == 201, r.text
    order = r.json()
    for status in ("ACCEPTED", "PREPARING", "READY"):
        r = client.patch(f"/api/v1/orders/{order['id']}/status",
                         json={"status": status},
                         headers=auth_headers(owner["access_token"]))
        assert r.status_code == 200, r.text
    r = client.get("/api/v1/notifications/mine",
                   headers=auth_headers(cust["access_token"]))
    assert r.status_code == 200, r.text
    notes = [n for n in r.json() if n["type"] == "order_ready"]
    assert len(notes) == 1
    assert notes[0]["reference_id"] == order["id"]
    assert "ready" in notes[0]["title"].lower()


def test_restaurant_list_includes_min_price_and_sponsored_flag(client):
    owner, cust, rest = _setup(client, "min-price")
    dev = _super(client, "min-price")
    add_menu_item(client, owner["access_token"], rest["id"], name="Dosa", price=9000)
    add_menu_item(client, owner["access_token"], rest["id"], name="Idli", price=4000)
    # Public discovery only lists verified restaurants — approve it first.
    r = client.patch(f"/api/v1/admin/restaurants/{rest['id']}/verify",
                     json={"approved": True},
                     headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    r = client.get("/api/v1/restaurants")
    assert r.status_code == 200, r.text
    row = next(x for x in r.json() if x["id"] == rest["id"])
    assert row["min_price_paise"] == 4000
    assert "sponsored" in row


def test_live_ad_campaign_lookup_and_event_recording(client):
    """Public live-campaign lookup feeds the mobile app's real ad events."""
    owner, cust, rest = _setup(client, "ad-live")
    dev = _super(client, "ad-live")
    r = client.post("/api/v1/advertising/campaigns",
                    json={"restaurant_id": rest["id"], "package_code": "featured",
                          "demo_payment": True},
                    headers=auth_headers(owner["access_token"]))
    assert r.status_code == 201, r.text
    camp = r.json()
    assert camp["status"] == "pending_approval"
    r = client.get(f"/api/v1/advertising/restaurants/{rest['id']}/live")
    assert r.status_code == 200, r.text
    assert r.json()["campaign_id"] is None
    r = client.post(f"/api/v1/admin/ads/{camp['id']}/review",
                    json={"approved": True},
                    headers=auth_headers(dev["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "active"
    r = client.get(f"/api/v1/advertising/restaurants/{rest['id']}/live")
    assert r.json()["campaign_id"] == camp["id"]
    r = client.post("/api/v1/advertising/events",
                    json={"campaign_id": camp["id"], "event_type": "impression"},
                    headers=auth_headers(cust["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get(f"/api/v1/advertising/restaurants/{rest['id']}/live")
    assert r.json()["campaign_id"] == camp["id"]
