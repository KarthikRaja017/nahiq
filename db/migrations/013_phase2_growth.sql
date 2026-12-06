-- 013_phase2_growth.sql — Phase 2 (Growth): offers, coupon rules,
-- redemption ledger, advertising, item favourites.
-- Run after 012_offers_images.sql. Postgres-compatible (SQLite-tolerant
-- for the local-dev/test database: plain types, IF NOT EXISTS).

-- ---------- Offers (restaurant / NahiQ promotions, distinct from coupons) ----------
-- discount_type: percent|fixed|bogo|free_item
--   percent/fixed: off the (eligible) subtotal, capped by max_discount_paise
--   bogo: buy X get Y free — buy_quantity / free_quantity on the cheapest
--         eligible item(s); free_item: one named menu item free (free_item_id)
-- scope: product_ids / category_ids restrict which items the offer applies
-- to (empty = whole order). outlet_ids / zone_ids restrict where it applies.
CREATE TABLE IF NOT EXISTS offers (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    discount_type VARCHAR(20) NOT NULL,  -- percent|fixed|bogo|free_item
    discount_value INTEGER NOT NULL DEFAULT 0,  -- % for percent, paise for fixed
    min_order_paise INTEGER NOT NULL DEFAULT 0,
    max_discount_paise INTEGER,
    buy_quantity INTEGER,       -- bogo: buy this many
    free_quantity INTEGER,      -- bogo: get this many free
    free_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
    product_ids TEXT,           -- JSON array of menu_item ids (empty/null = all)
    category_ids TEXT,          -- JSON array of menu_category ids
    outlet_ids TEXT,            -- JSON array of restaurant_outlet ids
    zone_ids TEXT,              -- JSON array of zone ids (uuid strings)
    customer_eligibility VARCHAR(20) NOT NULL DEFAULT 'all',  -- all|first_order|returning
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,
    funding_source VARCHAR(20) NOT NULL DEFAULT 'restaurant_funded',
    image_url VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_offers_restaurant ON offers (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_offers_active ON offers (is_active, valid_until);

-- ---------- Coupon rule extensions (Phase 2) ----------
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS max_discount_paise INTEGER;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS first_order_only BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS per_customer_limit INTEGER;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS product_ids TEXT;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS category_ids TEXT;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS outlet_ids TEXT;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS zone_ids TEXT;

-- ---------- Redemption ledger ----------
-- One row per coupon/offer actually applied to an order. status=applied
-- while the order is live; status=released when the order is cancelled /
-- rejected or its payment fails — the coupon's used_count is decremented
-- at the same time, so the redemption is genuinely freed (never double-
-- counted). funding_source is copied onto every row and is never mixed
-- in reports: restaurant-funded and NahiQ-funded discounts are summed
-- separately.
CREATE TABLE IF NOT EXISTS coupon_redemptions (
    id SERIAL PRIMARY KEY,
    coupon_id INTEGER REFERENCES coupons(id) ON DELETE SET NULL,
    offer_id INTEGER REFERENCES offers(id) ON DELETE SET NULL,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
    discount_paise INTEGER NOT NULL DEFAULT 0,
    funding_source VARCHAR(20) NOT NULL DEFAULT 'restaurant_funded',
    status VARCHAR(20) NOT NULL DEFAULT 'applied',  -- applied|released
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    released_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_redemptions_coupon ON coupon_redemptions (coupon_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_user ON coupon_redemptions (user_id, coupon_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_order ON coupon_redemptions (order_id);

-- Orders carry which discount funded them (split in analytics + invoices).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS offer_id INTEGER REFERENCES offers(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_funding_source VARCHAR(20) NOT NULL DEFAULT 'restaurant_funded';

-- ---------- Advertising ----------
CREATE TABLE IF NOT EXISTS ad_packages (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,  -- local_boost|featured|popular_choice|zone_sponsor|monthly_spotlight
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price_paise INTEGER NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 7,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Seed rows are data, not UI constants (see services/advertising.py
-- ensure_ad_packages, which upserts the same five rows).
INSERT INTO ad_packages (code, name, description, price_paise, duration_days) VALUES
  ('local_boost', 'Local Boost', 'Boosted placement in nearby results in your area.', 49900, 7),
  ('featured', 'Featured Restaurant', 'Featured slot on Home and Explore, labelled Sponsored.', 99900, 14),
  ('popular_choice', 'Popular Choice', '“Popular Choice” badge on the restaurant card and menu page.', 79900, 14),
  ('zone_sponsor', 'Zone Sponsor', 'Sponsored placement for one zone (college, IT park, food court).', 149900, 30),
  ('monthly_spotlight', 'Monthly Spotlight', 'Top-of-Home spotlight for a full month.', 299900, 30)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS ad_campaigns (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE CASCADE,
    package_id INTEGER REFERENCES ad_packages(id) ON DELETE SET NULL,
    package_code VARCHAR(50) NOT NULL,
    outlet_id INTEGER REFERENCES restaurant_outlets(id) ON DELETE SET NULL,
    zone_id VARCHAR(36) REFERENCES zones(id) ON DELETE SET NULL,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    creative_url VARCHAR(500),
    creative_storage_path VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'draft',  -- draft|pending_approval|approved|rejected|active|paused|expired|cancelled
    review_reason TEXT,
    reviewed_by INTEGER REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    payment_status VARCHAR(20) NOT NULL DEFAULT 'demo',  -- demo|paid|failed|unpaid
    payment_reference VARCHAR(255),
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_restaurant ON ad_campaigns (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_status ON ad_campaigns (status);

-- Real performance events, recorded from the mobile app — never fabricated.
CREATE TABLE IF NOT EXISTS ad_events (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER REFERENCES ad_campaigns(id) ON DELETE CASCADE,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE CASCADE,
    event_type VARCHAR(20) NOT NULL,  -- impression|click|menu_visit
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON ad_events (campaign_id, event_type);

-- ---------- Item favourites ----------
CREATE TABLE IF NOT EXISTS customer_favourite_items (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, menu_item_id)
);
CREATE INDEX IF NOT EXISTS idx_fav_items_user ON customer_favourite_items (user_id);
