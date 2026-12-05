-- NahiQ demo seed — same data as POST /api/v1/seed (backend).
-- Apply AFTER 001_init.sql, 002_pickup.sql and 003_roles.sql.
-- NOTE: the demo password hash below is bcrypt of "demo1234" (demo only —
-- replace before any real use). All demo accounts share password demo1234.
--
-- Role model (clarified 2026-12-05):
--   dev@nahiq.demo             super_admin          (developer / platform owner)
--   manager.chennai@nahiq.demo city_manager         (Chennai)
--   kam.chennai@nahiq.demo     key_account_manager  (mapped to Annam Veg + Buhari)
--   owner@nahiq.demo           shop_owner           (Annam Veg + Buhari)
--   owner.dosa@nahiq.demo      shop_owner           (Dosa Junction)
--   owner.anbu@nahiq.demo      shop_owner           (Anbu Tiffin Centre, Coimbatore)
--   customer@nahiq.demo        customer

-- Cities (master data).
INSERT INTO cities (name, state) VALUES
  ('Chennai', 'Tamil Nadu'),
  ('Coimbatore', 'Tamil Nadu')
ON CONFLICT (name) DO NOTHING;

-- Subscription plans (DB-driven, not hardcoded) — launch pricing, Phase 2.
-- Starter ₹299/mo (₹2,990/yr), Growth ₹599/mo (₹5,990/yr, recommended),
-- Pro ₹999/mo (₹9,990/yr). Same data as backend/app/services/seed_service.py.
INSERT INTO subscription_plans (name, code, price_paise, monthly_price_paise, annual_price_paise,
    is_recommended, entitlements, max_outlets, max_menu_items, features, billing_interval) VALUES
  ('Starter', 'starter', 29900, 29900, 299000, FALSE,
   '{"max_outlets":1,"staff_accounts":false,"coupons":false,"busy_mode":false,"csv_export":false,"priority_support":false,"multi_counter":false,"max_menu_items":100}',
   1, 100, '["1 outlet","100 menu items","Pickup slots","Basic analytics"]', 'monthly'),
  ('Growth', 'growth', 59900, 59900, 599000, TRUE,
   '{"max_outlets":3,"staff_accounts":false,"coupons":true,"busy_mode":true,"csv_export":false,"priority_support":false,"multi_counter":true,"max_menu_items":500}',
   3, 500, '["3 outlets","500 menu items","Pickup slots","Advanced analytics","Offers","Busy mode","Multi-counter"]', 'monthly'),
  ('Pro', 'pro', 99900, 99900, 999000, FALSE,
   '{"max_outlets":10,"staff_accounts":true,"coupons":true,"busy_mode":true,"csv_export":true,"priority_support":true,"multi_counter":true,"max_menu_items":2000}',
   10, 2000, '["10 outlets","Unlimited menu items","Pickup slots","Advanced analytics","Offers","Priority support","Staff accounts","CSV export"]', 'monthly')
ON CONFLICT (name) DO UPDATE SET
  code = EXCLUDED.code, price_paise = EXCLUDED.price_paise,
  monthly_price_paise = EXCLUDED.monthly_price_paise,
  annual_price_paise = EXCLUDED.annual_price_paise,
  is_recommended = EXCLUDED.is_recommended, entitlements = EXCLUDED.entitlements,
  max_outlets = EXCLUDED.max_outlets, max_menu_items = EXCLUDED.max_menu_items,
  features = EXCLUDED.features;

-- Demo users (password: demo1234 — bcrypt hash, demo only).
INSERT INTO users (email, phone, password_hash, full_name, role, city_id, is_verified) VALUES
  ('dev@nahiq.demo', '+919840000000',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'NahiQ Developer', 'super_admin', NULL, TRUE),
  ('manager.chennai@nahiq.demo', '+919840000002',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'Chennai City Manager', 'city_manager',
   (SELECT id FROM cities WHERE name = 'Chennai'), TRUE),
  ('kam.chennai@nahiq.demo', '+919840000003',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'Chennai Key Accounts', 'key_account_manager', NULL, TRUE),
  ('owner@nahiq.demo', '+919840000001',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'Demo Owner', 'shop_owner', NULL, TRUE),
  ('owner.dosa@nahiq.demo', '+919840000004',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'Dosa Junction Owner', 'shop_owner', NULL, TRUE),
  ('owner.anbu@nahiq.demo', '+919840000005',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'Anbu Tiffin Owner', 'shop_owner', NULL, TRUE),
  ('customer@nahiq.demo', '+919840000006',
   '$2b$12$wv1wghbzqeUtCtdjKYCQReZctDGGhdxCeLzxYw0Hm1WtsPuFlZLwu',
   'Demo Customer', 'customer', NULL, TRUE)
