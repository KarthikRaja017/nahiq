"""Demo seed data — the same data as db/seed.sql.

Role model (clarified 2026-12-05). Demo accounts, all password ``demo1234``:
  dev@nahiq.demo            super_admin       (developer / platform owner)
  manager.chennai@nahiq.demo city_manager     (Chennai)
  kam.chennai@nahiq.demo    key_account_manager (mapped to Annam Veg + Buhari)
  owner@nahiq.demo          shop_owner        (owns Annam Veg + Buhari)
  owner.dosa@nahiq.demo     shop_owner        (owns Dosa Junction)
  owner.anbu@nahiq.demo     shop_owner        (owns Anbu Tiffin Centre, Coimbatore)
  customer@nahiq.demo       customer
"""
import json
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import (City, KAMRestaurantMapping, MenuCategory, MenuItem,
                        Restaurant, RestaurantHour, RestaurantUser, SlotCapacity,
                        SubscriptionPlan, User)

DEMO_PASSWORD = "demo1234"

PLANS = [
    # (code, name, monthly_paise, annual_paise, is_recommended, entitlements)
    # Launch pricing (Phase 2). Prices are data — billing reads them from
    # the DB; do not copy these numbers into application logic.
    ("starter", "Starter", 29900, 299000, False,
     {"max_outlets": 1, "staff_accounts": False, "coupons": False,
      "busy_mode": False, "csv_export": False, "priority_support": False,
      "multi_counter": False, "max_menu_items": 100}),
    ("growth", "Growth", 59900, 599000, True,
     {"max_outlets": 3, "staff_accounts": False, "coupons": True,
      "busy_mode": True, "csv_export": False, "priority_support": False,
      "multi_counter": True, "max_menu_items": 500}),
    ("pro", "Pro", 99900, 999000, False,
     {"max_outlets": 10, "staff_accounts": True, "coupons": True,
      "busy_mode": True, "csv_export": True, "priority_support": True,
      "multi_counter": True, "max_menu_items": 2000}),
]

PLAN_FEATURES = {
    "starter": ["1 outlet", "100 menu items", "Pickup slots", "Basic analytics"],
    "growth": ["3 outlets", "500 menu items", "Pickup slots", "Advanced analytics", "Offers", "Busy mode", "Multi-counter"],
    "pro": ["10 outlets", "Unlimited menu items", "Pickup slots", "Advanced analytics", "Offers", "Priority support", "Staff accounts", "CSV export"],
}

