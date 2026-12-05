"""Phase 1 compliance: FSSAI guard, approval role matrix, uploads, job."""
from datetime import date

from app.core.database import SessionLocal
from app.models import Restaurant
from tests.conftest import (add_menu_item, auth_headers, get_slot, make_city,
                            make_restaurant, make_staff, map_kam, place_order,
                            register)

VALID_FSSAI = {"fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31", "terms_accepted": True}


def _login(client, email, password="pass1234"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


def _expire(rid):
    db = SessionLocal()
    try:
        r = db.get(Restaurant, rid)
        r.fssai_valid_until = date(2020, 1, 1)
        db.commit()
    finally:
        db.close()


def _verify(rid):
    db = SessionLocal()
    try:
        r = db.get(Restaurant, rid)
        r.is_verified = True
        r.verification_status = "approved"
        db.commit()
    finally:
        db.close()


def _setup(client):
    dev = register(client, "dev-comp@nahiq-test.com", role="super_admin")
    dt = dev["access_token"]
    chennai = make_city(client, dt, "Chennai")
    coimbatore = make_city(client, dt, "Coimbatore")
    mgr = make_staff(client, dt, "mgr-comp@nahiq-test.com", "city_manager", chennai["id"])
    kam = make_staff(client, dt, "kam-comp@nahiq-test.com", "key_account_manager")
    owner = register(client, "owner-comp@nahiq-test.com", role="shop_owner")
    owner_b = register(client, "owner-comp-b@nahiq-test.com", role="shop_owner")
    cust = register(client, "cust-comp@nahiq-test.com")
    return {"dev": dev, "mgr": mgr, "kam": kam, "owner": owner, "owner_b": owner_b,
            "cust": cust, "chennai": chennai, "coimbatore": coimbatore}


def test_fssai_regex_and_required(client):
    s = _setup(client)
    h = auth_headers(s["owner"]["access_token"])
    # Bad licence number -> 422.
    r = client.post("/api/v1/restaurants", json={
        "name": "Bad FSSAI", "city": "Chennai",
        "fssai_license_number": "12345", "fssai_valid_until": "2027-12-31"}, headers=h)
    assert r.status_code == 422, r.text
    # Missing expiry -> 422.
    r = client.post("/api/v1/restaurants", json={
        "name": "No Expiry", "city": "Chennai",
        "fssai_license_number": "10012043001234"}, headers=h)
    assert r.status_code == 422, r.text
    # Missing licence number -> 422.
    r = client.post("/api/v1/restaurants", json={
        "name": "No Licence", "city": "Chennai", "fssai_valid_until": "2027-12-31"}, headers=h)
    assert r.status_code == 422, r.text


def test_shop_owner_creates_pending(client):
    s = _setup(client)
    rest = make_restaurant(client, s["owner"]["access_token"], "Pending Kitchen")
    assert rest["is_verified"] is False
    assert rest["verification_status"] == "pending"
    # Pending restaurant is hidden from public discovery + detail.
    assert all(x["id"] != rest["id"] for x in client.get("/api/v1/restaurants").json())
    assert client.get(f"/api/v1/restaurants/{rest['id']}").status_code == 404


def test_city_manager_onboards_only_own_city(client):
    s = _setup(client)
    mgr = _login(client, "mgr-comp@nahiq-test.com")
    mh = auth_headers(mgr["access_token"])
    r = client.post("/api/v1/restaurants", json={
        "name": "Mgr Chennai", "city": "Chennai", **VALID_FSSAI}, headers=mh)
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/restaurants", json={
        "name": "Mgr Coimbatore", "city": "Coimbatore", **VALID_FSSAI}, headers=mh)
    assert r.status_code == 403, r.text


