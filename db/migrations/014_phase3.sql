-- 014_phase3.sql — Phase 3 (Differentiation): advanced kitchen capacity,
-- group ordering, structured zone pickup points, targeted promotions,
-- campaign attribution on orders, zone banner.
-- Run after 013_phase2_growth.sql. Postgres-compatible (SQLite-tolerant).

-- ---------- Kitchen capacity: staff throughput + busy/pause reasons ----------
ALTER TABLE kitchen_capacity ADD COLUMN IF NOT EXISTS throughput_prep_minutes_per_staff_15min INTEGER NOT NULL DEFAULT 30;
ALTER TABLE kitchen_capacity ADD COLUMN IF NOT EXISTS busy_reason TEXT;
ALTER TABLE kitchen_capacity ADD COLUMN IF NOT EXISTS pause_message TEXT;

-- ---------- Targeted (lapsed / inactive) promotions on offers ----------
-- target_audience: all|lapsed|inactive
--   lapsed   — customer has ordered before AND last order was at least
--              min_inactive_days ago.
--   inactive — customer has no (non-cancelled) order in the last
--              min_inactive_days (includes customers who never ordered).
ALTER TABLE offers ADD COLUMN IF NOT EXISTS target_audience VARCHAR(20) NOT NULL DEFAULT 'all';
ALTER TABLE offers ADD COLUMN IF NOT EXISTS min_inactive_days INTEGER NOT NULL DEFAULT 14;

-- ---------- Campaign attribution (honest rule, see services/advertising.py) ----------
-- An order is attributed to a campaign ONLY when the ordering customer
-- recorded an impression/click/menu_visit for that campaign on the same
-- UTC calendar day, before the order was placed. Set server-side at order
-- creation; never set from the client.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS attributed_campaign_id INTEGER REFERENCES ad_campaigns(id) ON DELETE SET NULL;

-- ---------- Zone banner image (reuse of the image system: ImageAsset kind=zone
-- remains the canonical store; this column is a simple URL shortcut) ----------
ALTER TABLE zones ADD COLUMN IF NOT EXISTS banner_image_url VARCHAR(500);

-- ---------- Structured zone pickup points ----------
CREATE TABLE IF NOT EXISTS zone_pickup_points (
    id VARCHAR(36) PRIMARY KEY,
    zone_id VARCHAR(36) NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    instructions TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_zone_pickup_points_zone ON zone_pickup_points (zone_id);

-- ---------- Group orders ----------
-- Status: OPEN -> LOCKED (organiser checks out) -> the created order then
-- follows the normal order flow (Placed -> Accepted -> ...).
-- View is public (token link); adding items requires login; checkout is
-- organiser-only and the organiser pays once for the whole group.
CREATE TABLE IF NOT EXISTS group_orders (
    id SERIAL PRIMARY KEY,
    token VARCHAR(64) NOT NULL UNIQUE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    organiser_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255),
    deadline_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',  -- OPEN|LOCKED|CANCELLED
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_group_orders_token ON group_orders (token);
CREATE INDEX IF NOT EXISTS idx_group_orders_organiser ON group_orders (organiser_id);

CREATE TABLE IF NOT EXISTS group_order_items (
    id SERIAL PRIMARY KEY,
    group_order_id INTEGER NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    item_name_snapshot VARCHAR(255) NOT NULL,
    unit_price_paise INTEGER NOT NULL,  -- price at add time (display); checkout re-prices server-side
    quantity INTEGER NOT NULL DEFAULT 1,
    customisations TEXT,  -- JSON string, validated server-side like a normal order
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_group_order_items_group ON group_order_items (group_order_id);
