-- NahiQ 006 — pricing, billing & invoices (Phase 2 of the Production
-- Launch Blueprint). Apply AFTER 001-005.
-- Postgres (Supabase target). Idempotent: ADD COLUMN IF NOT EXISTS /
-- CREATE TABLE IF NOT EXISTS / ON CONFLICT DO NOTHING.
--
-- Launch pricing replaces the old Starter 199 / Growth 399 / Premium 699:
--   Starter 299/mo (2,990/yr), Growth 599/mo (5,990/yr, recommended),
--   Pro 999/mo (9,990/yr). Prices live ONLY as data in subscription_plans
--   (see the seed below); billing code must read them from the DB.
-- Subscription tax: 18% GST (CGST 9% + SGST 9%), SAC 998314 — confirm
-- with a CA. Order tax: 5% GST (CGST 2.5% + SGST 2.5% same-state).

-- ---------- subscription_plans: launch pricing ----------
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS code VARCHAR(50);
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS monthly_price_paise INTEGER;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS annual_price_paise INTEGER;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS is_recommended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS entitlements TEXT;
-- Backfill from the legacy price column, then overwrite with launch prices.
UPDATE subscription_plans SET monthly_price_paise = price_paise
WHERE monthly_price_paise IS NULL;
UPDATE subscription_plans SET annual_price_paise = price_paise * 12
WHERE annual_price_paise IS NULL;
UPDATE subscription_plans SET code = lower(name) WHERE code IS NULL;
-- Rename the legacy "Premium" plan to "Pro" (same row, new launch name).
UPDATE subscription_plans SET name = 'Pro', code = 'pro' WHERE name = 'Premium';
CREATE UNIQUE INDEX IF NOT EXISTS ix_subscription_plans_code ON subscription_plans (code);

-- Launch prices + entitlements (same data as backend/app/services/seed_service.py).
INSERT INTO subscription_plans (name, code, price_paise, monthly_price_paise, annual_price_paise,
    is_recommended, entitlements, max_outlets, max_menu_items, features, billing_interval)
VALUES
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

-- ---------- subscriptions: billing fields ----------
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly';
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS outlet_count_at_billing INTEGER NOT NULL DEFAULT 1;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS discount_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS is_founding_offer BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS founding_slot_number INTEGER;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS price_locked_until TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE;
-- Founding slots 1..50, unique (the atomicity guard for concurrent approvals).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_subscriptions_founding_slot') THEN
    ALTER TABLE subscriptions ADD CONSTRAINT uq_subscriptions_founding_slot
      UNIQUE (founding_slot_number);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_subscriptions_founding_slot_range') THEN
    ALTER TABLE subscriptions ADD CONSTRAINT ck_subscriptions_founding_slot_range
      CHECK (founding_slot_number IS NULL OR (founding_slot_number BETWEEN 1 AND 50));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_subscriptions_billing_cycle') THEN
    ALTER TABLE subscriptions ADD CONSTRAINT ck_subscriptions_billing_cycle
      CHECK (billing_cycle IN ('monthly', 'annual'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_subscriptions_founding ON subscriptions (is_founding_offer);

-- ---------- promotions_addons (behind the addons_enabled flag) ----------
CREATE TABLE IF NOT EXISTS promotions_addons (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    addon_type VARCHAR(50) NOT NULL CHECK (addon_type IN ('featured', 'zone', 'sponsored')),
    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sponsored_badge BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_promotions_addons_rest ON promotions_addons (restaurant_id);

-- ---------- invoices ----------
CREATE TABLE IF NOT EXISTS invoices (
    id SERIAL PRIMARY KEY,
    invoice_number VARCHAR(50) NOT NULL UNIQUE,
    invoice_type VARCHAR(20) NOT NULL CHECK (invoice_type IN ('order', 'subscription')),
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id),
    seller_name VARCHAR(255),
    seller_gstin VARCHAR(15),
    seller_fssai VARCHAR(14),
    buyer_name VARCHAR(255),
    buyer_phone VARCHAR(20),
    subtotal_paise INTEGER NOT NULL DEFAULT 0,
    cgst_paise INTEGER NOT NULL DEFAULT 0,
    sgst_paise INTEGER NOT NULL DEFAULT 0,
    igst_paise INTEGER NOT NULL DEFAULT 0,
    platform_fee_paise INTEGER NOT NULL DEFAULT 0,
    total_paise INTEGER NOT NULL DEFAULT 0,
    payment_reference VARCHAR(255),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    financial_year VARCHAR(10),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_invoices_rest ON invoices (restaurant_id);
CREATE INDEX IF NOT EXISTS ix_invoices_order ON invoices (order_id);
CREATE INDEX IF NOT EXISTS ix_invoices_type_fy ON invoices (invoice_type, financial_year);

-- ---------- platform settings: add-ons flag (default OFF) ----------
INSERT INTO platform_settings (key, value, description) VALUES
  ('addons_enabled', 'false', 'Promotions add-ons (featured/zone/sponsored) — admin feature flag, off by default')
ON CONFLICT (key) DO NOTHING;