def test_verify_role_matrix(client):
    s = _setup(client)
    dt = s["dev"]["access_token"]
    rest_c = make_restaurant(client, s["owner"]["access_token"], "Verify Chennai")
    rest_b = make_restaurant(client, s["owner_b"]["access_token"], "Verify Coimbatore",
                             city="Coimbatore")
    kam = _login(client, "kam-comp@nahiq-test.com")
    kh = auth_headers(kam["access_token"])
    # KAM blocked on unmapped restaurant.
    assert client.patch(f"/api/v1/admin/restaurants/{rest_c['id']}/verify",
                        json={"approved": True}, headers=kh).status_code == 403
    # KAM mapped to a restaurant they did NOT onboard may verify it.
    map_kam(client, dt, s["kam"]["id"], rest_c["id"])
    r = client.patch(f"/api/v1/admin/restaurants/{rest_c['id']}/verify",
                     json={"approved": True}, headers=kh)
    assert r.status_code == 200, r.text
    assert r.json()["verification_status"] == "approved"
    assert r.json()["is_verified"] is True
    assert r.json()["verified_by"] == s["kam"]["id"]
    # City manager blocked outside their city, allowed inside it.
    mgr = _login(client, "mgr-comp@nahiq-test.com")
    mh = auth_headers(mgr["access_token"])
    assert client.patch(f"/api/v1/admin/restaurants/{rest_b['id']}/verify",
                        json={"approved": True}, headers=mh).status_code == 403
    rest_c2 = make_restaurant(client, s["owner"]["access_token"], "Verify Chennai 2")
    r = client.patch(f"/api/v1/admin/restaurants/{rest_c2['id']}/verify",
                     json={"approved": False, "rejection_reason": "FSSAI document unclear"},
                     headers=mh)
    assert r.status_code == 200, r.text
    assert r.json()["verification_status"] == "rejected"
    assert r.json()["rejection_reason"] == "FSSAI document unclear"
    assert r.json()["is_verified"] is False
    # Audit log recorded the decisions.
    logs = client.get("/api/v1/admin/audit-logs",
                      headers=auth_headers(dt)).json()
    assert any(x["action"] == "restaurant.verify" for x in logs)


def test_kam_cannot_verify_own_onboarding(client):
    s = _setup(client)
    kam = _login(client, "kam-comp@nahiq-test.com")
    kh = auth_headers(kam["access_token"])
    r = client.post("/api/v1/restaurants", json={
        "name": "KAM Own Kitchen", "city": "Chennai", **VALID_FSSAI}, headers=kh)
    assert r.status_code == 201, r.text
    assert client.patch(f"/api/v1/admin/restaurants/{r.json()['id']}/verify",
                        json={"approved": True}, headers=kh).status_code == 403


def test_fssai_expiry_excluded_from_discovery_and_orders(client):
    s = _setup(client)
    rest = make_restaurant(client, s["owner"]["access_token"], "Expiring Kitchen")
    _verify(rest["id"])
    assert any(x["id"] == rest["id"] for x in client.get("/api/v1/restaurants").json())
    assert client.get(f"/api/v1/restaurants/{rest['id']}").status_code == 200
    _expire(rest["id"])
    assert all(x["id"] != rest["id"] for x in client.get("/api/v1/restaurants").json())
    assert client.get(f"/api/v1/restaurants/{rest['id']}").status_code == 404
    # Pickup slots rejected.
    assert client.get(f"/api/v1/pickup/slots?restaurant_id={rest['id']}&date=2030-01-01").status_code == 422
    # Order creation rejected (422, clear message) even with a valid slot id.
    item = add_menu_item(client, s["owner"]["access_token"], rest["id"])
    r = place_order(client, s["cust"]["access_token"], rest["id"], item["id"], 99999)
    assert r.status_code == 422, r.text
    assert "FSSAI" in r.text


def test_fssai_expiry_job_suspends_and_lists_expiring(client):
    from app.core.database import SessionLocal as SL
    from app.jobs.fssai_expiry import expiring_soon, suspend_expired
    s = _setup(client)
    rest = make_restaurant(client, s["owner"]["access_token"], "Job Kitchen")
    _verify(rest["id"])
    db = SL()
    try:
        assert rest["id"] in [r.id for r in expiring_soon(db, 30, today=date(2027, 12, 1))]
        _expire(rest["id"])
        suspended = suspend_expired(db, today=date(2026, 12, 5))
        assert rest["id"] in [r.id for r in suspended]
        r = db.get(Restaurant, rest["id"])
        assert r.is_active is False
        assert r.verification_status == "suspended_fssai_expired"
    finally:
        db.close()


