"""Permissions: restaurant A users cannot touch restaurant B; customers cannot verify."""
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                            place_order, register)


def test_permissions(client):
    owner_a = register(client, "owner-a@nahiq-test.com", role="shop_owner")
    owner_b = register(client, "owner-b@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-perm@nahiq-test.com")
    rest_a = make_restaurant(client, owner_a["access_token"], "Kitchen A")
    rest_b = make_restaurant(client, owner_b["access_token"], "Kitchen B")
    item_a = add_menu_item(client, owner_a["access_token"], rest_a["id"])
    slot_a = get_slot(client, rest_a["id"], date="2030-01-05")
    order = place_order(client, cust["access_token"], rest_a["id"], item_a["id"], slot_a["id"]).json()

    # Restaurant B owner cannot read or update restaurant A's order.
    bh = auth_headers(owner_b["access_token"])
    assert client.get(f"/api/v1/orders/{order['id']}", headers=bh).status_code == 403
    assert client.patch(f"/api/v1/orders/{order['id']}/status", json={"status": "ACCEPTED"},
                        headers=bh).status_code == 403
    # ...nor list A's orders, add menu items, or see A's analytics.
    assert client.get(f"/api/v1/orders?restaurant_id={rest_a['id']}", headers=bh).status_code == 403
    assert client.post(f"/api/v1/restaurants/{rest_a['id']}/menu-items",
                       json={"name": "X", "price_paise": 100}, headers=bh).status_code == 403
    assert client.get(f"/api/v1/analytics/restaurant/{rest_a['id']}", headers=bh).status_code == 403
    # Restaurant A owner can read its own order.
    assert client.get(f"/api/v1/orders/{order['id']}",
                      headers=auth_headers(owner_a["access_token"])).status_code == 200

    # Customer cannot verify restaurants (403) and cannot read another customer's order.
    ch = auth_headers(cust["access_token"])
    assert client.patch(f"/api/v1/admin/restaurants/{rest_a['id']}/verify",
                        json={"approved": True}, headers=ch).status_code == 403
    other = register(client, "cust-perm2@nahiq-test.com")
    assert client.get(f"/api/v1/orders/{order['id']}",
                      headers=auth_headers(other["access_token"])).status_code == 403
    # Admin can verify and read everything.
    admin = register(client, "admin-perm@nahiq-test.com", role="super_admin")
    ah = auth_headers(admin["access_token"])
    assert client.patch(f"/api/v1/admin/restaurants/{rest_a['id']}/verify",
                        json={"approved": True}, headers=ah).status_code == 200
    assert client.get(f"/api/v1/orders/{order['id']}", headers=ah).status_code == 200