# (name, cuisine, city, area, address, phone, is_veg, owner_email, menu)
# Coordinates are real Chennai WGS-84 points (Milestone 4 — discovery).
RESTAURANTS = [
    {"name": "Annam Veg Restaurant — T. Nagar", "cuisine_type": "South Indian, Veg",
     "city": "Chennai", "area": "T. Nagar", "address": "12 Usman Road, T. Nagar, Chennai 600017",
     "phone": "+914442345678", "is_veg": True, "owner_email": "owner@nahiq.demo",
     "latitude": 13.0419, "longitude": 80.2341,
     "fssai_license_number": "10012043001234", "fssai_valid_until": date(2027, 12, 31),
     "gstin": "33AAAAA0000A1Z5",
     "menu": [("Tiffin", [("Idli (2 pc) with Sambar", 4000, 10), ("Dosa — Plain", 6000, 12),
                          ("Masala Dosa", 9000, 15), ("Pongal", 7000, 12), ("Filter Coffee", 2500, 5)]),
              ("Meals", [("South Indian Meals", 12000, 20), ("Curd Rice", 8000, 10),
                         ("Lemon Rice", 7500, 10)])]},
    {"name": "Buhari Biryani House — Anna Nagar", "cuisine_type": "Biryani, North Indian",
     "city": "Chennai", "area": "Anna Nagar", "address": "45 2nd Avenue, Anna Nagar, Chennai 600040",
     "phone": "+914442345679", "is_veg": False, "owner_email": "owner@nahiq.demo",
     "latitude": 13.0850, "longitude": 80.2101,
     "fssai_license_number": "10012043001235", "fssai_valid_until": date(2027, 12, 31),
     "gstin": "33BBBBB0000B1Z5",
     "menu": [("Biryani", [("Chicken Biryani", 18000, 25), ("Mutton Biryani", 24000, 30),
                           ("Veg Biryani", 14000, 20), ("Egg Biryani", 12000, 20)]),
              ("Starters", [("Chicken 65", 16000, 15), ("Mutton Chukka", 22000, 20)])]},
    {"name": "Dosa Junction — Velachery", "cuisine_type": "South Indian, Dosa, Fast Food",
     "city": "Chennai", "area": "Velachery", "address": "8 Velachery Main Road, Velachery, Chennai 600042",
     "phone": "+914442345680", "is_veg": True, "owner_email": "owner.dosa@nahiq.demo",
     "latitude": 12.9815, "longitude": 80.2180,
     "fssai_license_number": "10012043001236", "fssai_valid_until": date(2027, 6, 30),
     "gstin": "33CCCCC0000C1Z5",
     "menu": [("Dosa", [("Onion Dosa", 8000, 12), ("Cheese Dosa", 11000, 15),
                        ("Rava Dosa", 10000, 15), ("Uttapam", 9000, 15)]),
              ("Beverages", [("Mango Lassi", 6000, 5), ("Buttermilk", 3000, 5)])]},
    {"name": "Anbu Tiffin Centre — Coimbatore", "cuisine_type": "South Indian, Veg",
     "city": "Coimbatore", "area": "RS Puram", "address": "21 DB Road, RS Puram, Coimbatore 641002",
     "phone": "+914224567890", "is_veg": True, "owner_email": "owner.anbu@nahiq.demo",
     "latitude": 11.0168, "longitude": 76.9558,
     "fssai_license_number": "10012043001237", "fssai_valid_until": date(2027, 12, 31),
     "gstin": "33DDDDD0000D1Z5",
     "menu": [("Tiffin", [("Idli (2 pc) with Sambar", 4000, 10), ("Masala Dosa", 9000, 15),
                          ("Filter Coffee", 2500, 5)])]},
    # Extra Chennai restaurants (Milestone 4) so radius/route results are
    # meaningful — spread across Adyar, Mylapore, Nungambakkam, Besant Nagar.
    {"name": "Sangeetha Veg — Adyar", "cuisine_type": "South Indian, Veg",
     "city": "Chennai", "area": "Adyar", "address": "14 LB Road, Adyar, Chennai 600020",
     "phone": "+914442345681", "is_veg": True, "owner_email": "owner@nahiq.demo",
     "latitude": 13.0067, "longitude": 80.2570,
     "fssai_license_number": "10012043001238", "fssai_valid_until": date(2027, 9, 30),
     "gstin": "33EEEEE0000E1Z5",
     "menu": [("Tiffin", [("Idli (2 pc) with Sambar", 4000, 10), ("Rava Dosa", 10000, 15),
                          ("Filter Coffee", 2500, 5)]),
              ("Meals", [("South Indian Meals", 12000, 20)])]},
    {"name": "Chennai Biryani House — Mylapore", "cuisine_type": "Biryani, North Indian",
     "city": "Chennai", "area": "Mylapore", "address": "22 Luz Church Road, Mylapore, Chennai 600004",
     "phone": "+914442345682", "is_veg": False, "owner_email": "owner@nahiq.demo",
     "latitude": 13.0339, "longitude": 80.2619,
     "fssai_license_number": "10012043001239", "fssai_valid_until": date(2027, 12, 31),
     "gstin": "33FFFFF0000F1Z5",
     "menu": [("Biryani", [("Chicken Biryani", 18000, 25), ("Veg Biryani", 14000, 20)]),
              ("Starters", [("Chicken 65", 16000, 15)])]},
    {"name": "Anjappar Chettinad — Nungambakkam", "cuisine_type": "Chettinad, South Indian",
     "city": "Chennai", "area": "Nungambakkam", "address": "5 Valluvar Kottam High Road, Nungambakkam, Chennai 600034",
     "phone": "+914442345683", "is_veg": False, "owner_email": "owner.dosa@nahiq.demo",
     "latitude": 13.0569, "longitude": 80.2425,
     "fssai_license_number": "10012043001240", "fssai_valid_until": date(2027, 12, 31),
     "gstin": "33GGGGG0000G1Z5",
     "menu": [("Chettinad", [("Chettinad Chicken", 22000, 25), ("Karaikudi Mutton", 26000, 30)]),
              ("Tiffin", [("Parotta (2 pc)", 8000, 10)])]},
    {"name": "Madras Coffee House — Besant Nagar", "cuisine_type": "Cafe, Beverages, Desserts",
     "city": "Chennai", "area": "Besant Nagar", "address": "3 Beach Road, Besant Nagar, Chennai 600090",
     "phone": "+914442345684", "is_veg": True, "owner_email": "owner.dosa@nahiq.demo",
     "latitude": 13.0003, "longitude": 80.2667,
     "fssai_license_number": "10012043001241", "fssai_valid_until": date(2027, 3, 31),
     "gstin": "33HHHHH0000H1Z5",
     "menu": [("Beverages", [("Filter Coffee", 2500, 5), ("Mango Lassi", 6000, 5)]),
              ("Desserts", [("Gulab Jamun (2 pc)", 5000, 5)])]},
]

