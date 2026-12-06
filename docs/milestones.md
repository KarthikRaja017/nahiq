# NahiQ — Milestones

## Milestone 1 — Requirements, flows, design system, architecture ✅ DONE
- `docs/PRD.md` — product, business model, journeys, state machines.
- `docs/architecture.md` — system diagram, backend layering, auth, pickup
  engine, payments, environments.
- `packages/design-system` — brand tokens (purple #351078/#5725C8/#792EFF,
  orange #FF6A00/#FF914D, lavender #F3EEFF/#E9DFFF, text #21133F/#665B79),
  Metropolis, order/payment status metadata, `currency()` helper.
- `packages/api-client` — typed fetch client (auth, restaurants, slots,
  orders, pickup-verify, plans, admin, analytics).

## Milestone 2 — Database schema, migrations, authentication, permissions ✅ DONE
- `db/migrations/001_init.sql` + `002_pickup.sql` — all 40 tables (users,
  roles, sessions, customer profiles/addresses/favourites, restaurants,
  outlets, restaurant users/documents/hours, menu categories/items/variants/
  addons/customisation groups, pickup slots/capacity/reservations/tokens/
  verifications, carts, orders + snapshots + status history, payments/
  transactions/refunds, subscription plans/subscriptions/invoices, reviews/
  ratings, notifications/preferences, support tickets, audit logs, platform
  settings). FKs, unique constraints, indexes, timestamps, soft deletes.
- `db/seed.sql` + `POST /api/v1/seed` — 3 Chennai restaurants with menus;
  plans Starter ₹199 / Growth ₹399 / Premium ₹699 as data rows.
- Backend auth: register/login, bcrypt, JWT (local dev; Supabase JWT switch
  documented), demo OTP, RBAC + restaurant-scope dependency (tested:
  restaurant A cannot touch restaurant B).
- **Caveat (superseded by Milestone 2.1):** at Milestone 2 time the migrations
  had been reviewed, not executed against live Postgres. The live database
  is now Supabase Postgres (transaction pooler, port 6543) — apply
  `db/migrations/*.sql` in order `001` → `002` → `003_roles` →
  `004_compliance_and_billing` → `005_geo` → `006_pricing_billing` →
  `007_terms` → `008_phase4` → `009_otp`, then `db/seed.sql`, in the
  Supabase SQL Editor before pointing the backend at Postgres
  (see `db/README.md`).

## Milestone 2.1 — Role model rework (five roles, server-side scope) ✅ DONE
- Backend (already done, 14 pytest passing — `backend/tests/test_roles.py`):
  exactly five roles — `super_admin`, `city_manager`, `key_account_manager`,
  `shop_owner`, `customer` — enforced in `backend/app/core/deps.py`
  (`visible_restaurant_ids`, `require_staff`, `require_super_admin`,
  `can_access_restaurant`); `db/migrations/003_roles.sql` adds `cities`,
  `kam_restaurant_mappings`, `users.city_id`, `restaurants.city_id` and
  replaces the old `users.role` CHECK constraint. New endpoints:
  `GET /admin/my-scope`, `GET /admin/my-restaurants`, `GET /admin/overview`,
  `GET /admin/audit-logs` (Super Admin only), `GET /admin/restaurants/pending`,
  `GET/POST /admin/cities` (Super Admin only), `GET/POST /admin/staff`
  (Super Admin only; `city_id` required for a City Manager),
  `GET/POST/DELETE /admin/kam-mappings` (Super Admin only),
  `GET /analytics/overview` (staff only), `PATCH /admin/restaurants/{id}/verify`
  (Super Admin anywhere; City Manager in own city; KAM 403),
  `POST /restaurants` (Super Admin, KAM auto-mapped, shop owner; City
  Manager 403), `POST /auth/register` (only `customer`/`shop_owner`
  self-register, plus first-Super-Admin bootstrap).
- `packages/api-client`: `Role` union, `ROLE_LABELS`, `STAFF_ROLES`,
  `isStaffRole()`, `User.city_id`, `MyScope`, `City`, `StaffUser`,
  `KamMapping`, `ScopedRestaurant`, `AnalyticsOverview`, `AdminOverview`,
  typed helpers for all the endpoints above. Existing helpers unchanged.
- `apps/admin`: role-aware Shell — nav filtered from `GET /admin/my-scope`,
  header badge shows the role label (+ city), shop owners/customers get a
  clear redirect message. New pages: `/cities` (list + create),
  `/staff` (list + create staff, map/unmap restaurants to KAMs), `/kam`
  (KAM dashboard: mapped restaurants + analytics + onboarding form),
  `/analytics` (scoped totals + per-restaurant rows), `/onboard`;
  `/roles` is now the read-only five-role matrix (links to `/staff`, no stub
  edit button); Overview/Restaurants/Verification/Orders now use the real
  scoped payloads; backend 403s surface as "outside your scope".
- `apps/restaurant`: confirmed as the Shop Owner surface — Shell + login admit
  only `shop_owner` (Super Admin enters a read-only support view with a
  banner; write calls refuse while it is set); other roles are pointed to
  the admin app / mobile app. Dashboard scopes itself via
  `GET /admin/my-scope`; onboarding self-registers a guest shop owner
  before creating the restaurant. Login hint lists the three shop-owner
  demo logins.
- Database: the live database for ALL NahiQ platforms is Supabase Postgres
  via the transaction pooler (port 6543) — `DATABASE_URL` in `backend/.env`
  (placeholder only in `backend/.env.example`). SQLite is the local-dev
  default only. Migrations run in order `001` → `002` → `003_roles` →
  `004_compliance_and_billing` → `005_geo` → `006_pricing_billing` →
  `007_terms` → `008_phase4` → `009_otp` → `seed.sql`; 003 must run before
  the seed (it replaces the old `users.role` CHECK constraint).
  See `db/README.md`.

### Scope matrix (role × capability)
| Capability | Super Admin | City Manager | KAM | Shop Owner | Customer |
|---|---|---|---|---|---|
| Admin app (`apps/admin`) | ✓ all | ✓ own city | ✓ mapped only | — (Restaurant Portal) | — (mobile app) |
| Restaurant Portal (`apps/restaurant`) | Support view (read-only) | — | — | ✓ own restaurants | — |
| Mobile app (order) | — | — | — | — | ✓ |
| Onboard restaurants | ✓ | — | ✓ (auto-mapped) | ✓ (self, own) | — |
| Verify restaurants | ✓ anywhere | ✓ own city only | — | — | — |
| Create staff / cities / KAM mappings | ✓ | — | — | — | — |
| View audit log | ✓ | — | — | — | — |
| View scoped orders & analytics | ✓ all | ✓ own city | ✓ mapped only | ✓ own restaurants | Own orders only |
| Self-register | First one only (bootstrap) | — | — | ✓ | ✓ |

### Demo logins (all password `demo1234`, seeded by `POST /api/v1/seed`)
| Role | Email | Scope |
|---|---|---|
| Super Admin | `dev@nahiq.demo` | Platform-wide |
| City Manager | `manager.chennai@nahiq.demo` | Chennai |
| Key Account Manager | `kam.chennai@nahiq.demo` | Annam Veg + Buhari Biryani only |
| Shop Owner | `owner@nahiq.demo` | Annam Veg + Buhari Biryani |
| Shop Owner | `owner.dosa@nahiq.demo` | Dosa Junction |
| Shop Owner | `owner.anbu@nahiq.demo` | Anbu Tiffin Centre, Coimbatore |
| Customer | `customer@nahiq.demo` | Own orders only |

## Milestone 3 — Restaurant onboarding & menu management ✅ DONE (foundation)
- `apps/restaurant`: 12-step onboarding wizard (localStorage progress, submits
  to `POST /restaurants`), dashboard, live order management with
  state-machine-legal actions, KDS board, menu CRUD, availability settings,
  analytics (Recharts), subscription + staff pages.
- `apps/admin`: overview, restaurant table, verification queue (approve/reject),
  customers (derived, labelled), orders, subscriptions, promotions (local
  stub), audit log, roles matrix.
- `apps/mobile`: full route tree (splash → onboarding → location → auth →
  home/search/restaurant/cart/checkout/orders/profile), guest browsing, demo
  OTP, customisation sheet, single-restaurant cart, slot picker, idempotent
  checkout, pickup QR + OTP, reorder, ratings.
- `apps/web`: marketing site copied intact (Home / About / For Restaurants,
  working `/api/notify` launch list).
- **Known gaps (labelled in-app/README):** availability + staff + promotions
  save locally only (no backend endpoints yet); menu customisation groups are
  local-only in the portal and client-side in mobile (server must honour
  variant/add-on deltas — see API gaps below); admin customers page derives
  from orders (no customer endpoint, orders carry no customer id); order
  payloads carry no itemised lines for receipts; no coupon/reviews/account-
  deletion endpoints yet.

## Milestone 4 — Location-based discovery (Zomato/Swiggy-style) ✅ DONE
- Backend (`backend/app/services/geo_service.py`, `backend/app/routers/discovery.py`):
  Haversine distance + ETA (distance ÷ 25 km/h city speed, min 5 min) computed
  server-side; `GET /restaurants/nearby` (default 4 km radius, nearest first)
  and `GET /restaurants/along-route` (OSRM road route when reachable, straight-line
  corridor fallback, `mode` reported, `route_geometry` polyline returned).
  Only verified + active restaurants with coordinates appear; open/closed from
  `restaurant_hours` (IST). `db/migrations/005_geo.sql` adds geo indexes and
  backfills coordinates; seed now has 8 restaurants (7 in Chennai) with real
  coordinates. `GET /restaurants` also returns derived `is_open` /
  `accepts_orders` / `cuisines` (the mobile app already expected them).
- Mobile (`apps/mobile`): GPS permission flow + manual area pick in
  `src/store/location.ts` (persisted); Home "Near you — within 4 km" section
  with 2/4/8 km radius chips; Map tab with OpenStreetMap/Leaflet pins (WebView —
  react-native-maps was deliberately avoided: it needs a native dev build);
  Route Planner screen (origin = current location or area, destination = area,
  corridor chips, route polyline + "N restaurants along this route").
- Tests: `backend/tests/test_geo.py` — 8 tests (Haversine, ETA, 4 km filter,
  radius sort, invalid coords, route corridor, unverified exclusion). Full
  suite: 22 passed. Live check: nearby 4 km from T. Nagar → 3 restaurants;
  T. Nagar → Anna Nagar route → OSRM, 9.09 km / 11 min, 3 restaurants on it.
- Still open in discovery: dish-level search, saved-locations sync, Google
  Maps (needs a `GOOGLE_MAPS_API_KEY` if the team wants it later).

## Phase 3 — Legal suite ✅ DONE

> **⚠️ Legal-counsel review required before public launch.** Every legal page
> carries the header note “Draft — have reviewed by Indian legal counsel
> before public launch.” The Grievance Officer contact details are
> placeholders marked [TO BE FILLED] and must be completed by the team.
> Nothing in Phase 3 is legal advice.

- `apps/web`: real legal pages (not placeholders) — `/terms` (Customer Terms
  of Service), `/partner-terms` (Restaurant Partner Terms & Subscription
  Agreement), `/privacy` (Privacy Policy, DPDP Act 2023), `/refund-policy`
  (Refund/Cancellation Policy) — sharing `components/legal/LegalPage.tsx`
  (draft-review banner, version 1.0, governing law India). Footer Legal
  links now point at all four pages. Content covers: NahiQ as pickup-first
  facilitator (restaurant responsible for food quality, allergens, FSSAI);
  ₹0 platform fee / 0% commission, menu prices + GST, payment authorisation
  & gateway terms; pickup-slot reservation, OTP/QR handover, late/no-show
  holding (up to 30 min) & forfeiture; free cancellation before acceptance,
  post-acceptance/rejection refunds via gateway within 5–7 business days;
  FSSAI obligations + automatic suspension on expiry; subscription billing
  (Starter ₹299 / Growth ₹599 / Pro ₹999, monthly/annual, multi-outlet
  discounts, Founding 50 60-day trial + 12-month price lock), advance
  billing, auto-renewal, 7-day failed-payment grace period then
  downgrade/suspension, no refund of partial cycles (except
  statutory/defect cases), gateway charges disclosure; order SLA (acceptance
  timeout, accurate prep time, honouring reserved slots); suspension,
  prohibited conduct, IP, limitation of liability; Grievance Officer (IT
  Rules 2021 / Consumer Protection E-Commerce Rules 2020) with [TO BE
  FILLED] placeholders; DPDP Act 2023 data collection (OTP/phone, location),
  retention, account-deletion right.
- `apps/mobile`: `app/terms.tsx` and `app/privacy.tsx` expanded from
  4-paragraph placeholders into the full Customer Terms / DPDP privacy
  policy (condensed but complete); new `app/refund-policy.tsx`; linked from
  Profile (Support & legal) and Help. Mobile register now has a terms
  checkbox (links to Terms/Privacy) and sends `terms_accepted: true`.
- `apps/restaurant`: onboarding step 11 (“Terms”) now links the Partner
  Terms (nahiq.in/partner-terms, version 1.0) with a checkbox required
  before submit; submit sends `terms_accepted: true` on both the
  shop-owner registration and the restaurant creation.
- Backend + DB: `db/migrations/007_terms.sql` adds nullable `terms_version`
  VARCHAR + `terms_accepted_at` TIMESTAMP to `users` and `restaurants`;
  `CURRENT_TERMS_VERSION = "1.0"` in `backend/app/core/config.py`;
  `POST /auth/register` and `POST /restaurants` accept
  `terms_accepted: true`, reject without it (400 — after the role/scope
  checks, so forbidden-role/scope attempts still 403), and stamp the
  version + timestamp (exposed in `user_out` / `restaurant_out`).
  `packages/api-client` types updated (`User` / `ScopedRestaurant` /
  `RestaurantCreateInput` / register payload).
- Tests: `backend/tests/test_terms.py` (4 tests — register stores
  version/timestamp, register without the flag is rejected, onboarding
  stores terms, onboarding without the flag is rejected); existing test
  helpers/payloads updated to send `terms_accepted: true`. Full backend
  suite: 57 passed.
- Still open: Grievance Officer details [TO BE FILLED]; legal-counsel review
  of all four pages; OTP-only sign-in (`POST /auth/otp/verify`) creates an
  account without a terms stamp (nullable by design — re-acceptance flow
  for those accounts is not built yet); the partner-terms link in the
  restaurant portal points at the production marketing domain
  (https://nahiq.in/partner-terms).

## Phase 4 — Kitchen & discovery hardening ✅ DONE
- Backend (`db/migrations/008_phase4.sql`, `backend/app/services/order_service.py`,
  `backend/app/routers/{coupons,customers,waitlist}.py`): server-side variant/add-on
  pricing — order totals are recomputed from menu prices + DB variant/add-on
  deltas (by id or by name, so the mobile CustomiseSheet's size/add-on names
  resolve); client-sent totals/unit prices are ignored. Coupons table +
  `POST /coupons/validate` + server-side discount in order totals (Growth/Pro-gated
  creation). Real hours (`GET/PUT /restaurants/{rid}/hours`) and availability
  (`PATCH /restaurants/{rid}/availability`, incl. busy-mode — Growth/Pro-gated —
  and slot-capacity overrides). Restaurant staff (Pro): invite/list/update/remove
  (`cashier`/`kds`/`pickup-verifier`/`manager`), limited staff blocked from
  refunds and billing changes. Customer endpoints: cart sync (`GET/POST /carts/me`),
  saved addresses, favourites, reviews (report → flagged, staff moderate → hidden),
  account deletion (`DELETE /customers/me`, soft-delete + anonymise).
  Background jobs `backend/app/jobs/auto_reject.py` (10 min, env
  `ORDER_ACCEPT_TIMEOUT_MINUTES`, refunds queued for paid orders) and
  `unpaid_expiry.py` (15 min, env `UNPAID_ORDER_TIMEOUT_MINUTES`) — both
  idempotent, audit-logged, reusing the pickup slot-release logic.
  Waitlist in Postgres (`POST /api/v1/waitlist`); the web `/api/notify` proxies
  to it when `NEXT_PUBLIC_API_URL` is set, with the JSON file as dev-only fallback.
- Security: slowapi per-IP limits on login/register/OTP/order creation + a
  per-account failed-login guard (5/min → 429); JWTs carry a `jti`, sessions
  are recorded in `user_sessions`, logout revokes, revoked/suspended tokens
  are rejected; password reset (hashed, 1h, single-use token; reset link
  logged in dev only — real email needs Resend). Production startup fails on
  a weak/default `JWT_SECRET` or missing `CORS_ORIGINS`; strict CORS from env
  in production. `/simulate-paid` verified dev-only (already gated).
- Frontends: restaurant portal availability + staff pages wired to the real
  endpoints (upgrade prompt, not a crash, when the plan gates the feature);
  mobile cart/checkout validate coupons server-side and sync the cart
  best-effort, favourites/saved-locations read the server lists, delete-account
  calls the real endpoint. `packages/api-client` has typed helpers for all of it.
- Tests: `backend/tests/test_phase4.py` (22 tests). Full backend suite: 79 passed.
- Still open: Resend email for password reset (link is dev-logged only);
  real SMS OTP provider; live payment gateway for auto-reject refunds
  (Refund rows are created PENDING, no gateway call yet).

## Phase 5 — Live keys & go-live (prepared, NOT executed) ✅ DONE
- No external accounts were created. `docs/go-live.md` is the full checklist:
  Supabase, Razorpay/Cashfree, MSG91/Twilio, FCM, Resend, Sentry, domains +
  SSL, background-job cron, load test, launch-day smoke test.
- OTP provider interface (`backend/app/services/otp.py`): demo / MSG91 /
  Twilio, selected by `OTP_PROVIDER`; DB-backed state in `otp_codes`
  (`db/migrations/009_otp.sql`, codes hashed, 5 attempts, 60s resend
  cooldown, 10-min expiry, single-use). Demo mode is refused in production.
  Auth OTP endpoints now use it; tests in `backend/tests/test_phase5.py`.
- Live payment checkout: `POST /api/v1/payments/create-checkout` returns a
  Razorpay Order / Cashfree Session when keys are configured, else 503
  "not configured" (simulated stays dev-only). Webhook verification is now
  provider-specific (Razorpay `order_id|payment_id`, Cashfree
  `timestamp + raw_body`, generic HMAC fallback). Gateway refunds:
  `refund_via_provider()` issues real Razorpay/Cashfree refunds and records
  the provider refund id; unconfigured live providers leave the refund
  PENDING instead of moving money.
- Full backend suite: 84 passed (79 + 5 new Phase 5 tests).

## Phase 1 (enhancement) — Customisation, Ready-Time, Zones, Quick Pickup Pass ✅ DONE (2026-12-06)

Migrations 010–012 (Postgres-compatible, `db/migrations/`):
- **010_customisation.sql** — `customization_groups` (single|multi|text, required, min/max),
  `customization_options` (extra price, availability, default, image), `customization_conditions`
  (depends_on_option/group, selected|not_selected), `product_customization_groups` (attach + overrides),
  `customization_templates` + `template_groups`/`template_options`,
  `order_item_customizations` (names + prices snapshotted at order time).
- **011_zones_capacity.sql** — `zones` (college|it_park|corporate|food_court|other, pickup points,
  operating rules), `restaurant_zones`, `kitchen_capacity` (concurrent / per-15-min / staff /
  counters / busy / paused), `prep_time_rules`, `scheduled_pickup_reservations`,
  `pickup_passes` (SHA-256 hashes only — raw QR token / OTP never stored), `orders.pickup_mode` +
  `orders.scheduled_pickup_at`.
- **012_offers_images.sql** — `coupons.funding_source` (restaurant_funded|nahiq_funded) +
  `image_url`; `image_assets` metadata (owner_type, kind logo|cover|gallery|product|variant|addon|
  banner|offer|ad|cuisine|zone, storage_path, dimensions, alt text, sort order, is_public).

Backend:
- Customisation engine (`services/customisation.py`, `routers/customisations.py`): CRUD for
  groups/options/conditions/templates, attach template to products (copy-on-attach — later edits
  independent, conditions remapped to the copies), `GET /menu-items/{id}/customisations` returns
  ONLY that product's groups, required first, with conditions; order-time validation (group/option
  exists for the product, available, required present, min/max, conditions satisfied) + server-side
  pricing — client totals rejected on mismatch.
- Smart Ready-Time Engine (`services/ready_time.py`): estimate from live accepted/preparing orders,
  per-item prep times (+ prep_time_rules overrides), kitchen capacity, staff/counters, busy mode,
  scheduled orders in the window; overload → longer estimate, Quick Pickup disabled when it cannot
  be met, suggested scheduled time. `GET /restaurants/{id}/ready-time` and
  `GET /pickup/scheduled-availability` (only available 15-min windows).
- Smart checkout: Quick Pickup default (no slot), Schedule for Later reveals date/time with only
  available windows, revalidated before confirmation; scheduled orders reserve 15-min window
  capacity (409 when full) and release it on cancel/reject.
- Quick Pickup Pass: `POST /orders/{id}/pickup-pass` issues a single-use QR token + OTP when READY
  (raw values returned once, hashes only stored); `POST /orders/{id}/pickup-verify-qr` verifies;
  a second attempt is rejected (order no longer READY + pass consumed). OTP verification consumes
  any unused pass too. `GET /orders/{id}/history` returns the status trail.
- Zones (`routers/zones.py`): CRUD (Super Admin / City Manager), map restaurants, list restaurants
  by zone, `zone_id` filter on `/restaurants/nearby` and `GET /restaurants`. Kitchen capacity +
  prep-time rules endpoints (restaurant scope).
- Images (`routers/images.py`): metadata CRUD, platform banners/cuisine/zone images (Super Admin);
  signed-upload kinds extended (gallery, product, variant, addon, banner, offer, cuisine, zone).
  Private files are never served via public URLs.
- Coupons carry `funding_source`; restaurants expose `sponsored` (active sponsored add-on) in
  discovery/list responses. Restaurant-facing promotions endpoints
  (`GET/POST /restaurants/{id}/promotions` — request, NahiQ activates).
- Full backend suite: 100 passed (84 existing + 16 new Phase 1 tests: customisation validation +
  pricing, conditional questions incl. option-only conditions, template copy independence, ready-time overload, scheduled
  overbooking prevention, QR/OTP single-use, status history, duplicate-order prevention, zones,
  image metadata).
- Live end-to-end smoke test (2026-12-06, temp SQLite DB, real uvicorn):
  browse → customise (Size=Large → conditional "Choose a drink") → Quick
  Pickup checkout → simulated payment → ACCEPTED → PREPARING → READY →
  QR pickup pass → verified COLLECTED → second verification rejected (400);
  server pricing ₹279 + 5% GST = ₹292.95; Idempotency-Key duplicate blocked.
  38/38 steps passed. A real bug was found by the smoke test and fixed:
  option-only conditions (no `depends_on_group_id`) never resolved — fixed
  in `services/customisation.py` + mobile `CustomiseSheet`, with a new
  regression test (`test_conditional_group_option_only_condition`).

Customer mobile app (`apps/mobile`):
- Bottom nav is exactly five items: Home, Explore, Cart, Orders, Account (Map/Search kept as
  hidden routes, not tabs).
- Home redesigned around the reference layout (zone/location header, greeting, search, category
  circles, platform banner carousel when banners exist, near-you, quick pickup, restaurants with
  offers, popular, popular dishes, Sponsored, favourites, recently viewed).
- Explore: listing + cuisine categories + search/filters + sort (popularity, rating, price, ready
  time) + veg/non-veg + currently-accepting + offers + distance within the selected zone.
- Search screen: restaurant name, food item (dish-level results), cuisine, category; recent +
  suggested searches, filters, sorting.
- Restaurant details: favourite toggle, live ready-time estimate, available offers, pickup
  instructions (counter), ratings + reviews, best sellers, only available items shown.
- Product customisation: `CustomiseSheet` fetches ONLY that product's groups, required before
  optional, single/multi/text, conditional questions working, dynamic price, required validation;
  no groups → direct add. Cart lines carry images; editing customisations recalculates price.
- Checkout redesigned (replaces the old screen): Quick Pickup default with dynamic ready time +
  workload display, Schedule for Later reveals date/time only then, order summary with thumbnails,
  pickup info, payment methods (UPI, cards, other online, Pay at Counter), full bill before payment,
  processing / success / failure screens with retry, order confirmation. No promo banners in checkout.
- Orders: live tracking, status history, QR/OTP pass when ready, support + cancellation per policy;
  reorder re-checks availability and today's prices; reviews submit to the real API.
- Account: My Orders, Favourites, Reorder, Ratings & Reviews, Notifications, My Profile, Payment
  History, Help & Support, Account Settings.

Restaurant dashboard (`apps/restaurant`):
- Sidebar: Dashboard, Orders, Menu Management, Kitchen & Pickup, Offers & Coupons, Advertising,
  Analytics & Reports, Customers, Outlet Management, Payments & Billing, Settings (existing pages
  kept: Kitchen Display, Availability, Subscription, Staff, Onboarding).
- Dashboard adds avg prep time, active offers, recent transactions. Orders show customisation
  snapshots + pickup mode and verify by OTP or QR. Menu Management has the real Customisation
  Builder (groups/options CRUD, reorder, enable/disable, customer preview, templates save/attach,
  copy-on-attach) — the old localStorage-only groups are gone.
- Kitchen & Pickup: operating hours, item prep-time rules, kitchen capacity, max orders per window,
  pickup counters, busy mode, pause ordering, scheduled pickup limits.

## Phase 2 (Growth) — Offers & Coupons, Advertising, Growth Analytics, Admin, Customer Account ✅ DONE (2026-12-06)

Migration **013_phase2_growth.sql** (after 012): `offers` (%/fixed/BOGO/free-item, min/max discount,
buy/free quantities, product/category/outlet/zone lists, eligibility, funding_source, banner image);
coupon extension columns (max discount, first-order-only, per-customer limit, product/category/outlet/
zone restrictions); `coupon_redemptions` ledger (applied|released — source of truth for limits and
funding split); `orders.offer_id` + `orders.discount_funding_source`; `ad_packages` (5 seeded packages)
+ `ad_campaigns` (draft→pending_approval→approved/active, demo/paid payment, review reason) +
`ad_events` (impression|click|menu_visit, real events only); `customer_favourite_items`.

Backend:
- Coupons/offers fully server-validated (`services/coupons.py`, `services/offers.py`): validity window,
  min order, max-discount cap, total + per-customer limits, first-order-only, outlet/zone and
  product/category restrictions. One discount per order — coupon OR offer, never both (400).
  Redemption released (ledger + `used_count`) on cancellation and on payment failure (webhook).
  Funding tracked separately restaurant-funded vs NahiQ-funded on every discount record; split in
  growth analytics, CSV export and invoices (discount row labelled by funder).
- Advertising (`routers/advertising.py`, `services/advertising.py`): packages are DB data (Local Boost
  ₹499/7d, Featured ₹999/14d, Popular Choice ₹799/14d, Zone Sponsor ₹1,499/30d, Monthly Spotlight
  ₹2,999/30d), never hardcoded in UI. Owners submit campaigns for approval (demo payment labelled
  "demo — no real money moved"; live gateway path returns 503 without keys). Admin approval required
  before live; rejection needs a reason. Sponsored restaurants get the "Sponsored" label on Home/
  Explore from a live campaign as well as from a sponsored add-on. Events are recorded only for live
  campaigns, from the mobile app — never fabricated. No ads in cart/checkout/payment/tracking.
  `GET /advertising/restaurants/{id}/live` lets the app find the live campaign to record against.
- Order preview + reorder preview (`services/order_service.py`): `POST /orders/preview` returns
  server-computed subtotal/discount/GST/total (checkout no longer hardcodes 5% GST client-side);
  `GET /orders/{id}/reorder-preview` re-checks availability, current prices and customisation options
  and returns per-line status (available/changed/unavailable) with change text and new totals.
- Growth analytics (`GET /analytics/restaurant/{id}/growth` + `export.csv`): repeat rate/customers,
  prep-time trend, zone performance, funding split, campaign performance (redemptions, orders
  generated, discount funded, campaign revenue, conversion rate), ad events; top items carry
  thumbnails. `GET /restaurants` and `/restaurants/nearby` now also return `min_price_paise`
  (cheapest available dish) — drives the Explore/Search "Price: low to high" sort.
- Admin (`routers/admin.py`): platform promotions (NahiQ-funded coupons/offers), customer list +
  detail (orders, favourites, redemptions, reviews, complaints), refunds list; refunds via
  `POST /refunds` are never auto-issued — PENDING when no gateway is configured, with audit log.
- Customers (`routers/customers.py`): favourite items CRUD + profile (display name, avatar, dietary
  preference veg/non_veg/vegan/jain, date of birth). READY transition now creates an `order_ready`
  notification carrying the order id, so the app can show the pickup counter + instructions.
- Seed/demo images: verified-loading Unsplash photos per dish (24) and per restaurant cover (8) in
  `services/seed_service.py` + `db/seed.sql`; every URL returned HTTP 200 when verified.
- Tests: 21 new Phase 2 tests (coupon eligibility/limits, funding separation, redemption release on
  cancel + payment failure, incompatible coupon+offer, ad approval flow, order preview server GST,
  reorder preview diff, favourite items, profile + admin customer detail, platform promotions +
  growth + CSV, READY notification, min-price/sponsored flag, live-campaign lookup + events).
  Full backend suite: **121 passed** (100 existing + 21 new), verified 2026-12-06.
  Verification found and fixed 7 bugs (see "Verification fixes" below); `py_compile`
  clean on all backend files.

Restaurant dashboard (`apps/restaurant`): Offers & Coupons rewritten as one page, three tabs
(Offers / Coupons / Analytics) with banner upload + preview; Advertising rewritten against ad
packages/campaigns (package cards from data, creative upload + preview, demo-payment labelling,
status + real impressions/clicks/menu visits); Analytics adds a Campaigns & growth tab (funding
split, repeat rate, prep-time trend, zone performance, campaign + ad performance) and CSV export;
top-selling items show thumbnails.

Super Admin (`apps/admin`): Ad Management (approve/reject with reason, package pricing/duration),
Platform Promotions (NahiQ-funded, funding split shown), Customers (real list + detail page),
Orders page gains a refunds section (reason required, audit-logged, PENDING when no gateway),
Subscriptions gains Renew/Cancel actions, Banners & images (home banners, cuisine, zone images via
the Phase 1 image endpoints).

Customer mobile app (`apps/mobile`): Favourites now covers dishes (thumbnails, add/remove) as well
as restaurants; Reorder shows the server diff (changed/unavailable lines, old→new prices, new
totals) before anything is added; order detail shows item thumbnails and per-item stars in the
review; restaurant page shows live offers (incl. NahiQ promotions), dish favourite hearts, review
reporting, Sponsored label and real ad events; Home has a Live offers strip; Explore/Search price
sort now works (server `min_price_paise`); order history shows thumbnails; checkout totals come
from the server preview; Notifications lists real notifications with pickup counter + instructions
on ready-to-collect; My Profile / Payment History / Account Settings are now real screens (the
profile rows previously pointed at the wrong screens); Help & Support can raise a real support
ticket and lists the customer's tickets; `SlotPicker.tsx` deleted (dead code).

✅ Verified 2026-12-06 (after the Phase 2 build session): backend pytest **121 passed**;
`npm run build` passes for website, restaurant and admin; mobile `npx tsc --noEmit` clean;
live 20-step smoke test passed (offer + coupon → cart → order → cancel → redemption released →
ad campaign → admin approve → Sponsored on Home → reorder price-change diff). Verification fixes
applied in this pass: (1) `Order.order_number` AttributeError on the READY transition (used
`getattr` fallback to the order id); (2) ad packages never persisted outside app startup because
`ensure_ad_packages` only flushed — it now commits, and is called from campaign creation and
package update; (3) `campaign_events` counted nothing because stored types are singular
("impression") while the output keys are plural — mapped explicitly; (4) coupon test registered
a second customer with the first customer's email — test fixed; (5) profile test read
`cust["email"]` but `/auth/register` returns `{"access_token", "user": {...}}` — test fixed to
`cust["user"]["email"]`; (6) min-price test listed an unverified restaurant — test now approves it
first via the admin verify endpoint; (7) type errors fixed: api-client `signUpload` kind union
missing `"ad"`, `AdminCustomerDetail.orders` (`Order[]` vs base `number`) via `Omit`, admin detail
page rendering the orders array directly (now `.length`), mobile `C.primary` → `C.primaryPurple`
and a nullable price passed to `inr()`. Commit: Phase 2 work + these fixes (local only, not pushed).

## Phase 3 (Differentiation) — Break-Time Ordering, Advanced Capacity, Group Ordering, Advanced Zones, Personalised Promotions, Campaign Analytics ✅ DONE (2026-12-06)

Migration **014_phase3.sql** (after 013): `kitchen_capacity` gains
`throughput_prep_minutes_per_staff_15min` (default 30), `busy_reason`, `pause_message`;
`offers` gains `target_audience` (all|lapsed|inactive) + `min_inactive_days` (default 14);
`orders.attributed_campaign_id` (server-set only); `zones.banner_image_url`;
new tables `zone_pickup_points` (name, lat/lng, instructions, sort order) and
`group_orders` (token, organiser, deadline, OPEN|LOCKED|CANCELLED, order_id) +
`group_order_items` (price at add time; checkout re-prices).

Rules decided and documented in code (see `services/capacity.py`, `services/break_time.py`,
`services/advertising.py`, `routers/group_orders.py`):
- **Break-time fit** = ready-time estimate (Smart Ready-Time Engine, incl. live queue + busy mode)
  + travel ETA (geo service) + 5-min pickup buffer. A restaurant whose total exceeds the break is
  NEVER recommended; when none fits, the API says so honestly with the nearest alternatives and
  their times. Options: 15/30/45/60 min.
- **Capacity bucket** = one 15-min window; capacity is the smaller of `max_orders_per_15min` and
  staff prep capacity (`staff_count × throughput_prep_minutes_per_staff_15min` prep-minutes).
  One order's prep load is its longest line's prep time (parallel-kitchen assumption). Quick
  Pickup and scheduled orders both reserve the bucket; cancelling/rejecting releases it
  (quick orders stop being active; scheduled reservations flip to `released`).
- **Group ordering**: view is public via `/group/{token}`; adding items needs login (never
  anonymous checkout); the organiser checks out and pays once. Every add re-validates like a
  normal order line (availability, current price, customisations). Adds blocked after the
  deadline or after lock. Checkout re-prices at current menu prices; order lines snapshot the
  checkout prices.
- **Campaign attribution (honest rule)**: an order counts as campaign-attributed ONLY when the
  ordering customer recorded an impression/click/menu_visit for that campaign on the same UTC
  calendar day, before placing the order (most recent event wins). Stored on
  `Order.attributed_campaign_id` at order creation; never set from the client.
- **Targeted promotions**: `lapsed` = has ordered before AND last order ≥ min_inactive_days ago;
  `inactive` = no (non-cancelled) order in the last min_inactive_days (includes never-ordered).
  Enforced server-side in `validate_offer` and in recommendations surfacing.

Backend:
- `services/capacity.py` (new): bucket floor/load, prep-load per order, `bucket_has_room` /
  `check_bucket_or_raise`, queue position, `live_capacity` (next 8 buckets), next available
  scheduled time. `services/ready_time.py`: estimate now returns `queue_position`,
  `orders_ahead`, `prep_minutes`, `current_bucket`, and a full bucket also blocks Quick Pickup.
  `services/order_service.py`: scheduled orders get the prep-bucket check (409 with reason);
  attribution is recorded at order creation.
- `services/break_time.py` (new) + `GET /restaurants/break-time-fit` and `break_minutes` on
  `GET /restaurants/nearby` (each restaurant gets `break_fit` with `fit_label`).
- `routers/group_orders.py` (new): create / public view / mine / add item / organiser-only
  remove / organiser-only checkout / cancel.
- Zones (`routers/zones.py`): structured pickup-point CRUD, `GET /zones/{id}/offers`
  (zone-specific offers), banner URL, live capacity
  `GET /restaurants/{id}/kitchen-capacity/live` (restaurant-scoped; customers get 403).
- `services/recommendations.py` (new) + `GET /recommendations/personalised`: top dishes/cuisines/
  restaurants from real order history ("Because you ordered Biryani"); no-history fallback to
  popular/zone offers, honestly labelled.
- `services/advertising.py`: `campaign_analytics` (daily impressions/clicks/menu visits, CTR,
  attributed orders/revenue, spend vs revenue, best creative) + `platform_campaign_analytics`;
  `GET /advertising/campaigns/{id}/analytics` (restaurant scope) and `GET /admin/ads/analytics`.
- Tests: 15 new Phase 3 tests in `backend/tests/test_phase3.py` (break-time fit/exclusion/
  busy-mode, bucket prep overbooking + queue position + scheduled release on cancel, live
  capacity view, group flow/lock/deadline/re-price/organiser-only, zone pickup points/offers/
  rules, personalised history + no-history fallback, lapsed-target enforcement, campaign
  analytics + honest attribution). Full backend suite: **136 passed** (121 existing + 15 new).
  Verification fixed 1 bug in this pass: `ready_time` crashed (`'str' object has no attribute
  'isoformat'`) when a full bucket set `suggested_scheduled_time` as a string — it now keeps the
  datetime until serialisation; plus a test fix (break-time far restaurant sits outside the
  default 4 km radius, so the test passes `radius_km=8`).

Restaurant dashboard (`apps/restaurant`): Kitchen & Pickup gains a live capacity card (next 8
buckets, queue, busy reason, pause message), throughput-per-staff input, busy-reason and pause-
message fields, and per-item prep-time rules with remove; Advertising gains per-campaign analytics
(daily series, CTR, attributed orders/revenue, spend vs revenue, best creative, attribution rule).

Super Admin (`apps/admin`): new Zones page (create/edit zones, pickup points, assign/remove
restaurants, rules, banner) in the nav; Platform Promotions offer form gains target audience
(lapsed/inactive) + minimum inactive days; Ad Management gains platform-wide campaign analytics.

Customer mobile app (`apps/mobile`): Home/Explore break-time picker (15/30/45/60) + "Fits my
break only" filter, fit line on restaurant cards ("Ready in ~18 min — fits your 30-min break"),
zone info panel (pickup points + hours) when a zone is selected, personalised "Because you
ordered …" offers strip, restaurant page shows break fit + kitchen queue position + "Start a
group order" (deadline 1 h, shareable link), new `/group/{token}` screen (public view, login to
add, organiser-only checkout), route planner shows zone pickup points as markers + list.

