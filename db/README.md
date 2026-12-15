# NahiQ database — Postgres (Supabase)

**The database for ALL NahiQ platforms is Supabase Postgres, via the
transaction pooler (port 6543).** Local dev defaults to SQLite
(`sqlite:///./nahiq.db`) so the backend and tests run without Postgres —
but the migrations in this folder are **Postgres-only** (they use `SERIAL`,
`TIMESTAMPTZ`, `ON CONFLICT`, `generate_series`, `DO $$` blocks) and are
never run against SQLite. The backend connects with psycopg v3
(`psycopg[binary]` in `backend/requirements.txt`).

Migrations live in `db/migrations/`, in order:
- `001_init.sql` — users, restaurants, menus, carts, orders, payments,
  subscriptions, reviews, notifications, support, audit, settings.
- `002_pickup.sql` — pickup_slots, slot_capacity, pickup_reservations,
  pickup_tokens, pickup_verifications (+ the `orders.pickup_slot_id` FK).
- `003_roles.sql` — role model (2026-12-05): `cities` table,
  `kam_restaurant_mappings`, `users.city_id`, `restaurants.city_id`, and
  replacement of the `users.role` CHECK constraint with the five current
  roles (`super_admin`, `city_manager`, `key_account_manager`, `shop_owner`,
  `customer`). **Run this before the seed** — the old CHECK in 001 would
  otherwise reject the new demo roles.
- `004_compliance_and_billing.sql` — Phase 1 compliance: FSSAI columns,
  `verification_status`, GSTIN (approval workflow).
- `005_geo.sql` — location discovery (Milestone 4): geo indexes on
  restaurants/outlets plus backfilled real Chennai coordinates for the demo
  restaurants (only fills in missing coordinates — safe to re-run).
- `006_pricing_billing.sql` — Phase 2 pricing & billing: launch plan
  prices/entitlements, subscription billing columns (cycle, founding slots
  1–50, trial/price-lock, period dates), `invoices` table (sequential
  per-type per-FY numbering), `promotions_addons` table, and the
  `addons_enabled` platform setting (default false).
- `007_terms.sql` — Phase 3 legal: terms acceptance tracking.
- `008_phase4.sql` — Phase 4 kitchen & discovery hardening: `coupons`,
  `waitlist_signups` and `password_reset_tokens` tables; `orders.coupon_code` /
  `discount_paise`; `restaurants.busy_mode`; review moderation flags
  (`is_flagged`, `is_hidden`, `reported_count`); job-timeout platform
  settings. Variants/add-ons/customisation groups already exist in 001
  and are only re-created here as an `IF NOT EXISTS` guard.
- `017_razorpay_settlements.sql` — Razorpay payments + settlement ledger:
  `payments.provider_order_id` and the `restaurant_settlements` table
  (gross/fee/GST-on-fee/net, PENDING|PAID|REVERSED, payout reference).
  Run after 016. Local SQLite dev gets the same schema from the
  SQLAlchemy models; this file is Postgres-only.
- `db/seed.sql` — demo data: 8 restaurants (7 Chennai + 1 Coimbatore, with
  real coordinates) with menus, the launch Starter ₹299 / Growth ₹599 /
  Pro ₹999 plans, 7 demo users (one per role) and the KAM's restaurant mappings. Same
  data as `POST /api/v1/seed` in the backend.

The SQLAlchemy models in `backend/app/models.py` use the same table and
column names; keep them in sync when either side changes.

## Apply to Supabase Postgres (run once, in this order)

Option A — Supabase SQL Editor (dashboard):
1. Open your Supabase project → SQL Editor → New query.
2. Paste and run `001_init.sql`, then `002_pickup.sql`, then
   `003_roles.sql`, then `004_compliance_and_billing.sql`, then `005_geo.sql`,
   then `006_pricing_billing.sql`, then `007_terms.sql`, then `008_phase4.sql`,
   then `seed.sql` (seed is optional demo data).

Option B — psql (connection string from Supabase → Settings → Database →
Transaction pooler):
```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/001_init.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_pickup.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/003_roles.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/004_compliance_and_billing.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/005_geo.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/006_pricing_billing.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/007_terms.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/migrations/008_phase4.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f db/seed.sql
```

`$SUPABASE_DB_URL` is the **transaction pooler** connection string, e.g.
`postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`
— never commit it; keep it in `backend/.env` / Supabase secrets only.
(The session pooler is port 5432; this project uses the transaction
pooler on **6543**.)

## Point the backend at Postgres

In `backend/.env` (see `backend/.env.example`):
```bash
DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
JWT_SECRET=<random 32+ char secret>
ENVIRONMENT=production
OTP_DEMO_MODE=false
```
The backend normalises a plain `postgresql://` URL to
`postgresql+psycopg://` and disables server-side prepared statements
(`prepare_threshold=0`), which the transaction pooler requires — see
`backend/app/core/database.py`. No other code change is needed to switch
from SQLite to Supabase.

## Notes

- Money is integer paise everywhere; GST is applied server-side
  (`GST_RATE`, default 5%).
- The demo accounts in `seed.sql` all have password `demo1234` (one bcrypt
  hash in the file) — demo only; change them or delete the accounts before
  real use.
- Migrations are idempotent (`IF NOT EXISTS` / `ON CONFLICT DO NOTHING`)
  and safe to re-run.