# ---------- Phase 2 — real food photography for seed/demo data ----------
# Every URL below was verified to return HTTP 200 (2026-12-06, HEAD
# requests). Each dish name maps to one matching photo; the same dish at
# different restaurants shares its photo (it is the same food), but no
# unrelated dish reuses another dish's photo. Unsplash CDN URLs
# (images.unsplash.com) — stable, hotlinkable, no key needed.
_U = "https://images.unsplash.com/"
DISH_IMAGES = {
    "Idli (2 pc) with Sambar": _U + "photo-1589301760014-d929f3979dbc?w=800&q=80",
    "Dosa — Plain": _U + "photo-1541518763669-27fef04b14ea?w=800&q=80",
    "Masala Dosa": _U + "photo-1630383249896-424e482df921?w=800&q=80",
    "Pongal": _U + "photo-1631515243349-e0cb75fb8d3a?w=800&q=80",
    "Filter Coffee": _U + "photo-1509042239860-f550ce710b93?w=800&q=80",
    "South Indian Meals": _U + "photo-1589302168068-964664d93dc0?w=800&q=80",
    "Curd Rice": _U + "photo-1546833999-b9f581a1996d?w=800&q=80",
    "Lemon Rice": _U + "photo-1476224203421-9ac39bcb3327?w=800&q=80",
    "Chicken Biryani": _U + "photo-1563379091339-03b21ab4a4f8?w=800&q=80",
    "Mutton Biryani": _U + "photo-1626777552726-4a6b54c97e46?w=800&q=80",
    "Veg Biryani": _U + "photo-1610192244261-3f33de3f55e4?w=800&q=80",
    "Egg Biryani": _U + "photo-1606755962773-d324e0a13086?w=800&q=80",
    "Chicken 65": _U + "photo-1603360946369-dc9bb6258143?w=800&q=80",
    "Mutton Chukka": _U + "photo-1599487488170-d11ec9c172f0?w=800&q=80",
    "Onion Dosa": _U + "photo-1626074353765-517a681e40be?w=800&q=80",
    "Cheese Dosa": _U + "photo-1596797038530-2c107229654b?w=800&q=80",
    "Rava Dosa": _U + "photo-1606491956689-2ea866880c84?w=800&q=80",
    "Uttapam": _U + "photo-1626082927389-6cd097cdc6ec?w=800&q=80",
    "Mango Lassi": _U + "photo-1625398407796-82650a8c135f?w=800&q=80",
    "Buttermilk": _U + "photo-1610057099443-fde8c4d50f91?w=800&q=80",
    "Chettinad Chicken": _U + "photo-1565557623262-b51c2513a641?w=800&q=80",
    "Karaikudi Mutton": _U + "photo-1559847844-5315695dadae?w=800&q=80",
    "Parotta (2 pc)": _U + "photo-1604908176997-125f25cc6f3d?w=800&q=80",
    "Gulab Jamun (2 pc)": _U + "photo-1567620905732-2d1ec7ab7445?w=800&q=80",
}
RESTAURANT_IMAGES = {
    "Annam Veg Restaurant — T. Nagar": _U + "photo-1552566626-52f8b828add9?w=800&q=80",
    "Buhari Biryani House — Anna Nagar": _U + "photo-1517248135467-4c7edcad34c4?w=800&q=80",
    "Dosa Junction — Velachery": _U + "photo-1555396273-367ea4eb4db5?w=800&q=80",
    "Anbu Tiffin Centre — Coimbatore": _U + "photo-1589302168068-964664d93dc0?w=800&q=80",
    "Sangeetha Veg — Adyar": _U + "photo-1567337710282-00832b415979?w=800&q=80",
    "Chennai Biryani House — Mylapore": _U + "photo-1563379091339-03b21ab4a4f8?w=800&q=80",
    "Anjappar Chettinad — Nungambakkam": _U + "photo-1599487488170-d11ec9c172f0?w=800&q=80",
    "Madras Coffee House — Besant Nagar": _U + "photo-1509042239860-f550ce710b93?w=800&q=80",
}


