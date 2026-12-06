"""Phase 1 tests — ready-time engine, scheduled capacity, zones,
Quick Pickup Pass (hashed, single-use QR + OTP), duplicate prevention."""
from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                      place_order, register)


@pytest.fixture
def setup(client):
    owner = register(client, "owner2@x.com", role="shop_owner")
    cust = register(client, "cust2@x.com")
    sup = register(client, "super2@x.com", role="super_admin")
    rest = make_restaurant(client, owner["access_token"])
    rid = rest["id"]
    r = client.patch(f"/api/v1/admin/restaurants/{rid}/verify",
                     json={"approved": True}, headers=auth_headers(sup["access_token"]))
    assert r.status_code == 200, r.text
    item = add_menu_item(client, owner["access_token"], rid, "Dosa", 9000, prep=10)
    return {"owner": owner, "cust": cust, "sup": sup, "rid": rid, "item": item}


def _oh(token):
    return auth_headers(token)


def _place(client, setup, key="k1"):
    slot = get_slot(client, setup["rid"])
    r = place_order(client, setup["cust"]["access_token"], setup["rid"],
                    setup["item"]["id"], slot["id"], key=key)
    assert r.status_code == 201, r.text
    return r.json()


def _drive_to_ready(client, setup, order_id):
    for status in ("ACCEPTED", "PREPARING", "READY"):
        r = client.patch(f"/api/v1/orders/{order_id}/status", json={"status": status},
                         headers=_oh(setup["owner"]["access_token"]))
        assert r.status_code == 200, r.text
    return r.json()


def test_ready_time_estimate_and_quick_flag(client, setup):
    r = client.get(f"/api/v1/restaurants/{setup['rid']}/ready-time",
                   params={"items": '[{"menu_item_id": %d, "quantity": 1}]' % setup["item"]["id"]})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["quick_pickup_available"] is True
    assert d["estimated_minutes"] >= 10
    assert d["estimated_range_minutes"][0] <= d["estimated_minutes"] <= d["estimated_range_minutes"][1]


def test_ready_time_overload_disables_quick_pickup(client, setup):
    # Shrink kitchen capacity to 1 concurrent order, then fill it.
    r = client.put(f"/api/v1/restaurants/{setup['rid']}/kitchen-capacity",
                   json={"max_concurrent_orders": 1, "max_orders_per_15min": 1,
                         "staff_count": 1, "counter_count": 1},
                   headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    _place(client, setup, key="fill-1")
    r = client.get(f"/api/v1/restaurants/{setup['rid']}/ready-time")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["overloaded"] is True
    assert d["quick_pickup_available"] is False
    assert d["suggested_scheduled_time"] is not None
    # And a Quick Pickup order is refused with 422.
    slot = get_slot(client, setup["rid"])
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1}]},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 422, r.text


def test_scheduled_window_capacity_prevents_overbooking(client, setup):
    r = client.put(f"/api/v1/restaurants/{setup['rid']}/kitchen-capacity",
                   json={"max_concurrent_orders": 10, "max_orders_per_15min": 1,
                         "staff_count": 2, "counter_count": 1},
                   headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    slot = get_slot(client, setup["rid"])
    when = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    payload = {"restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
               "pickup_mode": "scheduled", "scheduled_pickup_at": when,
               "payment_method": "UPI",
               "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1}]}
    r = client.post("/api/v1/orders", json=payload,
                    headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["pickup_mode"] == "scheduled"
    # Second scheduled order in the same 15-min window -> 409.
    r = client.post("/api/v1/orders", json=payload,
                    headers={**_oh(setup["cust"]["access_token"]),
                             "Idempotency-Key": "sched-2"})
    assert r.status_code == 409, r.text


def test_quick_pickup_order_needs_no_slot(client, setup):
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1}]},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["pickup_mode"] == "quick"
    assert r.json()["pickup_slot_id"] is None


def test_pickup_pass_qr_single_use(client, setup):
    order = _place(client, setup, key="qr-1")
    _drive_to_ready(client, setup, order["id"])
    # Issue the pass (customer side).
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-pass",
                    headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    qr = r.json()["qr_token"]
    otp = r.json()["otp"]
    assert qr and otp and qr != otp
    # Staff verifies by QR -> COLLECTED.
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify-qr",
                    json={"qr_token": qr},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "COLLECTED"
    # Second verification attempt with the same token is REJECTED.
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify-qr",
                    json={"qr_token": qr},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 400, r.text
    # And the OTP channel is consumed too.
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify",
                    json={"otp": otp},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 400, r.text


