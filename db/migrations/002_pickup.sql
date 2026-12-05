-- NahiQ — 002_pickup.sql
-- Pickup engine: slots, per-slot capacity overrides, reservations,
-- pickup OTP tokens and verifications. Apply after 001_init.sql.
-- (orders.pickup_slot_id references pickup_slots; the column is created in
-- 001 without an FK and the FK is added here. Migrations are Postgres-only;
-- local SQLite dev uses SQLAlchemy create_all instead, never these files.)

CREATE TABLE IF NOT EXISTS pickup_slots (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    outlet_id INTEGER REFERENCES restaurant_outlets(id),
    date DATE NOT NULL,
    start_time VARCHAR(5) NOT NULL,
    end_time VARCHAR(5) NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 10 CHECK (capacity >= 0),
    reserved_count INTEGER NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_pickup_slots_rest_date_start UNIQUE (restaurant_id, date, start_time)
);
CREATE INDEX IF NOT EXISTS ix_pickup_slots_rest_date ON pickup_slots (restaurant_id, date);

-- Backfill the orders -> pickup_slots FK.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_pickup_slot'
    ) THEN
        ALTER TABLE orders ADD CONSTRAINT fk_orders_pickup_slot
            FOREIGN KEY (pickup_slot_id) REFERENCES pickup_slots(id);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS slot_capacity (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    day_of_week INTEGER CHECK (day_of_week BETWEEN 0 AND 6),
    slot_start VARCHAR(5),
    capacity INTEGER NOT NULL DEFAULT 10 CHECK (capacity >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_slot_capacity_rest ON slot_capacity (restaurant_id);

CREATE TABLE IF NOT EXISTS pickup_reservations (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    slot_id INTEGER NOT NULL REFERENCES pickup_slots(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'reserved'
        CHECK (status IN ('reserved','released','fulfilled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_pickup_reservations_order_slot UNIQUE (order_id, slot_id)
);
CREATE INDEX IF NOT EXISTS ix_pickup_reservations_slot ON pickup_reservations (slot_id);

CREATE TABLE IF NOT EXISTS pickup_tokens (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    code VARCHAR(10) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_pickup_tokens_order ON pickup_tokens (order_id);

CREATE TABLE IF NOT EXISTS pickup_verifications (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    token_id INTEGER REFERENCES pickup_tokens(id),
    verified_by INTEGER REFERENCES users(id),
    method VARCHAR(50) NOT NULL DEFAULT 'otp',
    verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_pickup_verifications_order ON pickup_verifications (order_id);
