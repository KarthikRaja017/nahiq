-- NahiQ 004 — compliance & billing (Phase 1 of the Production Launch Blueprint).
-- Apply AFTER 001_init.sql, 002_pickup.sql and 003_roles.sql (005_geo.sql is
-- independent and may run before or after this file).
-- Postgres (Supabase target). Idempotent: ADD COLUMN IF NOT EXISTS.

-- FSSAI + GST + approval workflow columns on restaurants.
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS fssai_license_number VARCHAR(14);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS fssai_valid_until DATE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS fssai_document_url VARCHAR(500);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS gstin VARCHAR(15);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS verification_status VARCHAR(30)
  NOT NULL DEFAULT 'pending';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS accepts_orders BOOLEAN
  NOT NULL DEFAULT TRUE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users (id);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Keep is_verified in sync with the approval workflow for rows that were
-- verified before this migration (they were approved, with no expiry data
-- to re-check — they still need FSSAI data added before they can appear
-- in public discovery; see db/seed.sql backfill).
UPDATE restaurants SET verification_status = 'approved'
WHERE is_verified = TRUE AND verification_status = 'pending';

-- Value checks (Postgres only; SQLite test runs ignore this file).
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_verification_status_check;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_verification_status_check
  CHECK (verification_status IN ('pending', 'approved', 'rejected', 'suspended_fssai_expired'));
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_fssai_check;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_fssai_check
  CHECK (fssai_license_number IS NULL OR fssai_license_number ~ '^\d{14}$');
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_gstin_check;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_gstin_check
  CHECK (gstin IS NULL OR gstin ~ '^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$');

CREATE INDEX IF NOT EXISTS ix_restaurants_verification_status ON restaurants (verification_status);
CREATE INDEX IF NOT EXISTS ix_restaurants_fssai_valid_until ON restaurants (fssai_valid_until);
