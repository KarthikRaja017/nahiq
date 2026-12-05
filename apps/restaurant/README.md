# NahiQ Restaurant Portal (port 3001)

Next.js 16 / App Router / TypeScript / Tailwind 4. Tablet + desktop.

## Run
```bash
npm install
npm run dev   # http://localhost:3001
```
Backend: `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). Start it with
`npm run dev:backend` from the repo root. If it is down, every page shows a
banner: "Backend not reachable at <url> — start it with …".

## Pages
- `/login` — shop-owner login via POST /auth/login. Only `shop_owner` may
  use this portal; a Super Admin may sign in for a read-only support view
  (banner shown, write calls refuse while it is set). City Managers, KAMs
  and customers are refused with a message pointing them to the admin app /
  mobile app. Demo logins (password `demo1234`): `owner@nahiq.demo`
  (Annam Veg + Buhari), `owner.dosa@nahiq.demo` (Dosa Junction),
  `owner.anbu@nahiq.demo` (Anbu Tiffin, Coimbatore). Demo-grade auth: the
  JWT is stored in `localStorage` (`nahiq_token` + `nahiq_user`).
  Do not ship as-is.
- `/onboarding` — 12-step wizard, progress in localStorage. A guest owner
  self-registers first (POST /auth/register, role `shop_owner`), then the
  restaurant is created via POST /restaurants (correct contract fields:
  `cuisine_type`, `default_slot_capacity`) and queued for verification by a
  Super Admin or the City Manager of its city. Reachable without signing in.
- `/` — dashboard from GET /orders + GET /analytics/restaurant/{id}, scoped
  to the owner's own restaurants via GET /admin/my-scope.
- `/orders` — 15s polling, audible-alert toggle (WebAudio beep, off by default),
  only state-machine-legal transitions are offered; pickup OTP via
  POST /orders/{id}/pickup-verify.
- `/kds` — 4-column kitchen display with prep timers and >30 min delay warnings.
- `/menu` — CRUD via POST /restaurants/{rid}/menu-items, PATCH/DELETE
  /menu-items/{id}; availability toggle; customisation groups are local-only
  (no backend endpoint yet).
- `/availability` — **saved locally only**; the contract has no availability
  endpoint yet, so hours/closures/busy/pause live in localStorage.
- `/analytics` — Recharts; falls back to values computed from the orders list
  when GET /analytics/restaurant/{id} is unavailable. Repeat rate cannot be
  derived — orders carry no customer id.
- `/subscription` — plans from GET /subscriptions/plans; plan choice stored
  locally (no subscribe endpoint in the contract); invoices empty state.
- `/staff` — **local stub** (localStorage); no staff endpoint in the contract.

## API wiring gaps (worked around, not hidden)
- `@nahiq/api-client` has no `listMenu` or menu-item write helpers —
  `src/lib/api.ts` adds `apiFetch()` for those contract endpoints with the
  same base URL + Bearer token; `createRestaurant` is now a typed helper in
  the client.
- The `Order` type has no `items` field and no pickup time, so order cards
  show items only when the payload includes them and KDS delay uses age
  (>30 min) instead of pickup time.

## Build notes
- `next.config.ts` is copied from apps/web except `cacheComponents` /
  `partialPrefetching` are removed: they conflict with `export const dynamic =
  "force-dynamic"` on these authenticated pages.
- `react-is` is a direct dependency: recharts 3.x needs it at build time and
  npm does not install it as a peer under `--legacy-peer-deps`.