ON CONFLICT (email) DO NOTHING;

-- Demo restaurants (owner + city per restaurant). Coordinates are real
-- Chennai WGS-84 points (Milestone 4 — location discovery).
INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Annam Veg Restaurant — T. Nagar', 'South Indian, Veg', 'Chennai', c.id, 'T. Nagar',
       '12 Usman Road, T. Nagar, Chennai 600017', '+914442345678', TRUE, TRUE, 20, 10, 13.0419, 80.2341
FROM users u, cities c WHERE u.email = 'owner@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Buhari Biryani House — Anna Nagar', 'Biryani, North Indian', 'Chennai', c.id, 'Anna Nagar',
       '45 2nd Avenue, Anna Nagar, Chennai 600040', '+914442345679', FALSE, TRUE, 25, 10, 13.0850, 80.2101
FROM users u, cities c WHERE u.email = 'owner@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Dosa Junction — Velachery', 'South Indian, Dosa, Fast Food', 'Chennai', c.id, 'Velachery',
       '8 Velachery Main Road, Velachery, Chennai 600042', '+914442345680', TRUE, TRUE, 15, 10, 12.9815, 80.2180
FROM users u, cities c WHERE u.email = 'owner.dosa@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Anbu Tiffin Centre — Coimbatore', 'South Indian, Veg', 'Coimbatore', c.id, 'RS Puram',
       '21 DB Road, RS Puram, Coimbatore 641002', '+914224567890', TRUE, TRUE, 20, 10, 11.0168, 76.9558
FROM users u, cities c WHERE u.email = 'owner.anbu@nahiq.demo' AND c.name = 'Coimbatore'
ON CONFLICT DO NOTHING;

-- Extra Chennai restaurants (Milestone 4) so radius/route results are
-- meaningful — spread across Adyar, Mylapore, Nungambakkam, Besant Nagar.
INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Sangeetha Veg — Adyar', 'South Indian, Veg', 'Chennai', c.id, 'Adyar',
       '14 LB Road, Adyar, Chennai 600020', '+914442345681', TRUE, TRUE, 20, 10, 13.0067, 80.2570
FROM users u, cities c WHERE u.email = 'owner@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Chennai Biryani House — Mylapore', 'Biryani, North Indian', 'Chennai', c.id, 'Mylapore',
       '22 Luz Church Road, Mylapore, Chennai 600004', '+914442345682', FALSE, TRUE, 25, 10, 13.0339, 80.2619
FROM users u, cities c WHERE u.email = 'owner@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Anjappar Chettinad — Nungambakkam', 'Chettinad, South Indian', 'Chennai', c.id, 'Nungambakkam',
       '5 Valluvar Kottam High Road, Nungambakkam, Chennai 600034', '+914442345683', FALSE, TRUE, 25, 10, 13.0569, 80.2425
FROM users u, cities c WHERE u.email = 'owner.dosa@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

INSERT INTO restaurants (owner_id, name, cuisine_type, city, city_id, area, address, phone, is_veg, is_verified, avg_prep_time_minutes, default_slot_capacity, latitude, longitude)
SELECT u.id, 'Madras Coffee House — Besant Nagar', 'Cafe, Beverages, Desserts', 'Chennai', c.id, 'Besant Nagar',
       '3 Beach Road, Besant Nagar, Chennai 600090', '+914442345684', TRUE, TRUE, 15, 10, 13.0003, 80.2667
FROM users u, cities c WHERE u.email = 'owner.dosa@nahiq.demo' AND c.name = 'Chennai'
ON CONFLICT DO NOTHING;