# KAM demo portfolio: the first two Chennai restaurants.
KAM_MAPPED = ["Annam Veg Restaurant — T. Nagar", "Buhari Biryani House — Anna Nagar"]

DEMO_USERS = [
    # (email, phone, full_name, role, city_name or None)
    ("dev@nahiq.demo", "+919840000000", "NahiQ Developer", "super_admin", None),
    ("manager.chennai@nahiq.demo", "+919840000002", "Chennai City Manager", "city_manager", "Chennai"),
    ("kam.chennai@nahiq.demo", "+919840000003", "Chennai Key Accounts", "key_account_manager", None),
    ("owner@nahiq.demo", "+919840000001", "Demo Owner", "shop_owner", None),
    ("owner.dosa@nahiq.demo", "+919840000004", "Dosa Junction Owner", "shop_owner", None),
    ("owner.anbu@nahiq.demo", "+919840000005", "Anbu Tiffin Owner", "shop_owner", None),
    ("customer@nahiq.demo", "+919840000006", "Demo Customer", "customer", None),
]


def ensure_plans(db: Session):
    """Upsert launch plans by code (and by legacy name for pre-Phase-2 rows,
    e.g. 'Premium' -> 'Pro'). Re-running updates prices, so a price change
    in the seed data flows into billing — billing reads the DB row."""
    for code, name, monthly, annual, recommended, ent in PLANS:
        plan = db.query(SubscriptionPlan).filter_by(code=code).first()
        if not plan:
            legacy = "Premium" if name == "Pro" else name
            plan = db.query(SubscriptionPlan).filter_by(name=legacy).first()
        if not plan:
            plan = SubscriptionPlan(name=name)
            db.add(plan)
        plan.code = code
        plan.name = name
        plan.price_paise = monthly
        plan.monthly_price_paise = monthly
        plan.annual_price_paise = annual
        plan.is_recommended = recommended
        plan.entitlements = json.dumps(ent)
        plan.max_outlets = ent["max_outlets"]
        plan.max_menu_items = ent["max_menu_items"]
        plan.features = json.dumps(PLAN_FEATURES[code])
        plan.is_active = True
        db.flush()
    # Addons flag (Phase 2, default off) — platform_settings row.
    from app.models import PlatformSetting
    if not db.query(PlatformSetting).filter_by(key="addons_enabled").first():
        db.add(PlatformSetting(key="addons_enabled", value="false",
                               description="Promotions add-ons (featured/zone/sponsored) — admin feature flag, off by default"))
        db.flush()


