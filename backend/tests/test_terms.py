"""Phase 3 — terms acceptance tracking.

POST /auth/register and POST /restaurants require terms_accepted=true
for new signups/onboarding and stamp terms_version (CURRENT_TERMS_VERSION)
+ terms_accepted_at; payloads without the flag are rejected with 400.
"""
from app.core.config import CURRENT_TERMS_VERSION
from tests.conftest import auth_headers, register


def test_register_stores_terms_version_and_timestamp(client):
    r = client.post("/api/v1/auth/register", json={
        "email": "terms-cust@nahiq-test.com", "password": "pass1234",
        "role": "customer", "phone": "+919991234567",
        "full_name": "Terms Customer", "terms_accepted": True})
    assert r.status_code == 200, r.text
    user = r.json()["user"]
    assert user["terms_version"] == CURRENT_TERMS_VERSION
    assert user["terms_accepted_at"] is not None
    # /auth/me reflects the stored acceptance too.
    me = client.get("/api/v1/auth/me", headers=auth_headers(r.json()["access_token"])).json()
    assert me["terms_version"] == CURRENT_TERMS_VERSION
    assert me["terms_accepted_at"] is not None


def test_register_without_terms_accepted_is_rejected(client):
    # Flag absent entirely.
    r = client.post("/api/v1/auth/register", json={
        "email": "terms-noflag@nahiq-test.com", "password": "pass1234",
        "role": "customer", "phone": "+919991234568"})
    assert r.status_code == 400, r.text
    assert "Terms of Service" in r.text
    # Flag explicitly false.
    r = client.post("/api/v1/auth/register", json={
        "email": "terms-false@nahiq-test.com", "password": "pass1234",
        "role": "customer", "phone": "+919991234569", "terms_accepted": False})
    assert r.status_code == 400, r.text


def test_restaurant_onboarding_stores_terms(client):
    owner = register(client, "terms-owner@nahiq-test.com", role="shop_owner")
    r = client.post("/api/v1/restaurants", json={
        "name": "Terms Kitchen", "city": "Chennai", "area": "T. Nagar",
        "cuisine_type": "South Indian",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31",
        "terms_accepted": True}, headers=auth_headers(owner["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["terms_version"] == CURRENT_TERMS_VERSION
    assert r.json()["terms_accepted_at"] is not None


def test_restaurant_onboarding_without_terms_is_rejected(client):
    owner = register(client, "terms-owner2@nahiq-test.com", role="shop_owner")
    r = client.post("/api/v1/restaurants", json={
        "name": "No Terms Kitchen", "city": "Chennai",
        "fssai_license_number": "10012043001234", "fssai_valid_until": "2027-12-31"},
        headers=auth_headers(owner["access_token"]))
    assert r.status_code == 400, r.text
    assert "Partner Terms" in r.text