-- FSSAI backfill (004_compliance_and_billing.sql): plausible demo values —
-- 14-digit licence numbers, a future expiry, approved status (these demo
-- restaurants were verified before the compliance columns existed).
UPDATE restaurants SET fssai_license_number = '10012043001234', fssai_valid_until = '2027-12-31',
  gstin = '33AAAAA0000A1Z5', verification_status = 'approved' WHERE name LIKE '%Annam%';
UPDATE restaurants SET fssai_license_number = '10012043001235', fssai_valid_until = '2027-12-31',
  gstin = '33BBBBB0000B1Z5', verification_status = 'approved' WHERE name LIKE '%Buhari%';
UPDATE restaurants SET fssai_license_number = '10012043001236', fssai_valid_until = '2027-06-30',
  gstin = '33CCCCC0000C1Z5', verification_status = 'approved' WHERE name LIKE '%Dosa Junction%';
UPDATE restaurants SET fssai_license_number = '10012043001237', fssai_valid_until = '2027-12-31',
  gstin = '33DDDDD0000D1Z5', verification_status = 'approved' WHERE name LIKE '%Anbu%';
UPDATE restaurants SET fssai_license_number = '10012043001238', fssai_valid_until = '2027-09-30',
  gstin = '33EEEEE0000E1Z5', verification_status = 'approved' WHERE name LIKE '%Sangeetha%';
UPDATE restaurants SET fssai_license_number = '10012043001239', fssai_valid_until = '2027-12-31',
  gstin = '33FFFFF0000F1Z5', verification_status = 'approved' WHERE name LIKE '%Chennai Biryani House%';
UPDATE restaurants SET fssai_license_number = '10012043001240', fssai_valid_until = '2027-12-31',
  gstin = '33GGGGG0000G1Z5', verification_status = 'approved' WHERE name LIKE '%Anjappar%';
UPDATE restaurants SET fssai_license_number = '10012043001241', fssai_valid_until = '2027-03-31',
  gstin = '33HHHHH0000H1Z5', verification_status = 'approved' WHERE name LIKE '%Madras Coffee House%';

-- Owner membership + hours (10:00-22:00, every day) + default capacity.
INSERT INTO restaurant_users (restaurant_id, user_id, role)
SELECT r.id, r.owner_id, 'owner' FROM restaurants r
ON CONFLICT DO NOTHING;

INSERT INTO restaurant_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT r.id, d, '10:00', '22:00' FROM restaurants r
CROSS JOIN generate_series(0, 6) AS d
ON CONFLICT DO NOTHING;

INSERT INTO slot_capacity (restaurant_id, capacity)
SELECT id, 10 FROM restaurants
ON CONFLICT DO NOTHING;

-- KAM portfolio: kam.chennai maps to Annam Veg + Buhari (NOT Dosa Junction).
INSERT INTO kam_restaurant_mappings (kam_user_id, restaurant_id, assigned_by)
SELECT k.id, r.id, d.id FROM users k, restaurants r, users d
WHERE k.email = 'kam.chennai@nahiq.demo' AND d.email = 'dev@nahiq.demo'
  AND (r.name LIKE '%Annam%' OR r.name LIKE '%Buhari%')
ON CONFLICT DO NOTHING;

-- Menus (categories + items, prices in paise).
-- Annam Veg Restaurant — T. Nagar
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Tiffin' FROM restaurants WHERE name LIKE '%Annam%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Meals' FROM restaurants WHERE name LIKE '%Annam%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Tiffin',
     (VALUES ('Idli (2 pc) with Sambar', 4000, 10), ('Dosa — Plain', 6000, 12),
             ('Masala Dosa', 9000, 15), ('Pongal', 7000, 12), ('Filter Coffee', 2500, 5)) AS v(name, price, prep)
WHERE r.name LIKE '%Annam%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Meals',
     (VALUES ('South Indian Meals', 12000, 20), ('Curd Rice', 8000, 10), ('Lemon Rice', 7500, 10)) AS v(name, price, prep)
WHERE r.name LIKE '%Annam%';

-- Buhari Biryani House — Anna Nagar
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Biryani' FROM restaurants WHERE name LIKE '%Buhari%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Starters' FROM restaurants WHERE name LIKE '%Buhari%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, FALSE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Biryani',
     (VALUES ('Chicken Biryani', 18000, 25), ('Mutton Biryani', 24000, 30),
             ('Veg Biryani', 14000, 20), ('Egg Biryani', 12000, 20)) AS v(name, price, prep)