def ensure_cities(db: Session) -> dict[str, City]:
    cities = {}
    for name in ("Chennai", "Coimbatore"):
        city = db.query(City).filter_by(name=name).first()
        if not city:
            city = City(name=name, state="Tamil Nadu")
            db.add(city)
            db.flush()
        cities[name] = city
    return cities


def ensure_demo_users(db: Session, cities: dict[str, City]) -> dict[str, User]:
    users = {}
    for email, phone, full_name, role, city_name in DEMO_USERS:
        user = db.query(User).filter_by(email=email).first()
        if not user:
            user = User(email=email, phone=phone,
                        password_hash=hash_password(DEMO_PASSWORD),
                        full_name=full_name, role=role,
                        city_id=cities[city_name].id if city_name else None,
                        is_verified=True)
            db.add(user)
            db.flush()
        else:
            # Keep the demo account's role/city in sync if the seed is re-run
            # after the role model changed (old seeds had restaurant_owner).
            user.role = role
            user.city_id = cities[city_name].id if city_name else None
            db.flush()
        users[email] = user
    return users


def seed_demo(db: Session) -> dict:
    ensure_plans(db)
    cities = ensure_cities(db)
    users = ensure_demo_users(db, cities)
    created = 0
    kam = users["kam.chennai@nahiq.demo"]
    for r in RESTAURANTS:
        if db.query(Restaurant).filter_by(name=r["name"]).first():
            continue
        owner = users[r["owner_email"]]
        rest = Restaurant(owner_id=owner.id, name=r["name"], cuisine_type=r["cuisine_type"],
                          city=r["city"], city_id=cities[r["city"]].id,
                          area=r["area"], address=r["address"],
                          phone=r["phone"], is_veg=r["is_veg"], is_verified=True,
                          verification_status="approved",
                          image_url=RESTAURANT_IMAGES.get(r["name"]),
                          fssai_license_number=r.get("fssai_license_number"),
                          fssai_valid_until=r.get("fssai_valid_until"),
                          gstin=r.get("gstin"),
                          latitude=r.get("latitude"), longitude=r.get("longitude"),
                          avg_prep_time_minutes=20, default_slot_capacity=10)
        db.add(rest)
        db.flush()
        db.add(RestaurantUser(restaurant_id=rest.id, user_id=owner.id, role="owner"))
        for dow in range(7):
            db.add(RestaurantHour(restaurant_id=rest.id, day_of_week=dow,
                                  open_time="10:00", close_time="22:00"))
        db.add(SlotCapacity(restaurant_id=rest.id, capacity=10))
        for cat_name, items in r["menu"]:
            cat = MenuCategory(restaurant_id=rest.id, name=cat_name)
            db.add(cat)
            db.flush()
            for name, price, prep in items:
                db.add(MenuItem(restaurant_id=rest.id, category_id=cat.id, name=name,
                                price_paise=price, is_veg=r["is_veg"], prep_time_minutes=prep,
                                image_url=DISH_IMAGES.get(name)))
        created += 1
    # KAM portfolio (idempotent).
    dev = users["dev@nahiq.demo"]
    for name in KAM_MAPPED:
        rest = db.query(Restaurant).filter_by(name=name).first()
        if rest and not db.query(KAMRestaurantMapping).filter_by(
                kam_user_id=kam.id, restaurant_id=rest.id).first():
            db.add(KAMRestaurantMapping(kam_user_id=kam.id, restaurant_id=rest.id,
                                        assigned_by=dev.id))
    db.commit()
    return {"created_restaurants": created, "plans": len(PLANS),
            "demo_users": [u[0] for u in DEMO_USERS]}
