"""Role model (clarified 2026-12-05): super_admin / city_manager /
key_account_manager / shop_owner / customer — scope enforced server-side.

Setup: Chennai + Coimbatore cities, a Chennai city manager, a KAM mapped to
the Chennai restaurant only, two shop owners (Chennai + Coimbatore), a
customer, and a super admin (bootstrapped — first super_admin may register).
"""
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_city,
                            make_restaurant, make_staff, map_kam, place_order,
                            register)


def _setup(client):
    dev = register(client, "dev-roles@nahiq-test.com", role="super_admin")
    dt = dev["access_token"]
    chennai = make_city(client, dt, "Chennai")
    coimbatore = make_city(client, dt, "Coimbatore")
    mgr = make_staff(client, dt, "mgr-chennai@nahiq-test.com", "city_manager", chennai["id"])
    kam = make_staff(client, dt, "kam-chennai@nahiq-test.com", "key_account_manager")
    owner_c = register(client, "owner-chennai@nahiq-test.com", role="shop_owner")
    owner_b = register(client, "owner-cbe@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-roles@nahiq-test.com")
    rest_c = make_restaurant(client, owner_c["access_token"], "Chennai Kitchen")
    rest_b = make_restaurant(client, owner_b["access_token"], "Coimbatore Kitchen",
                             city="Coimbatore")
    map_kam(client, dt, kam["id"], rest_c["id"])
    return {"dev": dev, "mgr": mgr, "kam": kam, "owner_c": owner_c, "owner_b": owner_b,
            "cust": cust, "rest_c": rest_c, "rest_b": rest_b,
            "chennai": chennai, "coimbatore": coimbatore}


