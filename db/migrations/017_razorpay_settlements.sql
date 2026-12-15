-- 017_razorpay_settlements.sql — Razorpay payments + restaurant settlement ledger.
-- Run after 016_category_images.sql. Postgres (Supabase); idempotent, safe to re-run.
-- Local SQLite dev gets the same tables/columns from the SQLAlchemy models
-- (backend/app/models.py: Payment.provider_order_id, RestaurantSettlement)
-- via Base.metadata.create_all + sync_sqlite_schema — this file is never
-- run against SQLite.
--
-- Business model: customer UPI/online payments land in the PLATFORM
-- OWNER's Razorpay account. restaurant_settlements is the ledger of what
-- each restaurant is owed (gross - gateway fee - GST on the fee) until
-- the owner pays it out (bank transfer / NEFT / UPI) and marks it PAID
-- with the payout reference. See docs/razorpay-setup.md.

-- Razorpay Order id (order_…) created at checkout; webhook/verify map
-- back to the NahiQ order through it.
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_order_id VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_payments_provider_order_id
    ON payments (provider_order_id);

CREATE TABLE IF NOT EXISTS restaurant_settlements (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    -- One settlement per payment: the idempotency anchor when both the
    -- checkout verify and the webhook report the same capture.
    payment_id INTEGER NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL DEFAULT 'razorpay',  -- razorpay|simulated (demo)
    provider_payment_id VARCHAR(255),
    gross_paise INTEGER NOT NULL,     -- what the customer paid
    fee_paise INTEGER NOT NULL,       -- gateway fee (default 2% of gross)
    fee_gst_paise INTEGER NOT NULL,   -- GST on the fee (default 18% of fee)
    net_paise INTEGER NOT NULL,       -- owed to the restaurant
    fee_rate_bps INTEGER NOT NULL DEFAULT 200,       -- 200 = 2.00%, snapshotted
    fee_gst_rate_bps INTEGER NOT NULL DEFAULT 1800,  -- 1800 = 18.00%
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PAID', 'REVERSED')),
    payout_reference VARCHAR(255),    -- NEFT UTR / UPI reference, set on mark-paid
    paid_at TIMESTAMPTZ,
    paid_by INTEGER REFERENCES users(id),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (gross_paise >= 0 AND fee_paise >= 0 AND fee_gst_paise >= 0),
    CHECK (net_paise = gross_paise - fee_paise - fee_gst_paise)
);
CREATE INDEX IF NOT EXISTS idx_settlements_restaurant_status
    ON restaurant_settlements (restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_settlements_order
    ON restaurant_settlements (order_id);
CREATE INDEX IF NOT EXISTS idx_settlements_provider_payment
    ON restaurant_settlements (provider_payment_id);
