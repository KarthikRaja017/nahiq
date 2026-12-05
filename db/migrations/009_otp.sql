-- 009_otp.sql — DB-backed OTP state (Phase 5: live-keys prep)
-- Run after 008_phase4.sql, before db/seed.sql. Postgres-compatible.
-- OTP codes are stored only as SHA-256 hashes (see app/services/otp.py).

CREATE TABLE IF NOT EXISTS otp_codes (
    id SERIAL PRIMARY KEY,
    phone VARCHAR(20) NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    last_sent_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_otp_codes_phone ON otp_codes (phone);
CREATE INDEX IF NOT EXISTS idx_otp_codes_expires ON otp_codes (expires_at);

-- Provider refund reference (Phase 5): the gateway's refund id, if any.
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS provider_refund_id VARCHAR(255);

