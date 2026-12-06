-- 010_customisation.sql — Phase 1 customisation engine
-- Run after 009_otp.sql. Postgres-compatible.
-- New engine (groups/options/conditions/templates) lives alongside the
-- legacy per-item ItemCustomisationGroup table (kept for compatibility);
-- order snapshots live in order_item_customizations so historical orders
-- never change when the menu changes.

CREATE TABLE IF NOT EXISTS customization_groups (
    id VARCHAR(36) PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    selection_type VARCHAR(20) NOT NULL DEFAULT 'single',  -- single|multi|text
    required BOOLEAN NOT NULL DEFAULT FALSE,
    min_selections INTEGER NOT NULL DEFAULT 0,
    max_selections INTEGER,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customization_groups_restaurant ON customization_groups (restaurant_id);

CREATE TABLE IF NOT EXISTS customization_options (
    id VARCHAR(36) PRIMARY KEY,
    group_id VARCHAR(36) NOT NULL REFERENCES customization_groups(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    extra_price_paise INTEGER NOT NULL DEFAULT 0,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    display_order INTEGER NOT NULL DEFAULT 0,
    image_url VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customization_options_group ON customization_options (group_id);

CREATE TABLE IF NOT EXISTS customization_conditions (
    id VARCHAR(36) PRIMARY KEY,
    group_id VARCHAR(36) NOT NULL REFERENCES customization_groups(id) ON DELETE CASCADE,
    depends_on_option_id VARCHAR(36) REFERENCES customization_options(id) ON DELETE CASCADE,
    depends_on_group_id VARCHAR(36) REFERENCES customization_groups(id) ON DELETE CASCADE,
    operator VARCHAR(20) NOT NULL DEFAULT 'selected',  -- selected|not_selected
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customization_conditions_group ON customization_conditions (group_id);

CREATE TABLE IF NOT EXISTS product_customization_groups (
    id VARCHAR(36) PRIMARY KEY,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    group_id VARCHAR(36) NOT NULL REFERENCES customization_groups(id) ON DELETE CASCADE,
    display_order INTEGER NOT NULL DEFAULT 0,
    overrides JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (menu_item_id, group_id)
);
CREATE INDEX IF NOT EXISTS idx_product_customization_groups_item ON product_customization_groups (menu_item_id);

CREATE TABLE IF NOT EXISTS customization_templates (
    id VARCHAR(36) PRIMARY KEY,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    is_shared BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customization_templates_restaurant ON customization_templates (restaurant_id);

CREATE TABLE IF NOT EXISTS template_groups (
    id VARCHAR(36) PRIMARY KEY,
    template_id VARCHAR(36) NOT NULL REFERENCES customization_templates(id) ON DELETE CASCADE,
    group_id VARCHAR(36) NOT NULL REFERENCES customization_groups(id) ON DELETE CASCADE,
    display_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE (template_id, group_id)
);

CREATE TABLE IF NOT EXISTS template_options (
    id VARCHAR(36) PRIMARY KEY,
    template_id VARCHAR(36) NOT NULL REFERENCES customization_templates(id) ON DELETE CASCADE,
    option_id VARCHAR(36) NOT NULL REFERENCES customization_options(id) ON DELETE CASCADE,
    display_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE (template_id, option_id)
);

-- Snapshot of the customer's selections on a historical order line.
CREATE TABLE IF NOT EXISTS order_item_customizations (
    id SERIAL PRIMARY KEY,
    order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
    group_name VARCHAR(255) NOT NULL,
    option_name VARCHAR(255),
    extra_price_paise INTEGER NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_item_customizations_item ON order_item_customizations (order_item_id);
