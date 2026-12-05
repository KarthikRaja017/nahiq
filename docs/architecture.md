# NahiQ — Architecture (Milestones 1–3)

## 1. System overview

```
┌──────────────┐  ┌──────────────────┐  ┌──────────────┐
│  apps/web    │  │ apps/restaurant  │  │  apps/admin  │
│  Next.js 16  │  │  Next.js 16      │  │  Next.js 16  │
│  (marketing) │  │  (portal :3001)  │  │  (admin :3002)│
└──────┬───────┘  └────────┬─────────┘  └──────┬───────┘
       │                   │                   │
       │   ┌───────────────┴───────────────────┘
       │   │  @nahiq/api-client (typed fetch, Bearer JWT)
       │   ▼
┌──────────────┐  Expo Router app ──► same client, EXPO_PUBLIC_API_URL
│ apps/mobile  │
│ Expo + TS    │
└──────────────┘
                        │
                        ▼
              ┌──────────────────┐
              │  backend (FastAPI)│  :8000, /api/v1
              │  routers → services → repositories
              │  SQLAlchemy 2.x  │
              └────────┬─────────┘
                       │
              ┌────────┴─────────┐
              │ Supabase Postgres│  DATABASE_URL (live DB for
              │ via transaction  │  all platforms; pooler :6543)
              │ pooler           │  SQLite file = local-dev
              │                  │  default only
              └──────────────────┘
```

## 2. Backend layering
- **Routers** (`backend/app/routers/`): thin — parse/validate input, call a
  service, return a response. No SQL, no business rules.
- **Services** (`backend/app/services/`): business logic — order state machine,
  pickup engine (capacity reservation), totals + GST, idempotency, RBAC checks.
- **Repositories / models** (`backend/app/models.py`, `app/repositories/`):
  SQLAlchemy models + queries. Parameterised SQL only.
- **Core** (`backend/app/core/`): config (env), security (JWT, password hashing,
  webhook HMAC), dependencies (current user, role + restaurant-scope guards).

## 3. Data model (see `db/migrations/`)
Identity (`users`, `user_roles`, `user_sessions`) → customer profile/address/
favourites → restaurants → outlets → restaurant users/documents/hours →
menu categories/items/variants/addons/customisation groups → pickup slots,
slot capacity, reservations, tokens, verifications → carts/cart items →
orders/order items (price snapshots)/status history → payments/transactions/
refunds → subscription plans/subscriptions/invoices → reviews/ratings,
notifications/preferences, support tickets, audit logs, platform settings.

Key invariants enforced in the DB and the services:
- `order_items` snapshot `name` + `unit_price_paise` at order time.
- `pickup_reservations` unique per (slot, order); capacity decremented only
  inside the order-creation transaction.
- `pickup_tokens` single-use, 15-minute expiry.
- `payments` idempotency via provider event id + client idempotency key.
- `audit_logs` written for every sensitive admin/restaurant action.

## 4. Auth & authorisation
- Local dev: JWT signed with `JWT_SECRET` (python-jose, HS256).
- Production: verify Supabase-issued JWTs with `SUPABASE_JWT_SECRET`
  (see `backend/app/core/security.py`); Supabase Auth owns registration/OTP/
  sessions, the backend owns role + restaurant-scope checks.
- **Exactly five roles** (`backend/app/core/deps.py`, migration
  `db/migrations/003_roles.sql`): `super_admin` (platform-wide; the only role
  that creates City Managers, KAMs, cities and platform settings),
  `city_manager` (one city, via `users.city_id`), `key_account_manager`
  (only restaurants in `kam_restaurant_mappings`; onboards restaurants),
  `shop_owner` (only their own restaurants), `customer` (own orders only).
- Scope is enforced server-side on every request: `require_staff` /
  `require_super_admin` gate the admin routes, `visible_restaurant_ids()`
  limits every scoped list to the caller's restaurants (or `None` =
  unrestricted for Super Admin), and `can_access_restaurant()` guards
  single-restaurant reads/writes. Anything outside scope returns 403.
  `GET /admin/my-scope` returns `{role, city_id, city_name,
  restaurant_ids|null, unrestricted}` so a frontend can reflect the scope.
- Self-registration (`POST /auth/register`) is for `customer` and
  `shop_owner` only — plus the first-ever `super_admin` (bootstrap). Staff
  roles are created only by a Super Admin via `POST /admin/staff`.
- Every restaurant-scoped route checks scope — restaurant A can never read
  or mutate restaurant B's data (tested), a KAM can never touch an unmapped
  restaurant, and a City Manager can never touch another city.
- Frontends never hold service-role keys; the anon key is only for Supabase
  Auth client flows. Frontend role checks are UI convenience only and are
  never trusted: a 403 from the backend is shown as "outside your scope".

## 5. Pickup engine (`backend/app/services/pickup.py`)
1. Load outlet hours + slot capacity for the date.
2. Compute load: pending + scheduled orders overlapping each slot, weighted by
   prep minutes × quantity.
