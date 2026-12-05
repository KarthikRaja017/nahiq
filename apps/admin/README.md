# NahiQ Super Admin (port 3002)

Next.js 16 / App Router / TypeScript / Tailwind 4.

## Run
```bash
npm install
npm run dev   # http://localhost:3002
```
Backend: `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). Start it with
`npm run dev:backend` from the repo root. If it is down, pages show a banner:
"Backend not reachable at <url> — start it with …".

## Pages (all live via @nahiq/api-client unless labelled)
- `/login` — staff login via POST /auth/login; only Super Admin, City
  Manager and KAM may sign in here. Shop owners are pointed to the
  Restaurant Portal, customers to the mobile app. Demo logins (password
  `demo1234`): `dev@nahiq.demo` (Super Admin), `manager.chennai@nahiq.demo`
  (City Manager, Chennai), `kam.chennai@nahiq.demo` (KAM). A KAM lands on
  `/kam`.
- `/` — overview from GET /admin/overview (scoped keys: `scope`, `users`
  — Super Admin only, otherwise null — `restaurants`, `pending_restaurants`,
  `orders`, `revenue_paise`; raw payload shown).
- `/kam` — KAM dashboard: mapped restaurants from GET /admin/my-restaurants
  + analytics from GET /analytics/overview, plus the onboarding form
  (POST /restaurants — a KAM-onboarded restaurant auto-maps to that KAM).
  Super Admins see the same page platform-wide.
- `/onboard` — onboard a restaurant (POST /restaurants; Super Admin + KAM).
- `/analytics` — GET /analytics/overview: scoped totals + per-restaurant rows.
- `/restaurants` — scoped table from GET /admin/my-restaurants (a City
  Manager sees only their city, a KAM only mapped restaurants) with search +
  verified/city filters and a detail drawer.
- `/verification` — pending queue from GET /admin/restaurants/pending;
  Approve/Reject call PATCH /admin/restaurants/{id}/verify (Super Admin
  anywhere, City Manager in own city; KAMs see the queue but cannot verify).
- `/cities` — Super Admin only: list + create cities (GET/POST /admin/cities).
- `/staff` — Super Admin only: list staff (GET /admin/staff, with city and,
  for KAMs, mapped restaurants), create City Manager / KAM / Super Admin
  (POST /admin/staff; city required for City Manager), map/unmap restaurants
  to KAMs (GET/POST/DELETE /admin/kam-mappings).
- `/roles` — read-only five-role permission matrix; staff management lives on
  `/staff`.
- `/customers` — **derived from orders data, labelled as such**: no
  customer-list endpoint exists in the contract and orders carry no customer
  id/name, so individual customers cannot be listed.
- `/orders` — orders from GET /orders, scoped server-side to the caller's
  restaurants, with order + payment status filters.
- `/subscriptions` — plans from GET /subscriptions/plans; price editing is
  **disabled and labelled "planned — plan editing endpoint not yet in
  backend"**; no subscriptions-list endpoint exists either.
- `/promotions` — **local-only stub** (localStorage); no backend endpoint yet.
- `/audit` — GET /admin/audit-logs, Super Admin only (actor, action,
  timestamp, details; field names are matched flexibly since the log shape
  is not in the contract).

Nav is filtered per role from GET /admin/my-scope; the header badge shows
the role label (Super Admin / City Manager / Key Account Manager) and the
manager's city. Backend 403s are shown as friendly "outside your scope"
messages, never as crashes.

## API wiring gaps
- `Order` has no customer fields; audit-log entry shape is unspecified — all
  handled with labelled fallbacks rather than invented data.
- Demo logins are documented on `/login` (see above) — password `demo1234`
  for all seeded accounts.

## Build notes
- `next.config.ts` is copied from apps/web except `cacheComponents` /
  `partialPrefetching` are removed: they conflict with `export const dynamic =
  "force-dynamic"` on these authenticated pages.
- `react-is` is a direct dependency: recharts 3.x needs it at build time and
  npm does not install it as a peer under `--legacy-peer-deps`.
