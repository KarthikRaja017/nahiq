# NahiQ — Product Requirements Document (Milestones 1–3)

## 1. Product
**NahiQ** — "Skip the Queue. Live More." A pickup-first restaurant discovery and
advance-ordering platform for India. Customers discover restaurants, browse menus,
order in advance, pick an available pickup time, and collect food without waiting.

## 2. Business model (initial)
- Free customer access.
- Restaurant monthly subscriptions (Starter ₹199 / Growth ₹399 / Premium ₹699 —
  database-driven plans, never hardcoded in logic).
- Optional sponsored listings / ads (future).
- **No per-order platform commission** in the initial model.
- Currency: INR. Indian phone conventions, Asia/Kolkata timezone, configurable GST.
- **No delivery.** Pickup is the core product — no rider app, no delivery tracking.

## 3. Applications
| Surface | Stack | Users |
|---|---|---|
| `apps/web` | Next.js 16 + TS + Tailwind | Public marketing (Home / About / For Restaurants) |
| `apps/mobile` | Expo + TS + Expo Router | Customers |
| `apps/restaurant` | Next.js 16 + TS + Tailwind | Shop owners — only their own restaurant(s) (tablet + desktop) |
| `apps/admin` | Next.js 16 + TS + Tailwind | Platform staff — Super Admin, City Manager, KAM (each scoped, see §3.1) |
| `backend` | Python FastAPI + SQLAlchemy | One API for all surfaces |

All surfaces share the same backend APIs and business rules.

### 3.1 Roles (five, enforced server-side — frontends only reflect them)
| Role | Scope | Created by |
|---|---|---|
| Super Admin (`super_admin`) | Platform-wide; the only role that creates managers/KAMs, cities and platform settings | First one self-registers (bootstrap); afterwards only by another Super Admin |
| City Manager (`city_manager`) | One city only (`users.city_id`) — all accounts in that city | Super Admin (city required) |
| Key Account Manager (`key_account_manager`) | Only restaurants mapped to them (`kam_restaurant_mappings`); onboards restaurants | Super Admin |
| Shop Owner (`shop_owner`) | Only their own restaurant(s); uses `apps/restaurant`, never `apps/admin` | Self-registers, then gets approved |
| Customer (`customer`) | Orders from their own login; mobile app only | Self-registers |

Scope is enforced server-side on every request (`backend/app/core/deps.py`:
`visible_restaurant_ids`, `require_staff`, `require_super_admin`); a request
outside scope returns 403. The frontends filter navigation and show friendly
"outside your scope" messages, but never decide access themselves.
`GET /admin/my-scope` tells a frontend the logged-in user's role, city and
restaurant ids. KAMs onboard restaurants but cannot verify them; City
Managers verify only inside their own city; City Managers cannot onboard
restaurants at all.

## 4. Customer journeys (must work end-to-end)
1. **Discover** — guest browsing, location select, search/filter (cuisine, price,
   rating, veg/non-veg, pickup time), sort by relevance/distance/pickup time.
2. **Order** — menu with variants/add-ons, required-customisation validation,
   single-restaurant cart, server-computed totals + GST.
3. **Schedule pickup** — earliest available slot or scheduled slot; capacity is
   reserved server-side in a transaction; overbooking is impossible.
4. **Pay** — online (simulated provider in local dev; Razorpay/Cashfree in
   production) or pay-at-restaurant where enabled.
5. **Collect** — restaurant accepts → prepares → marks ready → customer shows
   pickup OTP/QR → staff verifies → COLLECTED. Order is never accepted before
   the restaurant accepts it; never collected without OTP verification.
6. **After** — ratings/reviews only for collected orders; reorder; favourites.

## 5. Restaurant journeys
Guided onboarding (18 steps: account → outlet → documents → hours → menu →
prep time → slot capacity → subscription → admin approval → activation),
live order dashboard, KDS board, menu CRUD, availability controls, analytics,
subscription + staff management. Multiple outlets per restaurant account.

### 5.1 Onboarding flow per role
- **Shop Owner (self-registers):** registers in `apps/restaurant` onboarding
  (`POST /auth/register`, role `shop_owner` — only `customer`/`shop_owner`
  may self-register) → creates the restaurant (`POST /restaurants`) → waits
  for verification by a Super Admin, or the City Manager of that city →
  goes live. A City Manager cannot onboard a restaurant (403).
- **Key Account Manager (onboards for the platform):** signs in to
  `apps/admin` → KAM dashboard → onboards a restaurant (`POST /restaurants`);
  the backend auto-maps it to that KAM. The KAM cannot verify it — approval
  is separate, by a Super Admin or the city's City Manager.
- **Super Admin (onboards staff & cities):** creates City Managers and KAMs
  (`POST /admin/staff`, city required for a City Manager), creates cities
  (`POST /admin/cities`), and maps restaurants to KAMs
  (`POST /admin/kam-mappings`). Only a Super Admin can do any of these.
- **City Manager:** does not onboard anything; manages the accounts in their
  city, including verifying restaurants in that city.

## 6. Admin journeys
Restaurant verification queue, customer/order/payment/refund management,
subscription plans + billing, promotions, sponsored listings, cuisine + location
masters, notifications, support tickets, analytics, staff/roles/permissions,
audit logs, platform configuration. All admin actions permission-controlled and
audit-logged. What each staff role sees is scoped (see §3.1): Super Admin sees
everything; a City Manager sees their city only (no staff, cities or audit
log); a KAM sees only their mapped restaurants plus onboarding, orders and
analytics. Shop owners and customers are refused the admin app entirely —
they use the Restaurant Portal and the mobile app respectively.

## 7. Order & payment state machines
Order: `PENDING_ACCEPTANCE → ACCEPTED → PREPARING → READY → COLLECTED`,
plus `REJECTED`, `CANCELLED`, `REFUND_PENDING → REFUNDED`.
Payment (separate): `PENDING → AUTHORIZED → PAID → FAILED`,
`REFUND_PENDING → PARTIALLY_REFUNDED / REFUNDED`.
Every transition is validated server-side. Idempotency keys on order creation
and payment capture. Payment provider webhooks are the source of truth.

## 8. Smart pickup engine
Inputs: item prep times, quantities, prep capacity, pending/scheduled orders,
opening hours, slot capacity, busy periods, buffers. It computes the earliest
pickup, generates slots, reserves capacity in a DB transaction with row locking,
releases capacity on valid cancellation, and updates estimates when capacity
changes. Client-calculated pickup times are never trusted.

## 9. Non-functional requirements
- Security: RBAC, restaurant/outlet-level data access, JWT sessions, rate
  limiting, input validation (Pydantic/Zod), parameterised SQL, secure uploads,
  webhook signature verification, pickup-token expiry, audit logs.
- Accessibility: WCAG AA contrast, semantic HTML, readable mobile text.
- Performance: server-side totals, indexed queries, paginated lists.
- Privacy: no service-role credentials in frontends; account deletion workflow.

## 10. Out of scope (Milestones 1–3)
Live payment gateway, real SMS OTP, FCM push, Google Maps, email provider,
Supabase Auth/Storage/Realtime — all are integration points with documented
env keys (see `docs/milestones.md`). The database itself is NOT out of scope:
the live database for all platforms is Supabase Postgres via the transaction
pooler (port 6543); SQLite is the local-dev default only. Milestones 4–9 add customer discovery depth,
payments/notifications/pickup verification hardening, admin depth, and
production deployment.