✅ Verified 2026-12-06 (after the Phase 3 build session): backend pytest **136 passed**;
`npm run build` passes for website, restaurant and admin; mobile `npx tsc --noEmit` clean;
live smoke test passed (30-min break → only fitting restaurants → group order created, second
customer added 2× Dosa, organiser checked out → capacity bucket blocked a second Biryani
Quick Pickup with 422 + next scheduled time → campaign analytics showed the real 2 impressions /
1 click / 1 menu visit, CTR 50%, spend ₹999). No servers left running; secret grep clean
(only pre-existing demo/test passwords). Commit: Phase 3 work (local only, not pushed).

## Phase 4 (Scale) — Multi-Outlet, Advanced Reports, Integrations, Loyalty, Automated Marketing ✅ DONE (2026-12-06)

Migration **015_phase4_scale.sql** (after 014): `menu_items.cost_price_paise`
(optional — margin in reports only when set); `restaurant_outlets` gains
`pickup_counter`, `pickup_instructions`, `slot_capacity`,
`max_concurrent_orders`, `max_orders_per_15min`; new tables
`outlet_item_overrides` (price/availability per outlet),
`outlet_hours`, `outlet_staff`, `webhook_endpoints` +
`webhook_deliveries` (outbox), `aggregator_credentials` +
`aggregator_orders`, `loyalty_accounts` + `loyalty_transactions`,
`marketing_campaigns` + `marketing_sends`, `scheduled_report_exports`;
`orders` gains `points_earned`, `points_redeemed`,
`points_discount_paise`, `source` (nahiq|aggregator); loyalty rates seeded
in `platform_settings` (`loyalty_earn_paise_per_point`=1000,
`loyalty_point_value_paise`=100, `loyalty_max_redeem_percent`=20).