3. Earliest pickup = now + max(item prep) + queue delay + buffer, rounded up
   to the next slot boundary.
4. Reserve: in the order transaction, `SELECT … FOR UPDATE` the slot row
   (Postgres) / transactional decrement (SQLite), insert `pickup_reservations`,
   fail with 409 when remaining is 0.
5. Cancel: release the reservation, restore capacity, write status history.

## 6. Payments (local dev vs production)
- Local: `PAYMENT_PROVIDER=simulated`. `POST /payments/{order}/simulate-paid`
  marks an order PAID; the webhook endpoint still verifies an HMAC signature
  so the code path is identical.
- Production: Razorpay or Cashfree. Same webhook handler, provider-specific
  signature verification (Razorpay `X-Razorpay-Signature`, Cashfree
  `x-webhook-signature`), event-id dedupe, webhook as source of truth.
- Never trust a client-reported payment success.

## 7. Frontend architecture
- `packages/design-system`: tokens (colours, type, radius, shadows), order/
  payment status metadata, `currency()` helper, `nahiq.css` variables.
- `packages/api-client`: typed fetch client, `ApiError`, token handling, plus
  the role contract — `Role` union, `ROLE_LABELS`, `STAFF_ROLES`,
  `isStaffRole()`, `MyScope`, `City`, `StaffUser`, `KamMapping`,
  `ScopedRestaurant`, `AnalyticsOverview`/`AdminOverview`, and typed helpers
  for `GET /admin/my-scope`, `GET /admin/my-restaurants`, `GET /admin/cities`
  (+ POST), `GET /admin/staff` (+ POST), `GET /admin/kam-mappings`
  (+ POST/DELETE), `GET /analytics/overview` and `POST /restaurants`.
  `User` carries `city_id?: number | null` (`GET /auth/me` returns it).
- Web apps: App Router, server components for static shells, client components
  for interactive screens; TanStack Query where data is fetched repeatedly.
- Role-aware shells: `apps/admin` reads `GET /admin/my-scope` and filters its
  nav by role — Super Admin sees everything (Overview, Restaurants,
  Verification, Customers, Orders, Subscriptions, Promotions, Audit log,
  Roles & permissions, Staff & Roles, Cities, KAM dashboard); City Manager
  sees Overview, Restaurants, Verification, Orders, Subscriptions, Analytics;
  KAM sees KAM dashboard, Onboard restaurant, Orders, Analytics. Shop owners
  and customers signing in to the admin app get a clear message and are
  pointed to the Restaurant Portal / mobile app instead. The header badge
  shows the role label (Super Admin / City Manager / Key Account Manager)
  and the manager's city. New admin pages: `/cities` (list + create),
  `/staff` (list + create staff, map/unmap restaurants to KAMs), `/kam`
  (mapped restaurants + analytics + onboarding form), `/analytics` (scoped
  totals + per-restaurant rows), `/onboard`; `/roles` is the read-only
  five-role permission matrix linking to `/staff`. Backend 403s are shown as
  friendly "outside your scope" messages, never as crashes.
- `apps/restaurant` is the Shop Owner surface: its Shell + login admit only
  `shop_owner` (a Super Admin may enter a read-only support view with a
  visible banner — write calls refuse client-side while that flag is set).
  City Managers, KAMs and customers get a message pointing them to the admin
  app / mobile app. The dashboard scopes itself via `GET /admin/my-scope`
  so an owner never lands on another owner's restaurant, and the onboarding
  wizard self-registers a guest shop owner (`POST /auth/register`, role
  `shop_owner`) before creating the restaurant.
- Mobile: Expo Router file routes, Zustand for auth/cart, TanStack Query for
  server data, react-hook-form + Zod for forms.

## 8. Environments
| Env | DB | Auth | Payments | OTP |
|---|---|---|---|---|
| Local dev | SQLite file (default only) | Local JWT | Simulated | Demo code returned by API |
| Staging | Supabase Postgres (transaction pooler :6543) | Supabase Auth | Gateway sandbox | Provider sandbox |
| Production | Supabase Postgres (transaction pooler :6543) | Supabase Auth | Razorpay/Cashfree live | Live SMS provider |

The live database for **all** NahiQ platforms is Supabase Postgres, reached
through the transaction pooler (port 6543) via `DATABASE_URL` in
`backend/.env` (placeholder only in `backend/.env.example` — never a real
password or connection string). The backend normalises a plain
`postgresql://` URL to `postgresql+psycopg://` (psycopg v3) and disables
server-side prepared statements (`prepare_threshold=0`, `pool_pre_ping`),
which the transaction pooler requires — see
`backend/app/core/database.py`. SQLite is the local-dev default only and is
never the production database. Migrations are Postgres-only and run in order
`001_init.sql` → `002_pickup.sql` → `003_roles.sql` → `seed.sql` (003 must
run before the seed — it replaces the old `users.role` CHECK constraint).

Secrets live only in env files (see root `.env.example`); nothing secret is
committed. `data/signups.json` in `apps/web` is the marketing list store for
local dev only.
