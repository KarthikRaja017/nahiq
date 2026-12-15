# NahiQ Backend — FastAPI + SQLAlchemy 2.x

Base URL `http://localhost:8000`. Interactive docs at `/docs`.
Health: `GET /health` → `{"status": "ok"}`. All APIs under `/api/v1`.

## Run

```bash
cd backend
python -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # optional; defaults work for local dev
.venv/bin/uvicorn app.main:app --port 8000
```

Local dev defaults to SQLite (`sqlite:///./nahiq.db`, created automatically)
— local-dev default only. **The live database for ALL NahiQ platforms is
Supabase Postgres, via the transaction pooler (port 6543):** set
`DATABASE_URL` in `backend/.env` (see `backend/.env.example` — placeholder
only, never a real password or connection string). The backend normalises a
plain `postgresql://` URL to `postgresql+psycopg://` (psycopg v3) and disables
server-side prepared statements (`prepare_threshold=0`, `pool_pre_ping`),
which the transaction pooler requires — see `app/core/database.py`.
Migrations are Postgres-only and run in order `001_init.sql` →
`002_pickup.sql` → `003_roles.sql` → `seed.sql` (003 before the seed) — see
`../db/README.md`.

## Compliance (Phase 1)

- `restaurants` carries FSSAI fields (`fssai_license_number` — exactly 14
  digits, `fssai_valid_until`, `fssai_document_url`), `gstin`,
  `verification_status` (`pending|approved|rejected|suspended_fssai_expired`),
  `accepts_orders`, `verified_by`, `verified_at`, `rejection_reason`
  (migration `db/migrations/004_compliance_and_billing.sql`; demo values in
  `db/seed.sql` / `app/services/seed_service.py`).
- Public discovery (`GET /restaurants`, `GET /restaurants/{id}`) shows only
  verified + active restaurants with a valid, non-expired FSSAI licence;
  pickup slots (`GET /pickup/slots`) and order creation (`POST /orders`)
  reject expired licences with 422. Geo discovery (`/restaurants/nearby`,
  `/restaurants/along-route`) is owned by the geo work — its
  `discoverable_query` does not yet apply the FSSAI filter (open item).
- `PATCH /admin/restaurants/{id}/verify` — Super Admin anywhere, City
  Manager in their city, KAM for mapped restaurants they did not onboard
  themselves. Approve → `approved` + `is_verified`; reject →
  `rejected` + `rejection_reason`; both write an audit-log entry.
- `PATCH /restaurants/{id}/fssai` — renewal (owner / mapped KAM / City
  Manager of the city / Super Admin): new licence + expiry, back to
  `pending` for re-verification; re-activation only via verify.
- `POST /restaurants` — Super Admin, City Manager (own city only), KAM
  (auto-mapped) and shop owner (always `pending`); FSSAI number + expiry
  are required and the licence number must match `^\d{14}$`.
- FSSAI expiry job: `python -m backend.app.jobs.fssai_expiry` (from the
  repo root) or `python -m app.jobs.fssai_expiry` (from `backend/`) —
  suspends expired restaurants and writes 30/7/0-day reminders as
  in-app notifications + log lines. Run it daily at 00:05 IST from a
  cron/scheduler (Render cron, systemd timer, …); no scheduler is wired
  in-process. Real email reminders need Resend keys — not wired yet.
- Signed uploads (Option A): `POST /uploads/sign`
  `{restaurant_id, kind: menu|logo|cover|fssai, filename, content_type, size_bytes}`
  — MIME/size validated (images ≤ 5 MB; PDF only for FSSAI), path
  `restaurants/{rid}/menu|logo|cover/{uuid}.{ext}` or
  `restaurants/{rid}/docs/fssai-{uuid}.pdf`, returns
  `{signed_url, path, public_url}`. Requires `SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY` (server-side only); otherwise 503
  `{"detail": "storage not configured"}`. Bucket from
  `SUPABASE_STORAGE_BUCKET` (default `nahiq-media`).

## Tests

```bash
python -m pytest -q        # 32 tests, isolated SQLite DB (fresh per module)
```

## Env vars