- **A. Multi-outlet** — plan limits kept and verified (Starter 1 / Growth 3 /
  Pro 10, `billing.require_entitlement`). Per-outlet price/availability
  overrides are applied server-side at order time (the outlet price is
  what the customer pays); per-outlet hours, capacity and pickup counters;
  per-outlet staff assignment (must already be restaurant staff); outlet
  switching in the restaurant dashboard (Orders/KDS/Reports scope to the
  selected outlet); outlet-level analytics; customer app shows the outlet
  with its own hours/capacity and pickup instructions, and orders are tied
  to the outlet. Per-outlet capacity is enforced independently (15-min
  order count + per-outlet slot count — other outlets never count).
- **B. Advanced reports** — restaurant: sales (daily/weekly/monthly),
  item performance (revenue + quantity + margin only when a cost price is
  set), peak hours, zone performance, customer cohorts/repeat rate,
  discount funding split (restaurant vs NahiQ, from the redemption ledger),
  scheduled exports (CSV download now; email export only when an email
  provider is configured — the record says `email_status: not_configured`
  while `RESEND_API_KEY` is absent). Admin: platform GMV, orders, revenue
  by city/zone, restaurant ranking, subscription MRR, ad revenue (paid
  campaigns only — demo campaigns counted separately, never mixed), refund
  rate, acceptance rate. All figures from real DB queries; date-range
  filters everywhere; `?format=csv` on every report.
