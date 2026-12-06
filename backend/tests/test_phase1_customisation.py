"""Phase 1 tests — customisation engine: validation, pricing, conditionals."""
import pytest

from tests.conftest import (add_menu_item, auth_headers, get_slot, make_restaurant,
                      place_order, register)


@pytest.fixture
def setup(client):
    owner = register(client, "owner1@x.com", role="shop_owner")
    cust = register(client, "cust1@x.com")
    rest = make_restaurant(client, owner["access_token"])
    rid = rest["id"]
    # Approve the restaurant so orders can be placed (verification is
    # Super Admin only — use a super admin for that).
    sup = register(client, "super1@x.com", role="super_admin")
    r = client.patch(f"/api/v1/admin/restaurants/{rid}/verify",
                     json={"approved": True}, headers=auth_headers(sup["access_token"]))
    assert r.status_code == 200, r.text
    item = add_menu_item(client, owner["access_token"], rid, "Burger Combo", 20000, prep=12)
    return {"owner": owner, "cust": cust, "rid": rid, "item": item}


def _oh(token):
    return auth_headers(token)


def make_group(client, setup, name="Choose a drink", required=True, sel="single",
               options=None, conditions=None):
    r = client.post(f"/api/v1/restaurants/{setup['rid']}/customization-groups",
                    json={"name": name, "selection_type": sel, "required": required,
                          "min_selections": 1 if required else 0,
                          "max_selections": 1 if sel == "single" else 3,
                          "options": options or [
                              {"name": "Coke", "extra_price_paise": 0},
                              {"name": "Pepsi", "extra_price_paise": 1000}],
                          "conditions": conditions or []},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 201, r.text
    return r.json()


def attach(client, setup, group_id):
    r = client.post(f"/api/v1/menu-items/{setup['item']['id']}/customization-groups",
                    json={"group_id": group_id},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 201, r.text


def test_product_groups_required_first_and_only_that_product(client, setup):
    g1 = make_group(client, setup, "Drink", required=True)
    g2 = make_group(client, setup, "Extra cheese", required=False, sel="multi",
                    options=[{"name": "Cheese slice", "extra_price_paise": 2000}])
    attach(client, setup, g1["id"])
    attach(client, setup, g2["id"])
    r = client.get(f"/api/v1/menu-items/{setup['item']['id']}/customisations")
    assert r.status_code == 200, r.text
    groups = r.json()
    assert [g["name"] for g in groups] == ["Drink", "Extra cheese"]  # required first
    assert groups[0]["options"][0]["name"] == "Coke"


def test_order_rejects_missing_required_and_wrong_option(client, setup):
    g = make_group(client, setup)
    attach(client, setup, g["id"])
    slot = get_slot(client, setup["rid"])
    # Missing required group entirely.
    r = place_order(client, setup["cust"]["access_token"], setup["rid"],
                    setup["item"]["id"], slot["id"], key="k-missing")
    assert r.status_code == 400, r.text
    # Option that does not belong to the group.
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {g["id"]: ["no-such-option"]}}}]},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 400, r.text


def test_order_prices_customisations_server_side_and_snapshots(client, setup):
    g = make_group(client, setup, options=[
        {"name": "Coke", "extra_price_paise": 0},
        {"name": "Pepsi", "extra_price_paise": 1000}])
    attach(client, setup, g["id"])
    pepsi = [o for o in g["options"] if o["name"] == "Pepsi"][0]
    slot = get_slot(client, setup["rid"])
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        # Client tries to lie about the total — server recomputes.
        "subtotal_paise": 1, "total_paise": 1,
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {g["id"]: [pepsi["id"]]}}}]},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 201, r.text
    order = r.json()
    # 20000 base + 1000 Pepsi = 21000 subtotal; GST 5% = 1050.
    assert order["subtotal_paise"] == 21000
    assert order["total_paise"] == 22050
    snap = order["items"][0]["customisation_snapshots"]
    assert snap == [{"group_name": "Choose a drink", "option_name": "Pepsi",
                     "extra_price_paise": 1000, "quantity": 1}]