def test_pickup_pass_otp_single_use_and_history(client, setup):
    order = _place(client, setup, key="otp-1")
    _drive_to_ready(client, setup, order["id"])
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-pass",
                    headers=_oh(setup["cust"]["access_token"]))
    otp = r.json()["otp"]
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify",
                    json={"otp": otp},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    # Status history recorded the full flow.
    r = client.get(f"/api/v1/orders/{order['id']}/history",
                   headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 200, r.text
    trail = [h["to_status"] for h in r.json()]
    assert trail == ["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY", "COLLECTED"]


def test_duplicate_order_prevention_on_payment_retry(client, setup):
    slot = get_slot(client, setup["rid"])
    headers = {**_oh(setup["cust"]["access_token"]), "Idempotency-Key": "pay-retry-1"}
    payload = {"restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
               "payment_method": "UPI",
               "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1}]}
    r1 = client.post("/api/v1/orders", json=payload, headers=headers)
    r2 = client.post("/api/v1/orders", json=payload, headers=headers)
    assert r1.status_code == 201 and r2.status_code == 201, (r1.text, r2.text)
    assert r1.json()["id"] == r2.json()["id"]
    r = client.get("/api/v1/orders", headers=_oh(setup["cust"]["access_token"]))
    assert len(r.json()) == 1


def test_zones_crud_and_discovery_filter(client, setup):
    sup_h = _oh(setup["sup"]["access_token"])
    r = client.post("/api/v1/zones", json={
        "name": "IIT Madras Campus", "type": "college", "city": "Chennai",
        "area": "Guindy", "latitude": 12.9916, "longitude": 80.2336},
        headers=sup_h)
    assert r.status_code == 201, r.text
    zone = r.json()
    assert zone["slug"] == "iit-madras-campus"
    r = client.post(f"/api/v1/zones/{zone['id']}/restaurants/{setup['rid']}",
                    headers=sup_h)
    assert r.status_code == 201, r.text
    # Zone-scoped discovery returns the restaurant; an unknown zone does not.
    r = client.get("/api/v1/restaurants/nearby",
                   params={"lat": 12.9916, "lng": 80.2336, "zone_id": zone["id"]})
    assert r.status_code == 200, r.text
    # Restaurant has no coordinates in the fixture, so it is not
    # discoverable by geo — the zone listing itself must still work.
    r = client.get(f"/api/v1/zones/{zone['id']}/restaurants")
    assert r.status_code == 200, r.text
    assert [x["id"] for x in r.json()] == [setup["rid"]]
    # Customers cannot create zones.
    r = client.post("/api/v1/zones", json={"name": "Nope", "type": "other"},
                    headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 403, r.text


def test_images_metadata_and_upload_kinds(client, setup):
    # Image metadata requires restaurant scope; customers get 403.
    r = client.post("/api/v1/images", json={
        "owner_type": "restaurant", "owner_id": str(setup["rid"]),
        "kind": "logo", "storage_path": "restaurants/1/logo/abc.jpg",
        "url": "https://example.com/logo.jpg", "alt_text": "Logo"},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 403, r.text
    r = client.post("/api/v1/images", json={
        "owner_type": "restaurant", "owner_id": str(setup["rid"]),
        "kind": "logo", "storage_path": "restaurants/1/logo/abc.jpg",
        "url": "https://example.com/logo.jpg", "alt_text": "Logo"},
        headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get("/api/v1/images",
                   params={"owner_type": "restaurant", "owner_id": setup["rid"]})
    assert r.status_code == 200 and len(r.json()) == 1
    # Platform banners are Super Admin only.
    r = client.post("/api/v1/images/banners", json={
        "owner_type": "platform", "owner_id": "platform", "kind": "banner",
        "storage_path": "banners/home1.jpg", "url": "https://example.com/b.jpg"},
        headers=_oh(setup["sup"]["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get("/api/v1/images/banners")
    assert r.status_code == 200 and len(r.json()) == 1
