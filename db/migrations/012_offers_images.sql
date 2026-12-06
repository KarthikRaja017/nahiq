-- 012_offers_images.sql — Phase 1 offer funding source + image metadata.
-- Run after 011_zones_capacity.sql. Postgres-compatible.
-- Image files themselves go through the signed-upload flow
-- (POST /uploads/sign); this table only records metadata, and private
-- files are never served via public URLs.

-- Who pays for a coupon/offer: the restaurant, or NahiQ (platform-funded).
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS funding_source VARCHAR(20) NOT NULL DEFAULT 'restaurant_funded';
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);

CREATE TABLE IF NOT EXISTS image_assets (
    id VARCHAR(36) PRIMARY KEY,
    owner_type VARCHAR(50) NOT NULL,  -- restaurant|menu_item|coupon|zone|platform
    owner_id VARCHAR(36) NOT NULL,
    kind VARCHAR(20) NOT NULL,  -- logo|cover|gallery|product|variant|addon|banner|offer|ad|cuisine|zone
    storage_path VARCHAR(500) NOT NULL,
    url VARCHAR(500),
    width INTEGER,
    height INTEGER,
    alt_text VARCHAR(255),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_image_assets_owner ON image_assets (owner_type, owner_id);
CREATE INDEX IF NOT EXISTS idx_image_assets_kind ON image_assets (kind);
