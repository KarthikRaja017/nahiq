"""Phase 3 (Differentiation) tests — break-time fit, advanced capacity
buckets / overbooking, group ordering, advanced zones, personalised
promotions, campaign analytics + attribution."""
from datetime import datetime, timedelta, timezone

from app.core.database import SessionLocal
from app.models import MenuItem, Order, Restaurant, RestaurantHour
from tests.conftest import (add_menu_item, auth_headers, get_slot,
                            make_restaurant, place_order, register)

T_NAGAR = (13.0419, 80.2341)
ANNA_NAGAR = (13.0850, 80.2101)  # ~5.4 km from T. Nagar


def _set_geo(rid, lat, lng):
    db = SessionLocal()
    try:
        r = db.get(Restaurant, rid)
        r.latitude, r.longitude = lat, lng
        for dow in range(7):
            db.add(RestaurantHour(restaurant_id=rid, day_of_week=dow,
                                  open_time="00:00", close_time="23:59"))
        db.commit()
    finally:
        db.close()


def _subscribe(client, token, rid, plan_code="growth"):
    r = client.post("/api/v1/subscriptions/subscribe",
                    json={"restaurant_id": rid, "plan_code": plan_code,
                          "billing_cycle": "monthly"},
                    headers=auth_headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def _setup(client, suffix):
    owner = register(client, f"owner3-{suffix}@nahiq-test.com", role="shop_owner")
    cust = register(client, f"cust3-{suffix}@nahiq-test.com")
    cust2 = register(client, f"cust3b-{suffix}@nahiq-test.com")
    sup = register(client, f"dev3-{suffix}@nahiq-test.com", role="super_admin")
    rest = make_restaurant(client, owner["access_token"], f"P3 Kitchen {suffix}")
    _subscribe(client, owner["access_token"], rest["id"])
    rid = rest["id"]
    r = client.patch(f"/api/v1/admin/restaurants/{rid}/verify",
                     json={"approved": True}, headers=auth_headers(sup["access_token"]))
    assert r.status_code == 200, r.text
    _set_geo(rid, *T_NAGAR)
    dosa = add_menu_item(client, owner["access_token"], rid, "Dosa", 9000, prep=10)
    biryani = add_menu_item(client, owner["access_token"], rid, "Biryani", 25000, prep=30)
    return {"owner": owner, "cust": cust, "cust2": cust2, "sup": sup,
            "rid": rid, "dosa": dosa, "biryani": biryani}


def _oh(token):
    return auth_headers(token)


def _place_quick(client, s, item_id, token, key):
    r = client.post("/api/v1/orders", json={
        "restaurant_id": s["rid"], "payment_method": "UPI",
        "items": [{"menu_item_id": item_id, "quantity": 1}]},
        headers={**_oh(token), "Idempotency-Key": key})
    return r


def _set_capacity(client, s, **over):
    body = {"max_concurrent_orders": 10, "max_orders_per_15min": 10,
            "staff_count": 2, "counter_count": 1,
            "throughput_prep_minutes_per_staff_15min": 30}
    body.update(over)
    r = client.put(f"/api/v1/restaurants/{s['rid']}/kitchen-capacity",
                   json=body, headers=_oh(s["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    return r.json()


def _make_zone(client, s, name="P3 Zone"):
    r = client.post("/api/v1/zones", json={
        "name": name, "type": "college", "city": "Chennai", "area": "T. Nagar",
        "latitude": T_NAGAR[0], "longitude": T_NAGAR[1]},
        headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 201, r.text
    return r.json()


# ---------- A. Break-Time Ordering ----------

def test_break_time_fit_includes_only_fitting(client):
    s = _setup(client, "break")
    # Second restaurant ~5.4 km away (travel ~13 min): total 20+13+5=38.
    owner2 = register(client, "owner3-break2@nahiq-test.com", role="shop_owner")
    far = make_restaurant(client, owner2["access_token"], "P3 Far Kitchen")
    client.patch(f"/api/v1/admin/restaurants/{far['id']}/verify",
                 json={"approved": True}, headers=_oh(s["sup"]["access_token"]))
    _set_geo(far["id"], *ANNA_NAGAR)
    r = client.get("/api/v1/restaurants/break-time-fit",
                   params={"lat": T_NAGAR[0], "lng": T_NAGAR[1], "break_minutes": 30,
                           "radius_km": 8})
    assert r.status_code == 200, r.text
    d = r.json()
    fit_ids = [x["restaurant_id"] for x in d["fits"]]
    assert s["rid"] in fit_ids  # ready 20 + travel 5 + buffer 5 = 30 <= 30
    assert far["id"] not in fit_ids  # 38 min > 30 — NEVER recommended
    assert far["id"] in [x["restaurant_id"] for x in d["does_not_fit"]]
    assert "fits your 30-min break" in d["fits"][0]["fit_label"]
    # A 45-min break fits the far restaurant too.
    r = client.get("/api/v1/restaurants/break-time-fit",
                   params={"lat": T_NAGAR[0], "lng": T_NAGAR[1], "break_minutes": 45,
                           "radius_km": 8})
    assert far["id"] in [x["restaurant_id"] for x in r.json()["fits"]]


def test_break_time_none_fits_is_honest(client):
    s = _setup(client, "breaknone")
    r = client.get("/api/v1/restaurants/break-time-fit",
                   params={"lat": T_NAGAR[0], "lng": T_NAGAR[1], "break_minutes": 15})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["fits"] == []
    assert d["count_fitting"] == 0
    assert d["nearest_alternatives"], "nearest alternatives must be shown"
    assert d["nearest_alternatives"][0]["total_minutes"] > 15


def test_break_time_respects_busy_mode(client):
    s = _setup(client, "breakbusy")
    _set_capacity(client, s, busy_mode=True, busy_reason="Lunch rush")
    r = client.get("/api/v1/restaurants/break-time-fit",
                   params={"lat": T_NAGAR[0], "lng": T_NAGAR[1], "break_minutes": 30})
    d = r.json()
    assert s["rid"] not in [x["restaurant_id"] for x in d["fits"]]
    # Nearby enriches each card with the same fit.
    r = client.get("/api/v1/restaurants/nearby",
                   params={"lat": T_NAGAR[0], "lng": T_NAGAR[1], "break_minutes": 30})
    row = [x for x in r.json()["restaurants"] if x["id"] == s["rid"]][0]
    assert row["break_fit"]["fits"] is False


# ---------- B. Advanced Kitchen Capacity Engine ----------

def test_bucket_prep_overbooking_blocks_quick_pickup(client):
    s = _setup(client, "bucket")
    # 1 staff x 30 prep-min per bucket; one Biryani (30 min prep) fills it.
    _set_capacity(client, s, staff_count=1, max_orders_per_15min=10)
    r = _place_quick(client, s, s["biryani"]["id"], s["cust"]["access_token"], "b1")
    assert r.status_code == 201, r.text
    # Queue: the next customer is 2nd (1 order ahead).
    r = client.get(f"/api/v1/restaurants/{s['rid']}/ready-time")
    assert r.json()["queue_position"] == 2
    assert r.json()["orders_ahead"] == 1
    # Second Biryani in the same bucket: prep 30 + 30 > 30 -> Quick Pickup off.
    assert r.json()["quick_pickup_available"] is False
    r = _place_quick(client, s, s["biryani"]["id"], s["cust2"]["access_token"], "b2")
    assert r.status_code == 422, r.text
    # But a small Dosa (10 prep-min) still fits the remaining 0? No: bucket
    # is full at 30/30 prep-minutes, so even Dosa is refused — and the
    # response offers the next scheduled time instead of failing silently.
    r = _place_quick(client, s, s["dosa"]["id"], s["cust2"]["access_token"], "b3")
    assert r.status_code == 422, r.text
    assert "scheduled" in r.text.lower()


def test_scheduled_bucket_overbooking_and_release_on_cancel(client):
    s = _setup(client, "schedbucket")
    _set_capacity(client, s, staff_count=1, max_orders_per_15min=10)
    slot = get_slot(client, s["rid"])
    when = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    payload = {"restaurant_id": s["rid"], "pickup_slot_id": slot["id"],
               "pickup_mode": "scheduled", "scheduled_pickup_at": when,
               "payment_method": "UPI",
               "items": [{"menu_item_id": s["biryani"]["id"], "quantity": 1}]}
    r = client.post("/api/v1/orders", json=payload,
                    headers={**_oh(s["cust"]["access_token"]), "Idempotency-Key": "sb1"})
    assert r.status_code == 201, r.text
    order_id = r.json()["id"]
    # Second Biryani in the same bucket exceeds prep capacity -> 409.
    r = client.post("/api/v1/orders", json=payload,
                    headers={**_oh(s["cust2"]["access_token"]), "Idempotency-Key": "sb2"})
    assert r.status_code == 409, r.text
    # Cancel the first order: the bucket reservation is released.
    r = client.patch(f"/api/v1/orders/{order_id}/status", json={"status": "CANCELLED"},
                     headers=_oh(s["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/orders", json=payload,
                    headers={**_oh(s["cust2"]["access_token"]), "Idempotency-Key": "sb3"})
    assert r.status_code == 201, r.text


def test_live_capacity_view_and_pause_message(client):
    s = _setup(client, "livecap")
    _set_capacity(client, s, busy_mode=True, busy_reason="Festival rush",
                  ordering_paused=False)
    r = client.get(f"/api/v1/restaurants/{s['rid']}/kitchen-capacity/live",
                   headers=_oh(s["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["busy_mode"] is True
    assert d["busy_reason"] == "Festival rush"
    assert len(d["buckets"]) == 8
    assert d["buckets"][0]["prep_minutes_capacity"] == 60  # 2 staff x 30
    assert d["queue"]["orders_ahead"] == 0
    # A customer may not read the live dashboard.
    r = client.get(f"/api/v1/restaurants/{s['rid']}/kitchen-capacity/live",
                   headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 403


# ---------- C. Group Ordering ----------

def _make_group(client, s, hours=2):
    deadline = (datetime.now(timezone.utc) + timedelta(hours=hours)).isoformat()
    r = client.post("/api/v1/group-orders",
                    json={"restaurant_id": s["rid"], "title": "Team lunch",
                          "deadline_at": deadline},
                    headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    return r.json()


def test_group_order_flow_and_lock(client):
    s = _setup(client, "group")
    g = _make_group(client, s)
    token = g["token"]
    # Public view: no login required.
    r = client.get(f"/api/v1/group-orders/{token}")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "OPEN"
    # Anonymous add is rejected (login required to add).
    r = client.post(f"/api/v1/group-orders/{token}/items",
                    json={"menu_item_id": s["dosa"]["id"], "quantity": 1})
    assert r.status_code == 401
    # Second customer adds an item (with customisation validation).
    r = client.post(f"/api/v1/group-orders/{token}/items",
                    json={"menu_item_id": s["dosa"]["id"], "quantity": 2},
                    headers=_oh(s["cust2"]["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["unit_price_paise"] == 9000
    # Non-organiser cannot check out.
    r = client.post(f"/api/v1/group-orders/{token}/checkout",
                    json={"payment_method": "UPI"},
                    headers=_oh(s["cust2"]["access_token"]))
    assert r.status_code == 403
    # Organiser checks out and pays once; group locks.
    r = client.post(f"/api/v1/group-orders/{token}/checkout",
                    json={"payment_method": "UPI"},
                    headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    assert r.json()["group_order"]["status"] == "LOCKED"
    assert r.json()["order"]["status"] == "PENDING_ACCEPTANCE"
    # Adding after lock is rejected.
    r = client.post(f"/api/v1/group-orders/{token}/items",
                    json={"menu_item_id": s["dosa"]["id"], "quantity": 1},
                    headers=_oh(s["cust2"]["access_token"]))
    assert r.status_code == 409


def test_group_order_deadline_enforced(client):
    s = _setup(client, "groupdeadline")
    g = _make_group(client, s)
    db = SessionLocal()
    try:
        from app.models import GroupOrder
        row = db.get(GroupOrder, g["id"])
        row.deadline_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()
    r = client.post(f"/api/v1/group-orders/{g['token']}/items",
                    json={"menu_item_id": s["dosa"]["id"], "quantity": 1},
                    headers=_oh(s["cust2"]["access_token"]))
    assert r.status_code == 409, r.text
    assert "deadline" in r.text.lower()


def test_group_order_checkout_reprices_at_current_price(client):
    s = _setup(client, "groupprice")
    g = _make_group(client, s)
    r = client.post(f"/api/v1/group-orders/{g['token']}/items",
                    json={"menu_item_id": s["dosa"]["id"], "quantity": 1},
                    headers=_oh(s["cust2"]["access_token"]))
    assert r.status_code == 201, r.text
    # Menu price rises after the item was added: checkout uses the NEW price.
    db = SessionLocal()
    try:
        item = db.get(MenuItem, s["dosa"]["id"])
        item.price_paise = 12000
        db.commit()
    finally:
        db.close()
    r = client.post(f"/api/v1/group-orders/{g['token']}/checkout",
                    json={"payment_method": "UPI"},
                    headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    line = r.json()["order"]["items"][0]
    assert line["unit_price_paise"] == 12000


def test_group_order_organiser_can_remove_items(client):
    s = _setup(client, "groupremove")
    g = _make_group(client, s)
    r = client.post(f"/api/v1/group-orders/{g['token']}/items",
                    json={"menu_item_id": s["dosa"]["id"], "quantity": 1},
                    headers=_oh(s["cust2"]["access_token"]))
    item_id = r.json()["id"]
    # Non-organiser cannot remove.
    r = client.delete(f"/api/v1/group-orders/{g['token']}/items/{item_id}",
                      headers=_oh(s["cust2"]["access_token"]))
    assert r.status_code == 403
    r = client.delete(f"/api/v1/group-orders/{g['token']}/items/{item_id}",
                      headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 200, r.text


# ---------- D. Advanced Zones ----------

def test_zone_pickup_points_offers_and_rules(client):
    s = _setup(client, "zone")
    z = _make_zone(client, s)
    zid = z["id"]
    # Pickup point CRUD (admin only).
    r = client.post(f"/api/v1/zones/{zid}/pickup-points",
                    json={"name": "Gate 2 food court", "latitude": 13.0420,
                          "longitude": 80.2342,
                          "instructions": "Meet at the Gate 2 food court counter"},
                    headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 201, r.text
    point_id = r.json()["id"]
    r = client.post(f"/api/v1/zones/{zid}/pickup-points",
                    json={"name": "Main gate"},
                    headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 403
    # Zone detail shows the structured pickup points.
    r = client.get(f"/api/v1/zones/{zid}")
    assert r.status_code == 200, r.text
    names = [p["name"] for p in r.json()["pickup_points"]]
    assert "Gate 2 food court" in names
    # Assign the restaurant; set zone rules + banner.
    r = client.post(f"/api/v1/zones/{zid}/restaurants/{s['rid']}",
                    headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 201, r.text
    r = client.patch(f"/api/v1/zones/{zid}",
                     json={"operating_rules": {"hours": "08:00-21:00", "max_orders": 50},
                           "banner_image_url": "https://example.com/zone-banner.jpg"},
                     headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["operating_rules"]["max_orders"] == 50
    assert r.json()["banner_image_url"].endswith("zone-banner.jpg")
    # Zone-specific offer (platform offer scoped to this zone).
    r = client.post("/api/v1/offers",
                    json={"restaurant_id": None, "name": "Zone lunch deal",
                          "discount_type": "percent", "discount_value": 10,
                          "funding_source": "nahiq_funded", "zone_ids": [zid]},
                    headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 201, r.text
    r = client.get(f"/api/v1/zones/{zid}/offers")
    assert r.status_code == 200, r.text
    assert any(o["name"] == "Zone lunch deal" for o in r.json())
    # Discovery scoped to the zone still works.
    r = client.get("/api/v1/restaurants/nearby",
                   params={"lat": T_NAGAR[0], "lng": T_NAGAR[1],
                           "zone_id": zid, "radius_km": 4})
    assert s["rid"] in [x["id"] for x in r.json()["restaurants"]]


# ---------- E. Personalised promotions ----------

def _restaurant_offer(client, s, **over):
    body = {"restaurant_id": s["rid"], "name": "Restaurant offer",
            "discount_type": "percent", "discount_value": 15}
    body.update(over)
    r = client.post("/api/v1/offers", json=body, headers=_oh(s["owner"]["access_token"]))
    assert r.status_code == 201, r.text
    return r.json()


def _platform_offer(client, s, **over):
    body = {"restaurant_id": None, "name": "NahiQ welcome back",
            "discount_type": "percent", "discount_value": 15,
            "funding_source": "nahiq_funded"}
    body.update(over)
    r = client.post("/api/v1/offers", json=body, headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 201, r.text
    return r.json()


def test_personalised_recommendations_reflect_history(client):
    s = _setup(client, "personal")
    _restaurant_offer(client, s, name="Biryani lovers 15% off")
    # Customer orders Biryani twice.
    for key in ("p1", "p2"):
        r = _place_quick(client, s, s["biryani"]["id"], s["cust"]["access_token"], key)
        assert r.status_code == 201, r.text
    r = client.get("/api/v1/recommendations/personalised",
                   headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["has_history"] is True
    assert d["total_orders"] == 2
    assert d["top_dishes"][0]["name"] == "Biryani"
    assert "Biryani" in d["headline"]
    assert any(o["name"] == "Biryani lovers 15% off" for o in d["offers"])
    assert "Because you ordered Biryani" in d["offers"][0]["reason"] or \
        any("Biryani" in o["reason"] for o in d["offers"])


def test_personalised_no_history_fallback(client):
    s = _setup(client, "personalnone")
    _restaurant_offer(client, s, name="Biryani lovers 15% off")
    # Another customer orders, making this restaurant popular.
    r = _place_quick(client, s, s["biryani"]["id"], s["cust"]["access_token"], "pn1")
    assert r.status_code == 201, r.text
    fresh = register(client, "fresh3-personalnone@nahiq-test.com")
    r = client.get("/api/v1/recommendations/personalised",
                   headers=_oh(fresh["access_token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["has_history"] is False
    assert d["total_orders"] == 0
    assert any(o["name"] == "Biryani lovers 15% off" for o in d["offers"])


def test_targeted_lapsed_promotion_enforced(client):
    s = _setup(client, "lapsed")
    offer = _restaurant_offer(client, s, name="We miss you 20%",
                              target_audience="lapsed", min_inactive_days=14)
    # Recent customer: not lapsed -> validation fails.
    r = _place_quick(client, s, s["dosa"]["id"], s["cust"]["access_token"], "l1")
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/offers/validate",
                    json={"offer_id": offer["id"], "restaurant_id": s["rid"],
                          "subtotal_paise": 9000,
                          "items": [{"menu_item_id": s["dosa"]["id"], "unit_price_paise": 9000, "quantity": 1}]},
                    headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 400, r.text
    # Move that order 20 days back: now lapsed -> validation passes.
    db = SessionLocal()
    try:
        # Backdate ALL of this customer's orders by 20 days.
        for row in db.query(Order).filter_by(restaurant_id=s["rid"]).all():
            row.created_at = datetime.now(timezone.utc) - timedelta(days=20)
        db.commit()
    finally:
        db.close()
    r = client.post("/api/v1/offers/validate",
                    json={"offer_id": offer["id"], "restaurant_id": s["rid"],
                          "subtotal_paise": 9000,
                          "items": [{"menu_item_id": s["dosa"]["id"], "unit_price_paise": 9000, "quantity": 1}]},
                    headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["valid"] is True


# ---------- F. Campaign analytics + attribution ----------

def _live_campaign(client, s):
    r = client.post("/api/v1/advertising/campaigns",
                    json={"restaurant_id": s["rid"], "package_code": "featured",
                          "creative_url": "https://example.com/creative.png"},
                    headers=_oh(s["owner"]["access_token"]))
    assert r.status_code == 201, r.text
    camp = r.json()
    r = client.post(f"/api/v1/admin/ads/{camp['id']}/review",
                    json={"approved": True}, headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 200, r.text
    return camp


def test_campaign_analytics_and_honest_attribution(client):
    s = _setup(client, "campanalytics")
    camp = _live_campaign(client, s)
    cid = camp["id"]
    # Real events from the customer: 2 impressions, 1 click, 1 menu visit.
    for et in ("impression", "impression", "click", "menu_visit"):
        r = client.post("/api/v1/advertising/events",
                        json={"campaign_id": cid, "event_type": et},
                        headers=_oh(s["cust"]["access_token"]))
        assert r.status_code == 201, r.text
    # Customer orders the same day -> attributed to the campaign.
    r = _place_quick(client, s, s["dosa"]["id"], s["cust"]["access_token"], "ca1")
    assert r.status_code == 201, r.text
    # A customer who never interacted orders too -> NOT attributed.
    r = _place_quick(client, s, s["dosa"]["id"], s["cust2"]["access_token"], "ca2")
    assert r.status_code == 201, r.text
    r = client.get(f"/api/v1/advertising/campaigns/{cid}/analytics",
                   headers=_oh(s["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["impressions"] == 2
    assert d["clicks"] == 1
    assert d["menu_visits"] == 1
    assert d["ctr_percent"] == 50.0
    assert d["attributed_orders"] == 1
    assert d["attributed_revenue_paise"] == 9000 + round(9000 * 0.05)  # subtotal + 5% GST
    assert d["spend_paise"] == 99900  # featured package price
    assert d["best_creative"]["creative_url"] == "https://example.com/creative.png"
    assert len(d["daily_series"]) == 1
    assert d["daily_series"][0]["impressions"] == 2
    assert "same UTC day" in d["attribution_rule"]
    # Admin platform-wide view aggregates the same numbers.
    r = client.get("/api/v1/admin/ads/analytics",
                   headers=_oh(s["sup"]["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["totals"]["attributed_orders"] == 1
    assert r.json()["totals"]["impressions"] == 2
    # Customers cannot read campaign analytics.
    r = client.get(f"/api/v1/advertising/campaigns/{cid}/analytics",
                   headers=_oh(s["cust"]["access_token"]))
    assert r.status_code == 403
