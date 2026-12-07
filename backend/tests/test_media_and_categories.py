"""Tests for restaurant media updates, menu category images, and upload status."""
from app.core.config import settings
from tests.conftest import auth_headers, make_restaurant, register


def test_restaurant_cover_and_category_images(client):
    owner = register(client, "owner-media@nahiq-test.com", role="shop_owner")
    otok = owner["access_token"]
    rest = make_restaurant(client, otok, "Media Kitchen")
    rid = rest["id"]

    # Update restaurant cover image_url
    cover_url = "https://jvphedzqqtkpggzvacof.supabase.co/storage/v1/object/public/nahiq-media/restaurants/1/cover/test.jpg"
    r = client.patch(
        f"/api/v1/restaurants/{rid}",
        json={"image_url": cover_url, "description": "Fresh tiffins"},
        headers=auth_headers(otok),
    )
    assert r.status_code == 200, r.text
    assert r.json()["cover_url"] == cover_url
    assert r.json()["description"] == "Fresh tiffins"

    # Create category with image_url
    cat_img = "https://jvphedzqqtkpggzvacof.supabase.co/storage/v1/object/public/nahiq-media/restaurants/1/categories/tiffin.jpg"
    rc = client.post(
        f"/api/v1/restaurants/{rid}/categories",
        json={"name": "Tiffin", "description": "Morning specials", "image_url": cat_img},
        headers=auth_headers(otok),
    )
    assert rc.status_code == 201, rc.text
    cid = rc.json()["id"]
    assert rc.json()["image_url"] == cat_img

    # Public menu returns category image_url
    rm = client.get(f"/api/v1/restaurants/{rid}/menu")
    assert rm.status_code == 200, rm.text
    cats = rm.json()["categories"]
    assert len(cats) == 1
    assert cats[0]["image_url"] == cat_img

    # Update category name & image_url
    ru = client.patch(
        f"/api/v1/menu-categories/{cid}",
        json={"name": "South Indian Tiffin"},
        headers=auth_headers(otok),
    )
    assert ru.status_code == 200, ru.text
    assert ru.json()["name"] == "South Indian Tiffin"

    # Delete category
    rd = client.delete(f"/api/v1/menu-categories/{cid}", headers=auth_headers(otok))
    assert rd.status_code == 200, rd.text
    assert rd.json()["deleted"] is True


def test_upload_status_and_platform_sign_scope(client, monkeypatch):
    super_admin = register(client, "admin-media@nahiq-test.com", role="super_admin")
    owner = register(client, "owner2-media@nahiq-test.com", role="shop_owner")

    st = client.get("/api/v1/uploads/status", headers=auth_headers(owner["access_token"]))
    assert st.status_code == 200, st.text
    assert "bucket" in st.json()

    # Shop owner cannot sign platform-wide uploads (restaurant_id=0)
    forbidden = client.post(
        "/api/v1/uploads/sign",
        json={
            "restaurant_id": 0,
            "kind": "cuisine",
            "filename": "biryani.jpg",
            "content_type": "image/jpeg",
            "size_bytes": 1024,
        },
        headers=auth_headers(owner["access_token"]),
    )
    assert forbidden.status_code == 403

    # Super admin gets 503 when service key is unset
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
    unconfigured = client.post(
        "/api/v1/uploads/sign",
        json={
            "restaurant_id": 0,
            "kind": "cuisine",
            "filename": "biryani.jpg",
            "content_type": "image/jpeg",
            "size_bytes": 1024,
        },
        headers=auth_headers(super_admin["access_token"]),
    )
    assert unconfigured.status_code == 503
