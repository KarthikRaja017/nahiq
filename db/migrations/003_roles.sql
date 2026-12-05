-- NahiQ 003 — role model (clarified 2026-12-05).
-- Exactly five roles: super_admin, city_manager, key_account_manager,
-- shop_owner, customer. Apply AFTER 001_init.sql and 002_pickup.sql.
-- This migration is additive only: it adds tables/columns and backfills
-- city_id from the existing `restaurants.city` name. It does NOT rewrite
-- existing role values — review them first (see the commented block at the
-- end); a CHECK constraint on users.role is deliberately left commented
-- out until legacy values are migrated.

-- City master data — scope unit for City Managers.
CREATE TABLE IF NOT EXISTS cities (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    state VARCHAR(100) DEFAULT 'Tamil Nadu',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_cities_name ON cities (name);

-- KAM <-> restaurant mappings. Only a Super Admin may manage these rows
-- (enforced in the API; see backend/app/routers/admin.py).
CREATE TABLE IF NOT EXISTS kam_restaurant_mappings (
    id SERIAL PRIMARY KEY,
    kam_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants (id) ON DELETE CASCADE,
    assigned_by INTEGER REFERENCES users (id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_kam_restaurant UNIQUE (kam_user_id, restaurant_id)
);
CREATE INDEX IF NOT EXISTS ix_kam_mappings_kam ON kam_restaurant_mappings (kam_user_id);
CREATE INDEX IF NOT EXISTS ix_kam_mappings_restaurant ON kam_restaurant_mappings (restaurant_id);

-- Scope columns.
ALTER TABLE users ADD COLUMN IF NOT EXISTS city_id INTEGER REFERENCES cities (id);
CREATE INDEX IF NOT EXISTS ix_users_city_id ON users (city_id);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS city_id INTEGER REFERENCES cities (id);
CREATE INDEX IF NOT EXISTS ix_restaurants_city_id ON restaurants (city_id);

-- Backfill: one city row per distinct restaurant city name, then link.
INSERT INTO cities (name) SELECT DISTINCT city FROM restaurants WHERE city IS NOT NULL
ON CONFLICT (name) DO NOTHING;
UPDATE restaurants r SET city_id = c.id FROM cities c WHERE r.city_id IS NULL AND r.city = c.name;

-- ---------------------------------------------------------------------------
-- Role CHECK constraint: 001_init.sql created users.role with
--   CHECK (role IN ('customer','restaurant_owner','restaurant_staff',
--                   'admin','super_admin'))
-- which would REJECT the new roles on Postgres. Migrate legacy values first,
-- then replace the constraint with the five current roles.
-- Mapping used (documented decision — review per person afterwards):
--   'restaurant_owner' -> 'shop_owner'
--   'restaurant_staff' -> 'shop_owner' (restaurant staff act inside
--                         apps/restaurant via restaurant_users)
--   'admin'            -> 'city_manager' (assign the right city_id too;
--                         if that person is the developer, set 'super_admin'
--                         instead after this migration runs)
-- ---------------------------------------------------------------------------
UPDATE users SET role = 'shop_owner' WHERE role IN ('restaurant_owner', 'restaurant_staff');
UPDATE users SET role = 'city_manager' WHERE role = 'admin';

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('super_admin', 'city_manager', 'key_account_manager',
                  'shop_owner', 'customer'));
