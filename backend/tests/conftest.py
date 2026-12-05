"""Test setup: isolated SQLite DB, fresh tables per test module."""
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

_db_fd, _db_path = tempfile.mkstemp(suffix=".db")
os.close(_db_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_db_path}"
os.environ["ENVIRONMENT"] = "development"
os.environ["OTP_DEMO_MODE"] = "true"
os.environ["JWT_SECRET"] = "test-secret"

from app.core.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="function", autouse=True)
def _fresh_schema():
    # Fresh tables per test (function scope) so role/scope tests that create
    # cities, staff and restaurants never leak state into each other.
    from app.core.database import SessionLocal
    from app.services.seed_service import ensure_plans

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_plans(db)
        db.commit()
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def register(client, email, password="pass1234", role="customer", phone=None):
    r = client.post("/api/v1/auth/register", json={
        "email": email, "password": password, "role": role,
        "phone": phone or f"+91999{abs(hash(email)) % 900000 + 100000}",
        "full_name": email.split("@")[0], "terms_accepted": True})
    assert r.status_code == 200, r.text
    return r.json()


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def make_restaurant(client, owner_token, name="Test Kitchen", city="Chennai"):
    r = client.post("/api/v1/restaurants", json={
        "name": name, "city": city, "area": "T. Nagar", "cuisine_type": "South Indian",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31",
        "default_slot_capacity": 10, "terms_accepted": True}, headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    return r.json()


def add_menu_item(client, owner_token, rid, name="Dosa", price=9000, prep=10):
    r = client.post(f"/api/v1/restaurants/{rid}/menu-items",
                    json={"name": name, "price_paise": price, "prep_time_minutes": prep},
                    headers=auth_headers(owner_token))
    assert r.status_code == 201, r.text
    return r.json()


def get_slot(client, rid, date="2030-01-01"):
    r = client.get(f"/api/v1/pickup/slots?restaurant_id={rid}&date={date}")
    assert r.status_code == 200, r.text
    slots = r.json()
    assert slots, "no slots generated"
    return slots[0]


def make_city(client, super_token, name="Chennai"):
    r = client.post("/api/v1/admin/cities", json={"name": name},
                    headers=auth_headers(super_token))
    assert r.status_code == 201, r.text
    return r.json()


def make_staff(client, super_token, email, role, city_id=None):
    r = client.post("/api/v1/admin/staff", json={
        "email": email, "password": "pass1234", "role": role, "city_id": city_id,
        "phone": f"+91999{abs(hash(email)) % 900000 + 100000}",
        "full_name": email.split("@")[0]}, headers=auth_headers(super_token))
    assert r.status_code == 201, r.text
    return r.json()


def map_kam(client, super_token, kam_user_id, restaurant_id):
    r = client.post("/api/v1/admin/kam-mappings",
                    json={"kam_user_id": kam_user_id, "restaurant_id": restaurant_id},
                    headers=auth_headers(super_token))
    assert r.status_code == 201, r.text
    return r.json()


def place_order(client, cust_token, rid, item_id, slot_id, key=None, qty=1):
    headers = auth_headers(cust_token)
    if key:
        headers["Idempotency-Key"] = key
    r = client.post("/api/v1/orders", json={
        "restaurant_id": rid, "pickup_slot_id": slot_id, "payment_method": "UPI",
        "items": [{"menu_item_id": item_id, "quantity": qty}]}, headers=headers)
    return r
