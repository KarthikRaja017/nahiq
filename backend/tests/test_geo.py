"""Location discovery (Milestone 4): Haversine, radius filter, route corridor."""
from app.core.database import SessionLocal
from app.models import Restaurant
from tests.conftest import auth_headers, make_restaurant, register

# Real Chennai points.
T_NAGAR = (13.0419, 80.2341)
ANNA_NAGAR = (13.0850, 80.2101)
VELACHERY = (12.9815, 80.2180)


def _set_geo(rid, lat, lng, verified=True):
    from app.models import RestaurantHour
    db = SessionLocal()
    try:
        r = db.get(Restaurant, rid)
        r.latitude, r.longitude, r.is_verified = lat, lng, verified
        # Open all day, every day — keeps is_open time-independent in tests.
        for dow in range(7):
            db.add(RestaurantHour(restaurant_id=rid, day_of_week=dow,
                                  open_time="00:00", close_time="23:59"))
        db.commit()
    finally:
        db.close()


def _seed_nearby(client):
    """Three restaurants around T. Nagar: A on the spot, B ~5.4 km away,
    C on the spot but unverified (must never appear in discovery)."""
    owner = register(client, "geo-owner@nahiq.demo", role="shop_owner")
    a = make_restaurant(client, owner["access_token"], name="Geo A — T. Nagar")
    b = make_restaurant(client, owner["access_token"], name="Geo B — Anna Nagar")
    c = make_restaurant(client, owner["access_token"], name="Geo C — Unverified")
    _set_geo(a["id"], *T_NAGAR, verified=True)
    _set_geo(b["id"], *ANNA_NAGAR, verified=True)
    _set_geo(c["id"], *T_NAGAR, verified=False)
    return a, b, c


def test_haversine_known_distances():
    from app.services.geo_service import haversine_km
    assert haversine_km(13.0419, 80.2341, 13.0419, 80.2341) == 0.0
    # 1 degree of latitude ≈ 110.6 km.
    assert 110.0 < haversine_km(13.0, 80.0, 14.0, 80.0) < 111.2
    # Chennai Central → T. Nagar ≈ 6.0 km.
    assert 5.7 < haversine_km(13.0827, 80.2707, *T_NAGAR) < 6.3
    # T. Nagar → Anna Nagar ≈ 5.4 km.
    assert 5.0 < haversine_km(*T_NAGAR, *ANNA_NAGAR) < 5.8


def test_eta_minutes():
    from app.services.geo_service import eta_minutes
    assert eta_minutes(0) == 5  # floor
    assert eta_minutes(25.0) == 60  # 25 km at 25 km/h
    assert eta_minutes(2.0) == 5  # 4.8 min -> floored to 5


def test_nearby_default_4km(client):
    a, b, c = _seed_nearby(client)
    r = client.get(f"/api/v1/restaurants/nearby?lat={T_NAGAR[0]}&lng={T_NAGAR[1]}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["radius_km"] == 4.0
    ids = [x["id"] for x in data["restaurants"]]
    assert ids == [a["id"]]  # B is ~5.4 km away; C is unverified
    row = data["restaurants"][0]
    assert row["distance_km"] == 0.0
    assert row["eta_minutes"] == 5
    assert row["is_open"] is True
    assert row["accepts_orders"] is True
    assert "South Indian" in row["cuisines"]
    assert row["pickup_available_today"] is True


def test_nearby_radius_filter_and_sort(client):
    a, b, c = _seed_nearby(client)
    r = client.get(f"/api/v1/restaurants/nearby?lat={T_NAGAR[0]}&lng={T_NAGAR[1]}&radius_km=8")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["count"] == 2
    ids = [x["id"] for x in data["restaurants"]]
    assert ids == [a["id"], b["id"]]  # nearest first
    assert 5.0 < data["restaurants"][1]["distance_km"] < 5.8
    assert data["restaurants"][1]["eta_minutes"] == 14  # ~5.4 km at 25 km/h


def test_nearby_invalid_coordinates(client):
    assert client.get("/api/v1/restaurants/nearby?lat=100&lng=80").status_code == 400
    assert client.get("/api/v1/restaurants/nearby?lat=13&lng=200").status_code == 400


def test_along_route_corridor(client):
    a, b, c = _seed_nearby(client)
    owner = register(client, "geo-owner2@nahiq.demo", role="shop_owner")
    far = make_restaurant(client, owner["access_token"], name="Geo Far — Velachery")
    _set_geo(far["id"], *VELACHERY, verified=True)
    r = client.get(
        "/api/v1/restaurants/along-route"
        f"?origin_lat={T_NAGAR[0]}&origin_lng={T_NAGAR[1]}"
        f"&dest_lat={ANNA_NAGAR[0]}&dest_lng={ANNA_NAGAR[1]}&corridor_km=1")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["mode"] in ("osrm", "straight_line")
    assert data["route_distance_km"] > 0
    ids = [x["id"] for x in data["restaurants"]]
    # A (origin) and B (destination) sit on the route; Velachery is ~7 km off it.
    assert ids == [a["id"], b["id"]]
    assert data["restaurants"][0]["distance_along_route_km"] == 0.0
    assert data["restaurants"][0]["distance_from_route_km"] < 1.0
    assert data["restaurants"][1]["distance_along_route_km"] > 0


def test_along_route_same_origin_dest_rejected(client):
    r = client.get(
        "/api/v1/restaurants/along-route"
        f"?origin_lat={T_NAGAR[0]}&origin_lng={T_NAGAR[1]}"
        f"&dest_lat={T_NAGAR[0]}&dest_lng={T_NAGAR[1]}")
    assert r.status_code == 400


def test_restaurant_list_has_open_state(client):
    a, b, c = _seed_nearby(client)
    r = client.get("/api/v1/restaurants?city=Chennai")
    assert r.status_code == 200, r.text
    row = next(x for x in r.json() if x["id"] == a["id"])
    assert row["is_open"] is True
    assert row["cuisines"] == ["South Indian"]
