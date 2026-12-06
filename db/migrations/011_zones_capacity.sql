-- 011_zones_capacity.sql — Phase 1 zones, kitchen capacity, prep rules,
-- scheduled pickup reservations, hashed pickup verification.
-- Run after 010_customisation.sql. Postgres-compatible.
-- Zones are the discovery scope unit (college / IT park / corporate /
-- food court); restaurants map to zones via restaurant_zones.

CREATE TABLE IF NOT EXISTS zones (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL UNIQUE,
    type VARCHAR(20) NOT NULL DEFAULT 'other',  -- college|it_park|corporate|food_court|other
    city VARCHAR(100),
    area VARCHAR(100),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    pickup_points JSONB,
    operating_rules JSONB,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_zones_city ON zones (city);
CREATE INDEX IF NOT EXISTS idx_zones_type ON zones (type);

CREATE TABLE IF NOT EXISTS restaurant_zones (
    id VARCHAR(36) PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    zone_id VARCHAR(36) NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (restaurant_id, zone_id)
);
CREATE INDEX IF NOT EXISTS idx_restaurant_zones_zone ON restaurant_zones (zone_id);

CREATE TABLE IF NOT EXISTS kitchen_capacity (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL UNIQUE REFERENCES restaurants(id) ON DELETE CASCADE,
    max_concurrent_orders INTEGER NOT NULL DEFAULT 10,
    max_orders_per_15min INTEGER NOT NULL DEFAULT 5,
    staff_count INTEGER NOT NULL DEFAULT 2,
    counter_count INTEGER NOT NULL DEFAULT 1,
    busy_mode BOOLEAN NOT NULL DEFAULT FALSE,
    ordering_paused BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prep_time_rules (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE CASCADE,
    category VARCHAR(255),
    base_prep_minutes INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prep_time_rules_restaurant ON prep_time_rules (restaurant_id);

-- Capacity reserved by a scheduled (future) pickup order, per 15-min window.
CREATE TABLE IF NOT EXISTS scheduled_pickup_reservations (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    slot_start TIMESTAMPTZ NOT NULL,
    capacity_reserved INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'reserved',  -- reserved|released|fulfilled
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_scheduled_pickup_reservations_slot
    ON scheduled_pickup_reservations (restaurant_id, slot_start);

-- order_status_history already exists (see models.py); keep the migration
-- idempotent for fresh Postgres setups that run migrations only.
CREATE TABLE IF NOT EXISTS order_status_history (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status VARCHAR(50),
    to_status VARCHAR(50) NOT NULL,
    changed_by INTEGER REFERENCES users(id),
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON order_status_history (order_id);

-- Hashed single-use Quick Pickup Pass: only SHA-256 hashes are stored;
-- the raw QR token / OTP is shown once (to the customer) and never stored.
CREATE TABLE IF NOT EXISTS pickup_passes (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    qr_token_hash VARCHAR(64),
    otp_hash VARCHAR(64),
    method VARCHAR(20) NOT NULL DEFAULT 'otp',  -- otp|qr
    used_at TIMESTAMPTZ,
    verified_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pickup_passes_order ON pickup_passes (order_id);

-- Quick Pickup / scheduled mode on the order itself.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_mode VARCHAR(20) NOT NULL DEFAULT 'quick';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_pickup_at TIMESTAMPTZ;
