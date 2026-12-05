"""Overbooking: slot capacity 2, third order -> 409; cancellation releases capacity."""
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                            place_order, register)


def test_overbooking_and_release(client):
    owner = register(client, "owner-over@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-over@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], "Small Kitchen")
    # Shrink capacity to 2 via a fresh slot set on a new date.
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"], date="2030-01-04")
    # Reduce this slot's capacity to 2 directly through a second restaurant
    # with default_slot_capacity=2 (cleaner than reaching into the DB).
    rest2 = client.post("/api/v1/restaurants", json={
        "name": "Tiny Kitchen", "city": "Chennai", "cuisine_type": "South Indian",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31",
        "default_slot_capacity": 2, "terms_accepted": True}, headers=auth_headers(owner["access_token"])).json()
    slot2 = get_slot(client, rest2["id"], date="2030-01-04")
    assert slot2["capacity"] == 2

    r1 = place_order(client, cust["access_token"], rest2["id"], item["id"], slot2["id"], key="over-1")
    # item belongs to rest, not rest2 -> use an item of rest2 instead.
    assert r1.status_code == 400  # cross-restaurant item correctly rejected
    item2 = add_menu_item(client, owner["access_token"], rest2["id"], name="Idli", price=4000)
    r1 = place_order(client, cust["access_token"], rest2["id"], item2["id"], slot2["id"], key="over-1")
    assert r1.status_code == 201, r1.text
    r2 = place_order(client, cust["access_token"], rest2["id"], item2["id"], slot2["id"], key="over-2")
    assert r2.status_code == 201, r2.text
    r3 = place_order(client, cust["access_token"], rest2["id"], item2["id"], slot2["id"], key="over-3")
    assert r3.status_code == 409, r3.text

    # Cancelling one order releases capacity; a new order then succeeds.
    oh = auth_headers(owner["access_token"])
    resp = client.patch(f"/api/v1/orders/{r1.json()['id']}/status",
                        json={"status": "CANCELLED", "reason": "customer asked"}, headers=oh)
    assert resp.status_code == 200, resp.text
    r4 = place_order(client, cust["access_token"], rest2["id"], item2["id"], slot2["id"], key="over-4")
    assert r4.status_code == 201, r4.text