def test_fssai_renewal_goes_back_to_pending(client):
    s = _setup(client)
    rest = make_restaurant(client, s["owner"]["access_token"], "Renew Kitchen")
    _verify(rest["id"])
    _expire(rest["id"])
    h = auth_headers(s["owner"]["access_token"])
    r = client.patch(f"/api/v1/restaurants/{rest['id']}/fssai", json={
        "fssai_valid_until": "2028-06-30",
        "fssai_document_url": "https://example.com/fssai.pdf"}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["verification_status"] == "pending"
    assert r.json()["is_verified"] is False
    # Still hidden until staff re-approve.
    assert client.get(f"/api/v1/restaurants/{rest['id']}").status_code == 404
    # Another owner cannot renew it.
    other = auth_headers(s["owner_b"]["access_token"])
    assert client.patch(f"/api/v1/restaurants/{rest['id']}/fssai", json={
        "fssai_valid_until": "2028-06-30"}, headers=other).status_code == 403


def test_uploads_sign_unconfigured_and_validation(client):
    s = _setup(client)
    rest = make_restaurant(client, s["owner"]["access_token"], "Upload Kitchen")
    h = auth_headers(s["owner"]["access_token"])
    # No SUPABASE_URL / service key in tests -> 503, never a crash/leak.
    r = client.post("/api/v1/uploads/sign", json={
        "restaurant_id": rest["id"], "kind": "logo", "filename": "logo.png",
        "content_type": "image/png", "size_bytes": 1024}, headers=h)
    assert r.status_code == 503, r.text
    assert "service" not in r.text.lower() or "key" not in r.text
    # Oversize -> 400; wrong MIME for FSSAI -> 400; customer -> 403.
    r = client.post("/api/v1/uploads/sign", json={
        "restaurant_id": rest["id"], "kind": "logo", "filename": "x.png",
        "content_type": "image/png", "size_bytes": 6 * 1024 * 1024}, headers=h)
    assert r.status_code == 400, r.text
    r = client.post("/api/v1/uploads/sign", json={
        "restaurant_id": rest["id"], "kind": "fssai", "filename": "x.png",
        "content_type": "image/png", "size_bytes": 1024}, headers=h)
    assert r.status_code == 400, r.text
    ch = auth_headers(s["cust"]["access_token"])
    r = client.post("/api/v1/uploads/sign", json={
        "restaurant_id": rest["id"], "kind": "logo", "filename": "x.png",
        "content_type": "image/png", "size_bytes": 1024}, headers=ch)
    assert r.status_code == 403, r.text


def test_admin_restaurants_filters_and_analytics(client):
    s = _setup(client)
    dt = s["dev"]["access_token"]
    rest = make_restaurant(client, s["owner"]["access_token"], "Filter Kitchen")
    dh = auth_headers(dt)
    r = client.get("/api/v1/admin/restaurants?verification_status=pending", headers=dh)
    assert r.status_code == 200, r.text
    assert any(x["id"] == rest["id"] for x in r.json())
    r = client.get("/api/v1/admin/restaurants?verification_status=approved", headers=dh)
    assert all(x["id"] != rest["id"] for x in r.json())
    r = client.get("/api/v1/admin/restaurants?fssai_status=valid", headers=dh)
    assert any(x["id"] == rest["id"] for x in r.json())
    # Analytics overview: new keys present, scoped.
    r = client.get("/api/v1/analytics/overview", headers=dh)
    assert r.status_code == 200, r.text
    data = r.json()
    for key in ("by_restaurant", "by_area", "by_city", "daily_series"):
        assert key in data, key
    assert any(x["name"] == "Filter Kitchen" for x in data["by_restaurant"])
    row = next(x for x in data["by_restaurant"] if x["name"] == "Filter Kitchen")
    assert row["completion_rate"] == 0.0 and row["repeat_customers"] == 0
    # Date filter + city filter accepted.
    r = client.get("/api/v1/analytics/overview?start_date=2026-01-01&end_date=2026-12-31",
                   headers=dh)
    assert r.status_code == 200, r.text
    assert r.json()["daily_series"]
    r = client.get("/api/v1/analytics/overview?start_date=2026-13-01", headers=dh)
    assert r.status_code == 400