def _login(client, email, password="pass1234"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


def test_public_register_cannot_self_promote(client):
    # Staff roles cannot self-register.
    for role in ("city_manager", "key_account_manager"):
        r = client.post("/api/v1/auth/register", json={
            "email": f"try-{role}@nahiq-test.com", "password": "pass1234", "role": role, "terms_accepted": True})
        assert r.status_code == 403, (role, r.text)
    # A second super_admin cannot self-register once one exists.
    register(client, "dev2-roles@nahiq-test.com", role="super_admin")
    r = client.post("/api/v1/auth/register", json={
        "email": "dev3-roles@nahiq-test.com", "password": "pass1234", "role": "super_admin", "terms_accepted": True})
    assert r.status_code == 403, r.text


def test_staff_creation_is_super_admin_only(client):
    s = _setup(client)
    dt = s["dev"]["access_token"]
    # City manager cannot create staff; KAM cannot create staff.
    mgr = _login(client, "mgr-chennai@nahiq-test.com")
    kam = _login(client, "kam-chennai@nahiq-test.com")
    for tok in (mgr["access_token"], kam["access_token"]):
        r = client.post("/api/v1/admin/staff", json={
            "email": "nope@nahiq-test.com", "password": "pass1234",
            "role": "city_manager", "city_id": s["chennai"]["id"]},
            headers=auth_headers(tok))
        assert r.status_code == 403, r.text
    # City manager needs a city; super admin enforces it.
    r = client.post("/api/v1/admin/staff", json={
        "email": "mgr-nocity@nahiq-test.com", "password": "pass1234",
        "role": "city_manager"}, headers=auth_headers(dt))
    assert r.status_code == 400, r.text
    # Cities are super-admin only too.
    r = client.post("/api/v1/admin/cities", json={"name": "Madurai"},
                    headers=auth_headers(mgr["access_token"]))
    assert r.status_code == 403, r.text


def test_kam_sees_only_mapped_restaurants(client):
    s = _setup(client)
    kam = _login(client, "kam-chennai@nahiq-test.com")
    kh = auth_headers(kam["access_token"])
    # Mapped restaurant: visible in my-restaurants, orders list, analytics.
    mine = client.get("/api/v1/admin/my-restaurants", headers=kh).json()
    assert [r["id"] for r in mine] == [s["rest_c"]["id"]]
    assert client.get(f"/api/v1/analytics/restaurant/{s['rest_c']['id']}", headers=kh).status_code == 200
    # Unmapped restaurant: 403 everywhere scoped.
    assert client.get(f"/api/v1/orders?restaurant_id={s['rest_b']['id']}", headers=kh).status_code == 403
    assert client.get(f"/api/v1/analytics/restaurant/{s['rest_b']['id']}", headers=kh).status_code == 403
    assert client.post(f"/api/v1/restaurants/{s['rest_b']['id']}/menu-items",
                       json={"name": "X", "price_paise": 100}, headers=kh).status_code == 403
    # KAM cannot manage mappings or read the audit log.
    assert client.post("/api/v1/admin/kam-mappings",
                       json={"kam_user_id": kam["user"]["id"], "restaurant_id": s["rest_b"]["id"]},
                       headers=kh).status_code == 403
    assert client.get("/api/v1/admin/audit-logs", headers=kh).status_code == 403


def test_kam_onboards_restaurant_and_it_maps_to_them(client):
    s = _setup(client)
    kam = _login(client, "kam-chennai@nahiq-test.com")
    kh = auth_headers(kam["access_token"])
    r = client.post("/api/v1/restaurants", json={
        "name": "KAM Onboarded Kitchen", "city": "Chennai", "area": "Adyar",
        "cuisine_type": "North Indian", "default_slot_capacity": 10,
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31", "terms_accepted": True}, headers=kh)
    assert r.status_code == 201, r.text
    new_id = r.json()["id"]
    mine = client.get("/api/v1/admin/my-restaurants", headers=kh).json()
    assert new_id in [x["id"] for x in mine]
    # ...but the KAM cannot verify their own onboarding (approval is separate).
    assert client.patch(f"/api/v1/admin/restaurants/{new_id}/verify",
                        json={"approved": True}, headers=kh).status_code == 403


def test_city_manager_scope(client):
    s = _setup(client)
    mgr = _login(client, "mgr-chennai@nahiq-test.com")
    mh = auth_headers(mgr["access_token"])
    # Sees the Chennai restaurant, not the Coimbatore one.
    mine = client.get("/api/v1/admin/my-restaurants", headers=mh).json()
    assert [r["id"] for r in mine] == [s["rest_c"]["id"]]
    # Can verify inside their city, not outside it.
    assert client.patch(f"/api/v1/admin/restaurants/{s['rest_c']['id']}/verify",
                        json={"approved": True}, headers=mh).status_code == 200
    assert client.patch(f"/api/v1/admin/restaurants/{s['rest_b']['id']}/verify",
                        json={"approved": True}, headers=mh).status_code == 403
    # City manager CAN onboard in their own city (Phase 1 blueprint):
    # 201, pending verification — but 403 outside their city.
    r = client.post("/api/v1/restaurants", json={
        "name": "Manager Kitchen", "city": "Chennai", "area": "Adyar",
        "cuisine_type": "North Indian",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31", "terms_accepted": True}, headers=mh)
    assert r.status_code == 201, r.text
    assert r.json()["verification_status"] == "pending"
    assert r.json()["is_verified"] is False
    r = client.post("/api/v1/restaurants", json={
        "name": "Manager Coimbatore Kitchen", "city": "Coimbatore", "area": "RS Puram",
        "cuisine_type": "North Indian",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31", "terms_accepted": True}, headers=mh)
    assert r.status_code == 403, r.text
    # Overview is city-scoped: 1 restaurant, not 2 (the manager's own
    # Chennai onboarding above happens after the overview check in the
    # original flow — re-check it now counts 2 Chennai restaurants).
    ov = client.get("/api/v1/admin/overview", headers=mh).json()
    assert ov["restaurants"] == 2
    assert ov["scope"]["city_name"] == "Chennai"


def test_shop_owner_sees_only_own_restaurant(client):
    s = _setup(client)
    item = add_menu_item(client, s["owner_c"]["access_token"], s["rest_c"]["id"])
    slot = get_slot(client, s["rest_c"]["id"], date="2030-01-06")
    order = place_order(client, s["cust"]["access_token"], s["rest_c"]["id"],
                        item["id"], slot["id"]).json()
    other = _login(client, "owner-cbe@nahiq-test.com")
    oh = auth_headers(other["access_token"])
    assert client.get(f"/api/v1/orders/{order['id']}", headers=oh).status_code == 403
    assert client.get(f"/api/v1/analytics/restaurant/{s['rest_c']['id']}", headers=oh).status_code == 403
    # Shop owners are not admin-app users at all.
    assert client.get("/api/v1/admin/overview", headers=oh).status_code == 403
    assert client.get("/api/v1/admin/my-restaurants", headers=oh).status_code == 403


def test_customer_cannot_access_admin(client):
    s = _setup(client)
    ch = auth_headers(s["cust"]["access_token"])
    for path in ("/admin/overview", "/admin/audit-logs", "/admin/staff",
                 "/admin/cities", "/admin/my-restaurants", "/analytics/overview"):
        assert client.get(f"/api/v1{path}", headers=ch).status_code == 403, path
    # ...and cannot verify or create restaurants for others.
    assert client.post("/api/v1/restaurants", json={
        "name": "Customer Kitchen", "city": "Chennai",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31", "terms_accepted": True}, headers=ch).status_code == 403


def test_super_admin_can_do_all(client):
    s = _setup(client)
    dh = auth_headers(s["dev"]["access_token"])
    assert client.get("/api/v1/admin/overview", headers=dh).status_code == 200
    assert client.get("/api/v1/admin/audit-logs", headers=dh).status_code == 200
    assert client.get("/api/v1/admin/staff", headers=dh).status_code == 200
    assert client.get("/api/v1/admin/cities", headers=dh).status_code == 200
    ov = client.get("/api/v1/admin/overview", headers=dh).json()
    assert ov["restaurants"] == 2  # both cities
    # Super admin can map the KAM to the second restaurant, then the KAM sees it.
    map_kam(client, s["dev"]["access_token"], s["kam"]["id"], s["rest_b"]["id"])
    kam = _login(client, "kam-chennai@nahiq-test.com")
    mine = client.get("/api/v1/admin/my-restaurants",
                      headers=auth_headers(kam["access_token"])).json()
    assert sorted(r["id"] for r in mine) == sorted([s["rest_c"]["id"], s["rest_b"]["id"]])


def test_kam_order_access_follows_mapping(client):
    s = _setup(client)
    item = add_menu_item(client, s["owner_c"]["access_token"], s["rest_c"]["id"])
    slot = get_slot(client, s["rest_c"]["id"], date="2030-01-07")
    order = place_order(client, s["cust"]["access_token"], s["rest_c"]["id"],
                        item["id"], slot["id"]).json()
    kam = _login(client, "kam-chennai@nahiq-test.com")
    kh = auth_headers(kam["access_token"])
    # Mapped restaurant's order: readable and actionable.
    assert client.get(f"/api/v1/orders/{order['id']}", headers=kh).status_code == 200
    assert client.patch(f"/api/v1/orders/{order['id']}/status",
                        json={"status": "ACCEPTED"}, headers=kh).status_code == 200
    # The same order is invisible to the Coimbatore shop owner (covered in
    # test_shop_owner_sees_only_own_restaurant) and to the customer who did
    # not place it.
    other_cust = register(client, "cust-other-roles@nahiq-test.com")
    assert client.get(f"/api/v1/orders/{order['id']}",
                      headers=auth_headers(other_cust["access_token"])).status_code == 403
