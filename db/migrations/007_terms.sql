-- NahiQ 007 — terms acceptance tracking (Phase 3 of the Production
-- Launch Blueprint). Apply AFTER 001-006.
-- Postgres (Supabase target). Idempotent: ADD COLUMN IF NOT EXISTS.
--
-- Stores which version of the legal terms a user / restaurant accepted
-- and when. Nullable on purpose: accounts and restaurants created
-- before Phase 3 (seed/demo data, OTP sign-in) have no acceptance
-- recorded. The backend (CURRENT_TERMS_VERSION = "1.0" in
-- backend/app/core/config.py) requires terms_accepted=true on new
-- registrations (POST /auth/register) and new restaurant onboarding
-- (POST /restaurants) and stamps these columns then.
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS terms_version VARCHAR(20);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
