-- 015_phase4_scale.sql — Phase 4 (Scale): multi-outlet management,
-- advanced reports support, restaurant webhooks + aggregator intake,
-- loyalty points/tiers, automated marketing campaigns.
-- Run after 014_phase3.sql. Postgres-compatible (SQLite-tolerant).

-- ---------- A. Multi-outlet ----------
-- Optional cost price on menu items (margin in item-performance reports
-- only when set; NULL = margin unknown, never assumed).
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS cost_price_paise INTEGER;

-- Per-outlet pickup counter / instructions / capacity (the restaurant
-- itself is outlet #1: its counters live on restaurants/kitchen_capacity).
ALTER TABLE restaurant_outlets ADD COLUMN IF NOT EXISTS pickup_counter VARCHAR(100);
ALTER TABLE restaurant_outlets ADD COLUMN IF NOT EXISTS pickup_instructions TEXT;
ALTER TABLE restaurant_outlets ADD COLUMN IF NOT EXISTS slot_capacity INTEGER NOT NULL DEFAULT 10;
ALTER TABLE restaurant_outlets ADD COLUMN IF NOT EXISTS max_concurrent_orders INTEGER NOT NULL DEFAULT 10;
ALTER TABLE restaurant_outlets ADD COLUMN IF NOT EXISTS max_orders_per_15min INTEGER NOT NULL DEFAULT 5;

-- Per-outlet price / availability override for a menu item.
CREATE TABLE IF NOT EXISTS outlet_item_overrides (
    id SERIAL PRIMARY KEY,
    outlet_id INTEGER NOT NULL REFERENCES restaurant_outlets(id) ON DELETE CASCADE,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    price_paise INTEGER,  -- NULL = use the menu price
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (outlet_id, menu_item_id)
);
CREATE INDEX IF NOT EXISTS idx_outlet_overrides_outlet ON outlet_item_overrides (outlet_id);

-- Per-outlet opening hours (falls back to restaurant_hours when absent).
CREATE TABLE IF NOT EXISTS outlet_hours (
    id SERIAL PRIMARY KEY,
    outlet_id INTEGER NOT NULL REFERENCES restaurant_outlets(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL,  -- 0=Mon .. 6=Sun
    open_time VARCHAR(5) NOT NULL,
    close_time VARCHAR(5) NOT NULL,
    is_closed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (outlet_id, day_of_week)
);

-- Per-outlet staff assignment (a restaurant staff user assigned to an outlet).
CREATE TABLE IF NOT EXISTS outlet_staff (
    id SERIAL PRIMARY KEY,
    outlet_id INTEGER NOT NULL REFERENCES restaurant_outlets(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL DEFAULT 'staff',  -- manager|staff|cashier|kds
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (outlet_id, user_id)
);

-- ---------- C. Webhooks / aggregator intake ----------
CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    url VARCHAR(1000) NOT NULL,
    secret VARCHAR(255) NOT NULL,  -- HMAC signing secret; shown once at creation
    events TEXT NOT NULL DEFAULT 'order.created,order.accepted,order.ready,order.cancelled,payment.verified',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_restaurant ON webhook_endpoints (restaurant_id);

-- Outbox: one row per delivery attempt target. status:
-- pending|sent|failed (failed = exhausted retries, see next_retry_at).
CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id SERIAL PRIMARY KEY,
    endpoint_id INTEGER NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    event_id VARCHAR(64) NOT NULL UNIQUE,  -- idempotency key for the event
    payload TEXT NOT NULL,  -- JSON string
    status VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending|sent|failed
    attempts INTEGER NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ,
    last_status_code INTEGER,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending ON webhook_deliveries (status, next_retry_at);

-- Aggregator credentials: one signing secret per (restaurant, aggregator).
CREATE TABLE IF NOT EXISTS aggregator_credentials (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    aggregator VARCHAR(50) NOT NULL,  -- e.g. zomato|swiggy|urbanpiper|generic
    secret VARCHAR(255) NOT NULL,  -- HMAC secret; shown once at creation
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (restaurant_id, aggregator)
);

-- Inbound aggregator orders (dedupe by external_order_id).
CREATE TABLE IF NOT EXISTS aggregator_orders (
    id SERIAL PRIMARY KEY,
    external_order_id VARCHAR(255) NOT NULL,
    aggregator VARCHAR(50) NOT NULL,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    payload TEXT NOT NULL,  -- raw JSON as received
    status VARCHAR(20) NOT NULL DEFAULT 'accepted',  -- accepted|duplicate|rejected
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (aggregator, external_order_id)
);

-- ---------- D. Loyalty ----------
CREATE TABLE IF NOT EXISTS loyalty_accounts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
    points_balance INTEGER NOT NULL DEFAULT 0,
    lifetime_earned INTEGER NOT NULL DEFAULT 0,
    tier VARCHAR(20) NOT NULL DEFAULT 'Regular',  -- Regular|Gold|Platinum
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    kind VARCHAR(20) NOT NULL,  -- earn|redeem|refund|adjust
    points INTEGER NOT NULL,  -- signed delta (+earn/+refund, -redeem)
    balance_after INTEGER NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_tx_user ON loyalty_transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_tx_order_kind ON loyalty_transactions (order_id, kind);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS points_earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS points_redeemed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS points_discount_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'nahiq';  -- nahiq|aggregator

-- Loyalty rates live in platform_settings (never hardcoded in logic):
--   loyalty_earn_paise_per_point  (default 1000 = 1 point per Rs.10)
--   loyalty_point_value_paise     (default 100  = 1 point is worth Rs.1)
--   loyalty_max_redeem_percent    (default 20   = at most 20% of subtotal)
INSERT INTO platform_settings (key, value, description) VALUES
  ('loyalty_earn_paise_per_point', '1000', 'Paise of paid order total that earns 1 loyalty point'),
  ('loyalty_point_value_paise', '100', 'Paise value of 1 loyalty point at redemption'),
  ('loyalty_max_redeem_percent', '20', 'Max share of an order subtotal payable with points (percent)')
ON CONFLICT (key) DO NOTHING;

-- ---------- E. Automated marketing campaigns ----------
CREATE TABLE IF NOT EXISTS marketing_campaigns (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    rule_type VARCHAR(30) NOT NULL,  -- lapsed|first_order|birthday|welcome
    audience_json TEXT NOT NULL DEFAULT '{}',
    -- audience: {min_inactive_days, max_days_since_signup, min_tier, discount_type, discount_value, max_discount_paise, valid_days}
    status VARCHAR(20) NOT NULL DEFAULT 'active',  -- active|paused
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketing_sends (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coupon_id INTEGER REFERENCES coupons(id) ON DELETE SET NULL,
    period_key VARCHAR(20) NOT NULL,  -- ISO week e.g. 2026-W49 (lapsed/welcome) or YYYY-MM (birthday)
    status VARCHAR(20) NOT NULL DEFAULT 'queued',  -- queued|sent_logged (never "sent" without a provider)
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (campaign_id, user_id, period_key)
);
CREATE INDEX IF NOT EXISTS idx_marketing_sends_campaign ON marketing_sends (campaign_id);

-- ---------- B. Scheduled report exports ----------
CREATE TABLE IF NOT EXISTS scheduled_report_exports (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE CASCADE,  -- NULL = platform-wide (admin)
    report_type VARCHAR(50) NOT NULL,  -- sales|items|peak_hours|zones|cohorts|discount_funding|platform
    frequency VARCHAR(20) NOT NULL DEFAULT 'weekly',  -- daily|weekly|monthly
    email VARCHAR(255),  -- NULL = CSV download only
    granularity VARCHAR(20) NOT NULL DEFAULT 'daily',
    created_by INTEGER REFERENCES users(id),
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