- **C. Integrations** — outbound webhooks with HMAC-SHA256 signatures
  (`X-NahiQ-Signature`, `X-NahiQ-Event`) and a real outbox + retry job
  (5 attempts; backoff 1m/5m/15m/60m/240m; then `failed`), never
  fire-and-forget — see `docs/integrations.md`. Aggregator intake: signed
  inbound `order.created`, deduped by `(aggregator, external_order_id)`,
  priced from NahiQ's menu, lands as `PENDING_ACCEPTANCE`. This is a
  **generic** route — NOT a live Zomato/Swiggy integration. KDS: audible
  new-order alert toggle (Web Audio beep, no external dependency) and a
  print-friendly order ticket. Note: webhook delivery bypasses any egress
  proxy (`trust_env=False`) so localhost/test targets are reachable.
- **D. Loyalty** — 1 point per ₹10 paid (rate in `platform_settings`,
  never hardcoded), 1 point = ₹1, at most 20% of the subtotal per order
  (both configurable by Super Admin). Points are earned only on PAID
  orders (idempotent), deducted only on successful payment, and refunded
  on cancellation/rejection/refund (earned points reversed too).
  Tiers from trailing-90-day paid spend: Regular < ₹5,000, Gold
  ₹5,000–19,999, Platinum ≥ ₹20,000. Gold/Platinum birthday-month coupon
  is delivered by a `birthday` marketing campaign with `min_tier: Gold`.
  Balance + tier + history visible in the mobile Account screen; points
  redeemable at checkout with server-side validation.