WHERE r.name LIKE '%Buhari%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, FALSE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Starters',
     (VALUES ('Chicken 65', 16000, 15), ('Mutton Chukka', 22000, 20)) AS v(name, price, prep)
WHERE r.name LIKE '%Buhari%';

-- Dosa Junction — Velachery
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Dosa' FROM restaurants WHERE name LIKE '%Dosa Junction%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Beverages' FROM restaurants WHERE name LIKE '%Dosa Junction%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Dosa',
     (VALUES ('Onion Dosa', 8000, 12), ('Cheese Dosa', 11000, 15),
             ('Rava Dosa', 10000, 15), ('Uttapam', 9000, 15)) AS v(name, price, prep)
WHERE r.name LIKE '%Dosa Junction%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Beverages',
     (VALUES ('Mango Lassi', 6000, 5), ('Buttermilk', 3000, 5)) AS v(name, price, prep)
WHERE r.name LIKE '%Dosa Junction%';

-- Anbu Tiffin Centre — Coimbatore
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Tiffin' FROM restaurants WHERE name LIKE '%Anbu%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Tiffin',
     (VALUES ('Idli (2 pc) with Sambar', 4000, 10), ('Masala Dosa', 9000, 15),
             ('Filter Coffee', 2500, 5)) AS v(name, price, prep)
WHERE r.name LIKE '%Anbu%';

-- Sangeetha Veg — Adyar
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Tiffin' FROM restaurants WHERE name LIKE '%Sangeetha%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Meals' FROM restaurants WHERE name LIKE '%Sangeetha%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Tiffin',
     (VALUES ('Idli (2 pc) with Sambar', 4000, 10), ('Rava Dosa', 10000, 15),
             ('Filter Coffee', 2500, 5)) AS v(name, price, prep)
WHERE r.name LIKE '%Sangeetha%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Meals',
     (VALUES ('South Indian Meals', 12000, 20)) AS v(name, price, prep)
WHERE r.name LIKE '%Sangeetha%';

-- Chennai Biryani House — Mylapore
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Biryani' FROM restaurants WHERE name LIKE '%Chennai Biryani House%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Starters' FROM restaurants WHERE name LIKE '%Chennai Biryani House%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, FALSE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Biryani',
     (VALUES ('Chicken Biryani', 18000, 25), ('Veg Biryani', 14000, 20)) AS v(name, price, prep)
WHERE r.name LIKE '%Chennai Biryani House%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, FALSE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Starters',
     (VALUES ('Chicken 65', 16000, 15)) AS v(name, price, prep)
WHERE r.name LIKE '%Chennai Biryani House%';

-- Anjappar Chettinad — Nungambakkam
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Chettinad' FROM restaurants WHERE name LIKE '%Anjappar%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Tiffin' FROM restaurants WHERE name LIKE '%Anjappar%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, FALSE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Chettinad',
     (VALUES ('Chettinad Chicken', 22000, 25), ('Karaikudi Mutton', 26000, 30)) AS v(name, price, prep)
WHERE r.name LIKE '%Anjappar%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Tiffin',
     (VALUES ('Parotta (2 pc)', 8000, 10)) AS v(name, price, prep)
WHERE r.name LIKE '%Anjappar%';

-- Madras Coffee House — Besant Nagar
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Beverages' FROM restaurants WHERE name LIKE '%Madras Coffee House%';
INSERT INTO menu_categories (restaurant_id, name) SELECT id, 'Desserts' FROM restaurants WHERE name LIKE '%Madras Coffee House%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Beverages',
     (VALUES ('Filter Coffee', 2500, 5), ('Mango Lassi', 6000, 5)) AS v(name, price, prep)
WHERE r.name LIKE '%Madras Coffee House%';
INSERT INTO menu_items (restaurant_id, category_id, name, price_paise, is_veg, prep_time_minutes)
SELECT r.id, c.id, v.name, v.price, TRUE, v.prep
FROM restaurants r JOIN menu_categories c ON c.restaurant_id = r.id AND c.name = 'Desserts',
     (VALUES ('Gulab Jamun (2 pc)', 5000, 5)) AS v(name, price, prep)
WHERE r.name LIKE '%Madras Coffee House%';
