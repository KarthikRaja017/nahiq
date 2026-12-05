-- NahiQ 008 — kitchen & discovery hardening (Phase 4 of the Production
-- Launch Blueprint). Apply AFTER 001-007.
-- Postgres (Supabase target). Idempotent: ADD COLUMN IF NOT EXISTS /
-- CREATE TABLE IF NOT EXISTS / ON CONFLICT DO NOTHING.
--
-- Variants / add-ons / customisation groups already exist in 001_init.sql;
-- they are re-created here with IF NOT EXISTS only as a guard for databases
-- that predate 001, and no columns are added to them (none are missing).
-- New in this migration: coupons, waitlist_signups, password_reset_tokens,
-- orders.coupon_code/discount_paise, restaurants.busy_mode, and review
-- moderation flags. user_sessions (for token revocation) already exists
-- in 001.

-- ---------- item variants / add-ons / customisation groups (guard) ----------
CREATE TABLE IF NOT EXISTS item_variants (
    id SERIAL PRIMARY KEY,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    price_delta_paise INTEGER NOT NULL DEFAULT 0,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS item_addons (
    id SERIAL PRIMARY KEY,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    price_paise INTEGER NOT NULL DEFAULT 0,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS item_customisation_groups (
    id SERIAL PRIMARY KEY,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    min_selections INTEGER NOT NULL DEFAULT 0,
    max_selections INTEGER NOT NULL DEFAULT 1,
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_item_variants_item ON item_variants (menu_item_id);
CREATE INDEX IF NOT EXISTS ix_item_addons_item ON item_addons (menu_item_id);
CREATE INDEX IF NOT EXISTS ix_item_customisation_groups_item ON item_customisation_groups (menu_item_id);

-- ---------- coupons ----------
CREATE TABLE IF NOT EXISTS coupons (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) NOT NULL,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE CASCADE, -- NULL = platform-wide
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percent', 'flat')),
    discount_value INTEGER NOT NULL CHECK (discount_value > 0),
    min_order_paise INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER,
    used_count INTEGER NOT NULL DEFAULT 0,
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_coupons_code_restaurant UNIQUE (code, restaurant_id)
);
CREATE INDEX IF NOT EXISTS ix_coupons_code ON coupons (code);
CREATE INDEX IF NOT EXISTS ix_coupons_rest ON coupons (restaurant_id);

-- ---------- orders: server-applied coupon ----------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(50);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_paise INTEGER NOT NULL DEFAULT 0;

-- ---------- restaurants: busy mode (Growth/Pro entitlement) ----------
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS busy_mode BOOLEAN NOT NULL DEFAULT FALSE;

-- ---------- reviews: moderation ----------
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS is_flagged BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reported_count INTEGER NOT NULL DEFAULT 0;

-- ---------- waitlist (replaces apps/web data/signups.json) ----------
CREATE TABLE IF NOT EXISTS waitlist_signups (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    source VARCHAR(50) NOT NULL DEFAULT 'homepage',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_waitlist_signups_email ON waitlist_signups (email);

-- ---------- password reset tokens (only the SHA-256 hash is stored) ----------
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_user ON password_reset_tokens (user_id);
CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_hash ON password_reset_tokens (token_hash);

-- ---------- platform settings: job timeouts (minutes) ----------
INSERT INTO platform_settings (key, value, description) VALUES
  ('order_accept_timeout_minutes', '10', 'Auto-reject orders unaccepted after this many minutes (Phase 4 job)'),
  ('unpaid_order_timeout_minutes', '15', 'Cancel unpaid orders after this many minutes (Phase 4 job)')
ON CONFLICT (key) DO NOTHING;