- **E. Automated marketing** — admin creates campaigns (`lapsed`,
  `first_order`, `birthday`, `welcome`) with audience rules, coupon
  template and pause/resume; the job (`POST /integrations/jobs/run-marketing`
  or `python -m app.jobs.marketing_campaigns`) evaluates real customer
  data, creates a per-customer coupon + in-app notification, and records
  a send with status `queued`. Frequency cap enforced: max 1 message per
  customer per campaign per 7 days, plus a UNIQUE
  `(campaign, user, period_key)` constraint — a re-run sends nothing new.
  Email/SMS stay behind the provider interface: in demo mode nothing is
  claimed as sent.
- **Verification (2026-12-06):** backend `pytest`: **151 passed**
  (136 existing + 15 new Phase 4). `npm run build` passes for website,
  restaurant and admin; mobile `npx tsc --noEmit` clean. Live 21-step
  smoke test passed (script: `/tmp/nahiq-phase4-smoke.py`, not committed):
  second outlet at a different price → order at the outlet price →
  webhook registered → order → webhook delivered with a valid HMAC
  signature → points earned (12) → 10 points redeemed at checkout →
  marketing job queued a coupon for the lapsed customer only → second run
  queued nothing → sales + platform reports matched the real orders
  (GMV ₹493.50). No servers left running; secret grep clean.

