-- NahiQ Milestone 4 — location-based discovery.
-- latitude/longitude columns already exist (001_init.sql); this migration
-- adds geo indexes and backfills real Chennai coordinates for the seed
-- restaurants so nearby / along-route discovery works on an existing DB.
-- Portable: plain SQL, runs on Postgres (Supabase) and SQLite.
-- Apply AFTER 001_init.sql, 002_pickup.sql and 003_roles.sql.

CREATE INDEX IF NOT EXISTS ix_restaurants_lat_lng ON restaurants (latitude, longitude);
CREATE INDEX IF NOT EXISTS ix_restaurants_geo_discovery
    ON restaurants (is_verified, is_active, latitude, longitude);
CREATE INDEX IF NOT EXISTS ix_outlets_lat_lng ON restaurant_outlets (latitude, longitude);

-- Backfill coordinates for the demo restaurants (WGS-84, verified areas).
UPDATE restaurants SET latitude = 13.0419, longitude = 80.2341
 WHERE name LIKE '%Annam%' AND latitude IS NULL;   -- T. Nagar
UPDATE restaurants SET latitude = 13.0850, longitude = 80.2101
 WHERE name LIKE '%Buhari%' AND latitude IS NULL;  -- Anna Nagar
UPDATE restaurants SET latitude = 12.9815, longitude = 80.2180
 WHERE name LIKE '%Dosa Junction%' AND latitude IS NULL;  -- Velachery
UPDATE restaurants SET latitude = 11.0168, longitude = 76.9558
 WHERE name LIKE '%Anbu%' AND latitude IS NULL;    -- RS Puram, Coimbatore
