"""Rejection with reason; invalid transitions -> 422."""
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                            place_order, register)


def test_reject_and_invalid_transitions(client):
    owner = register(client, "owner-rej@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-rej@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], "Reject Kitchen")
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"], date="2030-01-02")
    oh = auth_headers(owner["access_token"])

    # Invalid: PENDING_ACCEPTANCE -> READY.
    r = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    order = r.json()
    resp = client.patch(f"/api/v1/orders/{order['id']}/status", json={"status": "READY"}, headers=oh)
    assert resp.status_code == 422, resp.text

    # Reject with reason; capacity released.
    resp = client.patch(f"/api/v1/orders/{order['id']}/status",
                        json={"status": "REJECTED", "reason": "Out of stock"}, headers=oh)
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "REJECTED"
    assert resp.json()["rejection_reason"] == "Out of stock"
    slots = client.get(f"/api/v1/pickup/slots?restaurant_id={rest['id']}&date=2030-01-02").json()
    assert slots[0]["reserved_count"] == 0

    # Terminal: REJECTED -> ACCEPTED is invalid.
    resp = client.patch(f"/api/v1/orders/{order['id']}/status", json={"status": "ACCEPTED"}, headers=oh)
    assert resp.status_code == 422

    # Invalid: ACCEPTED -> READY (must go via PREPARING).
    r = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"])
    order2 = r.json()
    client.patch(f"/api/v1/orders/{order2['id']}/status", json={"status": "ACCEPTED"}, headers=oh)
    resp = client.patch(f"/api/v1/orders/{order2['id']}/status", json={"status": "READY"}, headers=oh)
    assert resp.status_code == 422