| Var | Default | Notes |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./nahiq.db` | Local-dev default only. Live: Supabase Postgres transaction pooler, `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres` in `backend/.env` (placeholder only in `.env.example`) |
| `JWT_SECRET` | dev-only secret | Change in production |
| `ENVIRONMENT` | `development` | `production` disables `/seed` and `/payments/{id}/simulate-paid` |
| `OTP_DEMO_MODE` | `true` | Demo OTP returned in response; `false` = no code returned |
| `GST_RATE` | `0.05` | GST applied server-side on every order |
| `PAYMENT_WEBHOOK_SECRET` | `dev-webhook-secret` | HMAC secret for the generic/simulated webhook |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | — | Owner's Razorpay keys (test first); unset = demo in dev, 503 in production. See docs/razorpay-setup.md |
| `RAZORPAY_FEE_PERCENT` / `RAZORPAY_FEE_GST_PERCENT` | `2` / `18` | Settlement fee + GST-on-fee deducted from restaurant payouts |
| `SUPABASE_JWT_SECRET` | — | See "Supabase JWT" below |
| `SUPABASE_URL` | — | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | — | **Server only, never on the client.** Used by `POST /uploads/sign` to mint Supabase Storage signed upload URLs (Option A). Unset → uploads answer 503 and the frontends fall back to a URL input. |
| `SUPABASE_STORAGE_BUCKET` | `nahiq-media` | Supabase Storage bucket for menu/logo/cover/FSSAI files |
| `PICKUP_BUFFER_MINUTES` | `10` | Buffer in earliest-pickup computation |

## Layout

```
app/
  main.py            FastAPI app, router wiring, lifespan (creates tables + plans)
  core/              config.py, security.py (bcrypt/JWT/OTP/HMAC), database.py, deps.py (RBAC)
  models.py          SQLAlchemy 2.x models — same table/column names as db/migrations/*.sql
  schemas.py         Pydantic v2 request/response schemas
  serializers.py     model -> JSON dicts
  routers/           thin routers: auth, restaurants (+menus), carts, pickup,
                     orders, payments, subscriptions, admin, analytics,
                     reviews, notifications (+support), seed
  services/          business logic: order_service (state machine, totals,
                     idempotency, pickup OTP), pickup_service (slot generation,
                     earliest pickup, transactional reservation), seed_service
tests/               pytest, TestClient, isolated SQLite DB
```

## Auth & RBAC

- `POST /api/v1/auth/register` `{email, phone, password, full_name?, role?}`
  → `{access_token, user}`. Only `customer` and `shop_owner` may
  self-register, plus the very first `super_admin` (platform bootstrap);
  staff roles (`city_manager`, `key_account_manager`, further
  `super_admin`s) are created only by a Super Admin via
  `POST /api/v1/admin/staff`. Other roles → 403.
- `POST /api/v1/auth/login`, `POST /api/v1/auth/otp/request` →
  `{sent, demo_code}` (demo mode only), `POST /api/v1/auth/otp/verify`.
  `GET /api/v1/auth/me` returns the current user, including `city_id`.
- Bearer JWT (`python-jose`, `JWT_SECRET`). RBAC lives in
  `app/core/deps.py`: `get_current_user`, `require_roles(...)`,
  `require_staff`, `require_super_admin`, `visible_restaurant_ids(...)`
  and `can_access_restaurant(...)`.
- Exactly five roles: `super_admin` (platform-wide; only role that creates
  managers/KAMs, cities and platform settings), `city_manager` (one city,
  `users.city_id`), `key_account_manager` (only restaurants mapped to them
  in `kam_restaurant_mappings`; onboards restaurants), `shop_owner` (only
  their own restaurants), `customer` (own orders only). Scope is enforced
  server-side on every request — outside scope → 403.
- `GET /api/v1/admin/my-scope` → `{role, city_id, city_name,
  restaurant_ids|null, unrestricted}` — what the frontends use to reflect
  the caller's scope. `GET /api/v1/admin/my-restaurants`,
  `GET /api/v1/admin/overview`, `GET /api/v1/analytics/overview` are scoped
  the same way. `GET /api/v1/admin/audit-logs`, `GET/POST /api/v1/admin/cities`,
  `GET/POST /api/v1/admin/staff`, `GET/POST/DELETE /api/v1/admin/kam-mappings`
  are Super Admin only.
- `PATCH /api/v1/admin/restaurants/{id}/verify` `{approved}` — Super Admin
  anywhere, City Manager only in their own city, KAM gets 403.
  `POST /api/v1/restaurants` — Super Admin, KAM (auto-mapped to that KAM)
  and shop owner only; City Manager gets 403.

### Supabase JWT (switching from local JWT)

Local dev issues its own JWTs with `JWT_SECRET`. To verify
Supabase-issued JWTs instead:
1. Set `SUPABASE_JWT_SECRET` (legacy HS256 secret, Supabase → Settings →
   API → JWT Secret) or, preferably, validate against the Supabase JWKS
   (`<SUPABASE_URL>/auth/v1/jwks`).
2. In `app/core/security.py:decode_access_token`, verify with that
   secret/JWKS instead of `JWT_SECRET`.
3. Map the token's `sub` (Supabase user id) to a local `users` row via
   `users.supabase_user_id` (or email), and derive `role` from the local
   row — the rest of the app only needs `{sub, role}` claims.
4. Keep issuing local tokens only for the demo OTP flow, or drop it
   entirely once Supabase Auth (email/OTP) is the login path.

## Pickup engine

- `GET /api/v1/pickup/slots?restaurant_id=&date=` generates 30-min slots
  (or `slot_duration_minutes`) from `restaurant_hours` (default 10:00–22:00)
  with capacity from `slot_capacity` / `default_slot_capacity`.
- Earliest pickup = now + max item prep time + pending-order load
  (+5 min per pending order, capped +30) + `PICKUP_BUFFER_MINUTES`.
  Client-supplied pickup times are never trusted.
- `POST /api/v1/orders` reserves capacity **inside the same DB
  transaction** as order creation (`SELECT ... FOR UPDATE` on Postgres;
  transaction + unique constraint on SQLite): check remaining, decrement,
  create `pickup_reservations` row, 409 if full. Cancellation/rejection
  releases capacity.

## Orders

- Server recomputes totals from menu prices (never trusts client totals),
  applies `GST_RATE` (default 5%), snapshots item name + unit price into
  `order_items`.
- Idempotency: send `Idempotency-Key` header (or `idempotency_key` in the
  body); a repeat returns the original order, no second reservation.
- State machine: `PENDING_ACCEPTANCE → ACCEPTED | REJECTED | CANCELLED`;
  `ACCEPTED → PREPARING | CANCELLED`; `PREPARING → READY | CANCELLED`;
  `READY → COLLECTED`; any non-terminal → `REFUND_PENDING → REFUNDED`.
  Invalid transitions → 422. `COLLECTED` is **never** set via PATCH —
  only via `POST /api/v1/orders/{id}/pickup-verify` with the 6-digit OTP
  (15-min expiry from READY, single use; wrong → 400, expired → 410).
  The OTP is returned in the order detail as `pickup_otp` in dev/demo so
  the flow can be tested; in production it is delivered by SMS/push and
  that field is removed.

## Payments — Razorpay + restaurant settlements

Owner setup (account, KYC, test/live keys, webhook): **docs/razorpay-setup.md**.
Money flow: customer UPI/online payments land in the **platform owner's**
Razorpay account; each capture writes a settlement-ledger row
(`restaurant_settlements`, migration 017) of what the restaurant is owed —
gross − gateway fee (default 2%, `RAZORPAY_FEE_PERCENT`) − GST on the fee
(default 18%, `RAZORPAY_FEE_GST_PERCENT`). The owner pays restaurants
manually (bank/NEFT/UPI) and marks rows PAID with the payout reference in
the admin app, until Razorpay Route is adopted.

- `payment_status` on orders is separate from order status:
  `PENDING / AUTHORIZED / PAID / FAILED / REFUND_PENDING / PARTIALLY_REFUNDED / REFUNDED`.
  PAID is set only on a verified signature, never on client say-so.
- `GET /api/v1/payments/methods` — what checkout will do now
  (razorpay / demo-simulated / not configured), for honest UI labels.
- `POST /api/v1/payments/create-checkout` — Razorpay Order via the
  official SDK, amount = server-computed `order.total_paise`, INR,
  receipt = order id. Keys only from env (`RAZORPAY_KEY_ID/SECRET`);
  absent = 503 "payments not configured", except the labelled
  simulated demo path in local dev.
- `POST /api/v1/payments/verify` — checkout signature:
  HMAC-SHA256(`razorpay_order_id|razorpay_payment_id`, KEY_SECRET).
- `POST /api/v1/payments/webhook` — Razorpay webhook:
  `X-Razorpay-Signature` = HMAC-SHA256(raw body, WEBHOOK_SECRET);
  handles `payment.captured` / `order.paid` / `payment.authorized` /
  `payment.failed`, idempotent by event id (one PAID transition, one
  settlement row, even when verify + webhook both fire). The legacy
  generic/Cashfree signed payloads still work.
- Settlements: `GET /api/v1/admin/settlements` +
  `/admin/settlements/summary` + `POST /admin/settlements/{id}/mark-paid`
  (super_admin only); `GET /api/v1/settlements/me` (shop owner, own
  restaurants only). A full refund before payout reverses the row.
- `POST /api/v1/payments/{order_id}/simulate-paid` — **dev only** demo
  payment (`provider="simulated"`, demo settlement row, no real money).
- `POST /api/v1/refunds` (admin/restaurant) — creates a refund, moves the
  order `REFUND_PENDING → REFUNDED` (full) or `PARTIALLY_REFUNDED`.

## Seed

`POST /api/v1/seed` (dev only) — 4 demo restaurants with menus
(Annam Veg — T. Nagar, Buhari Biryani House — Anna Nagar, Dosa Junction —
Velachery, Anbu Tiffin Centre — Coimbatore) + the 3 subscription plans +
7 demo users (one per role; see Demo accounts below). Same data as `db/seed.sql`.

## Demo accounts (seeded, local dev only — change before any shared deploy)

| Role | Email | Password | Scope |
|---|---|---|---|
| Super Admin | `dev@nahiq.demo` | `demo1234` | Platform-wide |
| City Manager | `manager.chennai@nahiq.demo` | `demo1234` | Chennai |
| Key Account Manager | `kam.chennai@nahiq.demo` | `demo1234` | Annam Veg + Buhari Biryani only |
| Shop Owner | `owner@nahiq.demo` | `demo1234` | Annam Veg + Buhari Biryani |
| Shop Owner | `owner.dosa@nahiq.demo` | `demo1234` | Dosa Junction |
| Shop Owner | `owner.anbu@nahiq.demo` | `demo1234` | Anbu Tiffin Centre, Coimbatore |
| Customer | `customer@nahiq.demo` | `demo1234` | Own orders only |

Use `owner@nahiq.demo` / `demo1234` to log into the restaurant portal
(`apps/restaurant`); `dev@nahiq.demo` / `demo1234` for the admin app
(`apps/admin`); `manager.chennai@nahiq.demo` and `kam.chennai@nahiq.demo`
for the scoped staff views. The OTP flow is demo-only: `POST /api/v1/auth/otp/request`
returns the code in the response; nothing is sent by SMS.

## What is real vs stubbed

| Feature | Status |
|---|---|
| Auth (register/login, bcrypt, JWT) | Real (local JWT) |
| OTP | **Demo only** — code returned in response, in-memory store, no SMS provider |
| Pickup slots / capacity reservation | Real (transactional, 409 on full) |
| Orders, totals, GST, state machine, idempotency | Real |
| Pickup OTP verification | Real (6-digit, 15-min, single-use) |
| Payments | **Simulated** — webhook structure + HMAC + idempotency are real; no live gateway |
| Refunds | Real state transitions; no live gateway refund call |
| Subscriptions | Real DB-driven plans; no live billing |
| Notifications | Stored + listed; **no FCM/APNs delivery yet** |
| Supabase | **Connected** — Supabase Postgres via the transaction pooler (port 6543) is the live database for all platforms (`DATABASE_URL` in `backend/.env`); SQLite is the local-dev default only. Supabase Auth/Storage/Realtime are not connected yet — local JWT auth. |
