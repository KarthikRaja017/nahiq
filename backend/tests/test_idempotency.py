"""Idempotency: same Idempotency-Key twice -> one order, second returns original."""
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                            place_order, register)


def test_idempotency(client):
    owner = register(client, "owner-idem@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-idem@nahiq-test.com")
    rest = make_restaurant(client, owner["access_token"], "Idem Kitchen")
    item = add_menu_item(client, owner["access_token"], rest["id"])
    slot = get_slot(client, rest["id"], date="2030-01-03")

    r1 = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"], key="idem-key-1")
    assert r1.status_code == 201, r1.text
    r2 = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"], key="idem-key-1")
    assert r2.status_code == 201, r2.text
    assert r2.json()["id"] == r1.json()["id"]

    # Only one order exists for this customer; slot reserved only once.
    mine = client.get("/api/v1/orders?mine=true", headers=auth_headers(cust["access_token"])).json()
    assert len([o for o in mine if o["idempotency_key"] == "idem-key-1"]) == 1
    slots = client.get(f"/api/v1/pickup/slots?restaurant_id={rest['id']}&date=2030-01-03").json()
    assert slots[0]["reserved_count"] == 1

    # A different key creates a second order.
    r3 = place_order(client, cust["access_token"], rest["id"], item["id"], slot["id"], key="idem-key-2")
    assert r3.status_code == 201
    assert r3.json()["id"] != r1.json()["id"]