## Milestones 5–9 — STILL TO DO
- **M5 — Cart, pickup & order creation hardening:** server-side variant/add-on
  pricing, coupon endpoint + validation, cart API in the mobile app (currently
  client-side cart), pickup-slot release on expiry. — ✅ DONE in Phase 4 (above).
- **M6 — Restaurant order dashboard & KDS:** real availability endpoints,
  staff management endpoints (✅ DONE in Phase 4), audible-alert server events (replace polling),
  printer/KDS hardware notes.
- **M7 — Payments, notifications & pickup verification:** Razorpay/Cashfree
  live keys + webhook secrets, refund calls to the gateway, FCM/APNs, Resend
  email, pickup-token expiry job.
- **M8 — Admin, subscriptions & analytics:** plan editing endpoint, billing/
  invoice generation, promotions + sponsored listings backend, support ticket
  workflows, repeat-rate analytics (needs customer id on orders).
- **M9 — Testing, performance, security & production deployment:** load test
  pickup engine under concurrency on Postgres, security review (rate limits,
  upload validation), Supabase RLS policies, staging → production deploy docs,
  monitoring + backups.

## Keys / inputs the user must supply (nothing live was created)
| Integration | Needed for | Env keys |
|---|---|---|
| Supabase project | Postgres, Auth, Storage, Realtime | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL` |
| Razorpay or Cashfree | Live payments | provider keys + `PAYMENT_WEBHOOK_SECRET` |
| SMS/OTP provider | Real OTP (e.g. MSG91/Twilio) | provider key, sender id |
| Firebase Cloud Messaging | Push notifications | FCM server key / service account |
| Google Maps | Maps, distance, location | `GOOGLE_MAPS_API_KEY` |
| Resend | Transactional email | `RESEND_API_KEY` |
| Apple APNs | iOS push | APNs key/certificate |

Until those are supplied, the platform runs in local demo mode for payments/
OTP/push (simulated payments, demo OTP, no push) — but the live database is
Supabase Postgres via the transaction pooler (port 6543), not SQLite; SQLite
is only the local-dev default for the backend and tests.