def test_conditional_group_only_when_drink_selected(client, setup):
    drink = make_group(client, setup, "Drink", required=True)
    attach(client, setup, drink["id"])
    coke = [o for o in drink["options"] if o["name"] == "Coke"][0]
    # Fries group appears only when Coke is chosen.
    fries = make_group(client, setup, "Fries size", required=False, sel="single",
                       options=[{"name": "Regular fries", "extra_price_paise": 0},
                                {"name": "Large fries", "extra_price_paise": 1500}],
                       conditions=[{"depends_on_group_id": drink["id"],
                                    "depends_on_option_id": coke["id"],
                                    "operator": "selected"}])
    attach(client, setup, fries["id"])
    slot = get_slot(client, setup["rid"])
    cust_h = _oh(setup["cust"]["access_token"])
    pepsi = [o for o in drink["options"] if o["name"] == "Pepsi"][0]
    large = [o for o in fries["options"] if o["name"] == "Large fries"][0]
    # Pepsi + fries -> fries group does not apply -> 400.
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {drink["id"]: [pepsi["id"]],
                                                 fries["id"]: [large["id"]]}}}]},
        headers=cust_h)
    assert r.status_code == 400, r.text
    # Coke + large fries -> applies, priced.
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {drink["id"]: [coke["id"]],
                                                 fries["id"]: [large["id"]]}}}]},
        headers=cust_h)
    assert r.status_code == 201, r.text
    assert r.json()["subtotal_paise"] == 20000 + 0 + 1500


def test_conditional_group_option_only_condition(client, setup):
    # A condition naming ONLY an option (no group) must resolve the option
    # across all selections — e.g. "Choose a drink" appears when Size=Large.
    size = make_group(client, setup, "Size", required=True,
                      options=[{"name": "Regular", "extra_price_paise": 0},
                               {"name": "Large", "extra_price_paise": 5000}])
    attach(client, setup, size["id"])
    large = [o for o in size["options"] if o["name"] == "Large"][0]
    regular = [o for o in size["options"] if o["name"] == "Regular"][0]
    drink = make_group(client, setup, "Choose a drink", required=False,
                       options=[{"name": "Coke", "extra_price_paise": 3000},
                                {"name": "Buttermilk", "extra_price_paise": 2000}],
                       conditions=[{"depends_on_option_id": large["id"],
                                    "operator": "selected"}])
    attach(client, setup, drink["id"])
    coke = [o for o in drink["options"] if o["name"] == "Coke"][0]
    cust_h = _oh(setup["cust"]["access_token"])
    # Regular + drink -> drink group does not apply -> 400.
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {size["id"]: [regular["id"]],
                                                 drink["id"]: [coke["id"]]}}}]},
        headers=cust_h)
    assert r.status_code == 400, r.text
    # Large + Coke -> applies, priced: 20000 + 5000 + 3000 = 28000.
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {size["id"]: [large["id"]],
                                                 drink["id"]: [coke["id"]]}}}]},
        headers=cust_h)
    assert r.status_code == 201, r.text
    assert r.json()["subtotal_paise"] == 28000


def test_template_attach_copies_groups_independently(client, setup):
    g = make_group(client, setup)
    r = client.post(f"/api/v1/restaurants/{setup['rid']}/customization-templates",
                    json={"name": "Combo template", "group_ids": [g["id"]]},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 201, r.text
    template = r.json()
    item2 = add_menu_item(client, setup["owner"]["access_token"], setup["rid"],
                          "Meal Deal", 25000, prep=10)
    r = client.post(f"/api/v1/restaurants/{setup['rid']}/customization-templates/attach",
                    json={"template_id": template["id"], "menu_item_ids": [item2["id"]]},
                    headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 201, r.text
    assert len(r.json()["attached"]) == 1
    # The copy is a different group id from the template source.
    assert r.json()["attached"][0]["group_id"] != g["id"]
    r = client.get(f"/api/v1/menu-items/{item2['id']}/customisations")
    assert r.status_code == 200 and len(r.json()) == 1
    # Editing the copy must not change the original group.
    copy_id = r.json()[0]["id"]
    r = client.patch(f"/api/v1/customization-groups/{copy_id}",
                     json={"name": "Renamed copy"},
                     headers=_oh(setup["owner"]["access_token"]))
    assert r.status_code == 200, r.text
    r = client.get(f"/api/v1/restaurants/{setup['rid']}/customization-groups",
                   headers=_oh(setup["owner"]["access_token"]))
    names = [x["name"] for x in r.json()]
    assert "Choose a drink" in names and "Renamed copy" in names


def test_text_group_validation(client, setup):
    g = make_group(client, setup, "Special instructions", required=True, sel="text",
                   options=[])
    attach(client, setup, g["id"])
    slot = get_slot(client, setup["rid"])
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {g["id"]: "  "}}}]},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 400, r.text
    r = client.post("/api/v1/orders", json={
        "restaurant_id": setup["rid"], "pickup_slot_id": slot["id"],
        "payment_method": "UPI",
        "items": [{"menu_item_id": setup["item"]["id"], "quantity": 1,
                   "customisations": {"groups": {g["id"]: "No onions"}}}]},
        headers=_oh(setup["cust"]["access_token"]))
    assert r.status_code == 201, r.text
