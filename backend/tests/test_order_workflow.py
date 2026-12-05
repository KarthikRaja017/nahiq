"""Happy path: place -> accept -> preparing -> ready -> collect with OTP."""
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                            place_order, register)


def test_full_order_workflow(client):
    owner = register(client, "owner-flow@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-flow@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"])
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"])
    assert slot["remaining"] == slot["capacity"]

    r = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["status"] == "PENDING_ACCEPTANCE"
    # Server recomputes totals: 9000 + 5% GST = 9450.
    assert order["subtotal_paise"] == 9000
    assert order["gst_paise"] == 450
    assert order["total_paise"] == 9450
    assert order["items"][0]["item_name"] == "Dosa"
    assert order["items"][0]["unit_price_paise"] == 9000

    # Capacity is now reserved.
    slots = client.get(f"/api/v1/pickup/slots?restaurant_id={rest['id']}&date=2030-01-01").json()
    assert slots[0]["reserved_count"] == 1

    oh = auth_headers(owner["access_token"])
    for status in ("ACCEPTED", "PREPARING", "READY"):
        r = client.patch(f"/api/v1/orders/{order['id']}/status", json={"status": status}, headers=oh)
        assert r.status_code == 200, r.text
        assert r.json()["status"] == status

    # COLLECTED via PATCH is forbidden — pickup verification only.
    r = client.patch(f"/api/v1/orders/{order['id']}/status", json={"status": "COLLECTED"}, headers=oh)
    assert r.status_code == 422

    # Wrong OTP fails; the real OTP (from the order detail, demo) collects it.
    detail = client.get(f"/api/v1/orders/{order['id']}", headers=auth_headers(cust["access_token"])).json()
    otp = detail["pickup_otp"]
    assert otp and len(otp) == 6
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify", json={"otp": "000000"},
                    headers=oh)
    assert r.status_code == 400
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify", json={"otp": otp}, headers=oh)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "COLLECTED"
    # OTP is single-use.
    r = client.post(f"/api/v1/orders/{order['id']}/pickup-verify", json={"otp": otp}, headers=oh)
    assert r.status_code == 400
