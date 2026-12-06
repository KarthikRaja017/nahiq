# NahiQ Platform — Pickup-first restaurant discovery & advance ordering (India)

**Tagline:** Skip the Queue. Live More.

> **⚠️ Legal review required before public launch:** the legal pages
> (`/terms`, `/partner-terms`, `/privacy`, `/refund-policy` in `apps/web`,
> and Terms / Privacy / Refund Policy in the mobile app) are **drafts —
> have them reviewed by Indian legal counsel before public launch**.
> Grievance Officer contact details are placeholders marked
> `[TO BE FILLED]`. See Phase 3 in `docs/milestones.md`.

Monorepo for the complete NahiQ platform — customer mobile app, restaurant
portal, admin app, marketing website, and one FastAPI backend. Milestones
1–3 (requirements, architecture, database + auth, restaurant onboarding/menu,
customer discovery foundations) are built, plus the role model below. See
`docs/milestones.md` for what is done and what Milestones 4–9 still need.

## The six surfaces (roles)

| # | Who | Surface | Scope |
|---|---|---|---|
| 1 | Super Admin — the developer only | `apps/admin` | Everything, platform-wide. Only role that creates City Managers, KAMs and platform settings. |
| 2 | Manager (City Manager) | `apps/admin` | All accounts in **one city** only. |
| 3 | Key Accounts Manager (KAM) | `apps/admin` | Only the restaurants **mapped to them**; onboards restaurants; sees analytics for mapped restaurants. |
| 4 | Shop Owner | `apps/restaurant` | Only **their own** restaurant(s). |
| 5 | Customer | `apps/mobile` | Orders from their login. |
| 6 | Everyone (public) | `apps/web` | Marketing website — no login, no roles. |

Scope is enforced **server-side** (backend) on every endpoint — the apps only
reflect it. A KAM gets `403` on an unmapped restaurant, a City Manager gets
`403` outside their city, a customer gets `403` on every `/admin` endpoint.

## Layout & ports

```
nahiq-platform/
├── apps/
│   ├── web          # Marketing site (Next.js 16) — Home / About / For Restaurants
│   ├── mobile       # Customer app (Expo + TS + Expo Router)
│   ├── restaurant   # Restaurant portal (Next.js 16) — onboarding, dashboard, KDS, menu
│   └── admin        # Admin app (Next.js 16) — Super Admin / City Manager / KAM
├── backend/         # FastAPI + SQLAlchemy (Python), /api/v1
├── db/              # PostgreSQL migrations + seed.sql
├── packages/
│   ├── design-system  # Brand tokens (purple #351078 / orange #FF6A00, Metropolis)
│   └── api-client     # Typed fetch client used by all web/mobile apps
└── docs/            # PRD, architecture, API, milestones
```

| Service | How to start | URL |
|---|---|---|
| Backend API | `uvicorn app.main:app --port 8000` (in `backend/`) | http://localhost:8000 — docs at `/docs` |
| Marketing site | `npm run dev` (in `apps/web`) | http://localhost:3000 |
| Restaurant portal | `npm run dev` (in `apps/restaurant`) | http://localhost:3001 |
| Admin app | `npm run dev` (in `apps/admin`) | http://localhost:3002 |
| Mobile app | `npx expo start` (in `apps/mobile`) | Expo Go on your phone / emulator |

---

# Setup / run / check guide

Written for a **Windows laptop** (PowerShell). macOS/Linux notes are in
brackets where a command differs.

## Step 0 — Prerequisites (install once)

| Tool | Version | Check it | Get it |
|---|---|---|---|
| Node.js (includes npm) | 22 or newer | `node -v` | https://nodejs.org — LTS |
| Python | 3.12 | `python --version` | https://www.python.org — tick "Add Python to PATH" during install |
| Git | any recent | `git --version` | https://git-scm.com/download/win |
| (Optional) psql | any recent | `psql --version` | Only needed if you run migrations from the command line — otherwise use the Supabase SQL Editor (Step 2, Option A). PostgreSQL installer: https://www.postgresql.org/download/windows/ |
| (Optional) Expo Go app | latest | — | App Store / Play Store on your phone, for the mobile app |

> On Windows, use **PowerShell** (not Command Prompt). If a command says
> "not recognized", close PowerShell, reopen it, and try again — the
> installer usually needs a fresh terminal to add tools to PATH.

## Step 1 — Get the code and install dependencies

```powershell
# PowerShell — go to the folder that holds the project, then:
cd nahiq-platform

# Backend dependencies (Python virtual environment)
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd ..
# [macOS/Linux: python3 -m venv .venv; source .venv/bin/activate]

# Web apps + mobile (Node dependencies). Run once at the root:
npm install
# Then, if you want each app's own folder ready too (optional — the root
# install already covers the workspace):
cd apps\web; npm install; cd ..\..
cd apps\restaurant; npm install; cd ..\..
cd apps\admin; npm install; cd ..\..
cd apps\mobile; npm install; cd ..\..
```

## Step 2 — Connect the backend to Supabase Postgres

The database for **all** NahiQ platforms is **Supabase Postgres, via the
transaction pooler (port 6543)**. The backend reads the connection string
from `backend/.env` — **never** put a real password or connection string in
git, in a README, or in chat.

```powershell
cd backend
Copy-Item .env.example .env
notepad .env
# [macOS/Linux: cp .env.example .env]
```

In `notepad`, change these two lines (keep everything else as it is):

```ini
# Replace <YOUR_PROJECT_REF>, <YOUR_DB_PASSWORD> and <REGION> with your own
# values from Supabase → Settings → Database → Transaction pooler.
DATABASE_URL=postgresql://postgres.<YOUR_PROJECT_REF>:<YOUR_DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres
JWT_SECRET=<paste a long random secret here — see below>
ENVIRONMENT=development
OTP_DEMO_MODE=true
```

Make a secret (PowerShell — copy the output into `JWT_SECRET`):

```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 48 | ForEach-Object { [char]$_ })
# [macOS/Linux: openssl rand -hex 32]
```

> **Local-only alternative:** if you leave `DATABASE_URL=sqlite:///./nahiq.db`
> in `.env`, the backend runs on a local SQLite file instead — no Supabase
> needed. The tests and the demo flow below work either way. But the
> **migrations in `db/` are Postgres-only** and must be run against Supabase,
> never against SQLite.

## Step 3 — Run the migrations and seed (Supabase, once, in this order)

**Option A — Supabase SQL Editor (easiest, no psql needed):**
1. Open your Supabase project → **SQL Editor** → **New query**.
2. Copy-paste and run, one file at a time, in this exact order:
   `db/migrations/001_init.sql` → `002_pickup.sql` → `003_roles.sql` → `004_compliance_and_billing.sql` → `005_geo.sql` → `006_pricing_billing.sql` → `007_terms.sql` → `008_phase4.sql` → `009_otp.sql` → `010_customisation.sql` → `011_zones_capacity.sql` → `012_offers_images.sql` → `db/seed.sql`
   (the seed file is optional demo data — skip it on a real deployment).
   `005_geo.sql` adds the location indexes and backfills real Chennai
   coordinates for the demo restaurants (run it before the seed on a fresh
   DB; on an existing DB it only fills in missing coordinates).

**Option B — psql from PowerShell** (connection string from Supabase →
Settings → Database → Transaction pooler; keep it in an environment
variable, never in a file):

```powershell
$env:SUPABASE_DB_URL = "postgresql://postgres.<YOUR_PROJECT_REF>:<YOUR_DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres"
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\001_init.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\002_pickup.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\003_roles.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\004_compliance_and_billing.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\005_geo.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\006_pricing_billing.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\007_terms.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\008_phase4.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\009_otp.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\010_customisation.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\011_zones_capacity.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\migrations\012_offers_images.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f db\seed.sql
# [macOS/Linux: same commands with db/migrations/001_init.sql (forward slashes)]
```

Why this order matters: `003_roles.sql` replaces the old `users.role`
CHECK constraint from `001` with the five current roles — **run it before
the seed**, or the seed's demo users (City Manager, KAM, Shop Owner) will
be rejected by Postgres.

> You can also seed through the API instead of `seed.sql` (dev only):
> start the backend (Step 4), then `POST http://localhost:8000/api/v1/seed`.
> That creates the same 8 restaurants (7 in Chennai, with real coordinates),
> plans and demo users.

### Try location discovery (Milestone 4)

With the backend running and the seed applied, open these in a browser —
they use real Chennai coordinates (T. Nagar is 13.0419, 80.2341):

- **Near you (4 km, the app default):**
  `http://localhost:8000/api/v1/restaurants/nearby?lat=13.0419&lng=80.2341`
  → 3 restaurants, each with `distance_km`, `eta_minutes`, `is_open` and
  `pickup_available_today`. Add `&radius_km=8` to widen the circle (7 places).
- **Restaurants on the way (T. Nagar → Anna Nagar):**
  `http://localhost:8000/api/v1/restaurants/along-route?origin_lat=13.0419&origin_lng=80.2341&dest_lat=13.0850&dest_lng=80.2101&corridor_km=1`
  → `mode: "osrm"` (real road route, 9.09 km / 11 min) with 3 restaurants
  along it, each with `distance_from_route_km` and `distance_along_route_km`.
  If the road-routing service is unreachable the API falls back to a
  straight-line corridor and says so (`mode: "straight_line"`).
- **In the mobile app:** Home shows a "Near you — within 4 km" section with
  2/4/8 km radius chips, the Map tab shows your pin + restaurant pins on
  OpenStreetMap, and "Plan a route" lists restaurants along any
  origin → destination you pick. Grant location permission, or pick your
  Chennai area manually — the app never crashes if permission is denied.

## Step 4 — Start the backend and check it is alive

```powershell
cd backend
.\.venv\Scripts\Activate.ps1   # skip if already activated
uvicorn app.main:app --port 8000
# [macOS/Linux: source .venv/bin/activate; uvicorn app.main:app --port 8000]
```

Leave this window open — closing it stops the API. In a browser, open:

- http://localhost:8000/health → you should see `{"status":"ok"}`
- http://localhost:8000/docs → the interactive API docs (try the endpoints there)

## Step 5 — Start the apps (each in its own PowerShell window)

The web apps need to know where the backend is. That is already the
default (`http://localhost:8000`), but make it explicit:

```powershell
# apps/web (marketing site — :3000)
cd apps\web
Copy-Item .env.example .env.local
npm run dev

# apps/restaurant (shop-owner portal — :3001), new PowerShell window:
cd apps\restaurant
Copy-Item .env.example .env.local
npm run dev

# apps/admin (Super Admin / City Manager / KAM — :3002), new window:
cd apps\admin
Copy-Item .env.example .env.local
npm run dev
# [macOS/Linux: cp .env.example .env.local — and use / instead of \]
```

**Mobile app** (new window):

```powershell
cd apps\mobile
Copy-Item .env.example .env
npx expo start
```

Then scan the QR code with the **Expo Go** app on your phone. Two things
beginners always hit:
- **Your phone and laptop must be on the same Wi-Fi.**
- `EXPO_PUBLIC_API_URL=http://localhost:8000` works only in an emulator on
  the same machine. On a real phone, set it to your laptop's LAN IP instead,
  e.g. `EXPO_PUBLIC_API_URL=http://192.168.1.5:8000` (find your IP with
  `ipconfig` in PowerShell → "IPv4 Address"). The backend must be running
  for the app to load restaurants.

## Step 6 — Log in (demo accounts, password `demo1234` for all)

Seeded by Step 3 (demo only — change or delete these before any real use):

| Role | Email | Use it in | Sees |
|---|---|---|---|
| Super Admin (developer) | `dev@nahiq.demo` | Admin app `:3002` | Everything |
| City Manager (Chennai) | `manager.chennai@nahiq.demo` | Admin app `:3002` | Chennai restaurants/orders only |
| Key Accounts Manager | `kam.chennai@nahiq.demo` | Admin app `:3002` | Annam Veg + Buhari Biryani only |
| Shop Owner | `owner@nahiq.demo` | Restaurant portal `:3001` | Annam Veg + Buhari Biryani |
| Shop Owner | `owner.dosa@nahiq.demo` | Restaurant portal `:3001` | Dosa Junction |
| Shop Owner | `owner.anbu@nahiq.demo` | Restaurant portal `:3001` | Anbu Tiffin Centre (Coimbatore) |
| Customer | `customer@nahiq.demo` | Mobile app | Order as a customer |

Try the scope check yourself: log in to the admin app as the KAM and open
Dosa Junction — you should get a "not in your scope" error. Log in as the
Chennai City Manager and you will not see the Coimbatore restaurant.

## Step 7 — Check a full order works (sample flow)

Do this in the apps (no code needed):

1. **Customer** (mobile app, or register a new customer in the app):
   log in as `customer@nahiq.demo` → open **Annam Veg Restaurant** → add
   a Masala Dosa → pick a pickup slot → place the order. Note the
   **pickup OTP** shown on the order.
2. **Shop Owner** (restaurant portal `:3001`, `owner@nahiq.demo`):
   the order appears under **Orders** → **Accept** → **Start preparing**
   → **Mark ready**.
3. **Pickup:** in the portal, open the order → **Verify pickup** → enter
   the customer's OTP → the order becomes **COLLECTED**.

If every step works, the whole loop is healthy: auth → discovery → cart →
pickup slots → order state machine → pickup verification.

> **OTP and payments are demo-only right now:** the OTP code is returned by
> the API (no SMS is sent), and payments use a simulated provider. Plug in
> a real SMS provider and Razorpay/Cashfree when you are ready — see
> `docs/milestones.md` for the keys needed.

## Step 8 — Run the tests

```powershell
# Backend tests (from the project root — they use a throwaway SQLite file,
# never your Supabase database):
cd backend
.\.venv\Scripts\Activate.ps1
python -m pytest -q
# [macOS/Linux: source .venv/bin/activate; python -m pytest -q]
# Expected: 121 passed — order workflow, rejection, idempotency, overbooking,
# permissions, the 8 role/scope tests, the 8 location-discovery tests,
# Phase 2 billing, compliance, and the 4 terms-acceptance tests, plus the
# 16 Phase 1 tests (customisation validation + pricing, conditionals
# incl. option-only conditions, ready-time engine, capacity overbooking,
# QR/OTP single-use, duplicate prevention, zones, images) and the 21
# Phase 2 (Growth) tests (coupon/offer rules, funding separation, redemption
# release, ad approval flow, reorder re-check, server GST preview, READY
# notification, live-campaign events).

# Web app builds:
cd ..\apps\web;        npm run build
cd ..\restaurant;      npm run build
cd ..\admin;           npm run build

# Mobile typecheck:
cd ..\mobile;          npx tsc --noEmit
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `port 8000 is already in use` | Another backend is running — close that PowerShell window, or start on another port: `uvicorn app.main:app --port 8001` (and point the apps at `:8001`). |
| `psycopg` / driver error on `postgresql://` | Run `pip install -r requirements.txt` again in the backend venv — it includes `psycopg[binary]`. The backend also normalises plain `postgresql://` URLs automatically. |
| `prepared statement already exists` / pooler errors | You are probably on the **session pooler (5432)** or a direct connection. Use the **transaction pooler (6543)** URL from Supabase → Settings → Database. The backend already sets `prepare_threshold=0` for this. |
| Migration fails on `users.role` CHECK | You ran the seed before `003_roles.sql`. Run the files in order: 001 → 002 → 003 → seed. |
| Mobile app shows no restaurants | Backend not running, or the phone cannot reach `localhost` — use your laptop's LAN IP in `apps/mobile/.env` (Step 5) and make sure phone + laptop share Wi-Fi. |
| `403` in the admin app | That is the scope system working: the logged-in role cannot see that restaurant/city. Log in with the matching demo account (Step 6). |
| `npm install` fails on Windows | Delete `node_modules` in that app folder and run `npm install` again; if it still fails, check `node -v` is 22+. |

## What is real vs stubbed

| Area | Status |
|---|---|
| Auth/JWT, RBAC, restaurant/city/KAM scope checks | Real (local JWT; Supabase Auth switch documented) |
| Order state machine, server totals + GST, idempotency | Real |
| Pickup engine (slots, transactional capacity, OTP verify) | Real |
| Payments webhook (HMAC, idempotency) | Real structure, **simulated provider** |
| OTP | **Demo only** — no SMS provider |
| Notifications | Stored/listed; **no FCM/APNs** |
| Supabase Postgres | **Connected via `DATABASE_URL`** (transaction pooler, 6543); SQLite is local-dev default only |
| Customisation engine (groups/options/conditions/templates, server-side pricing) | Real |
| Smart ready-time engine + scheduled pickup capacity | Real |
| Quick Pickup Pass (single-use QR + OTP, hashes only) | Real |
| Zones, kitchen capacity, prep-time rules | Real |
| Image metadata + signed uploads (gallery/product/banner/offer/zone) | Real (metadata; storage via signed URLs) |
| Restaurant availability/staff/promotions pages | UI built; some save **locally only** (labelled in-app) |
| Offers & coupons (3-tab page), advertising campaigns, growth analytics | Real (server-validated, funding split, CSV export) |
| Ad approval flow + Sponsored labels + real ad events | Real (admin approval required; demo payment labelled) |
| Reorder with server re-check + diff, favourite dishes, order preview | Real |
| My Profile / Payment History / Account Settings / support tickets | Real (backed by profile, orders and ticket endpoints) |
| Multi-outlet management (price overrides, hours, capacity, staff, outlet analytics) | Real (server-priced at order time; plan limits enforced) |
| Advanced reports (sales/items/peak-hours/zones/cohorts/discount funding; platform GMV/MRR/ad revenue) | Real (live DB queries; CSV export on every report) |
| Outbound webhooks (HMAC-signed, outbox + 5-attempt retry) + aggregator intake (signed, deduped, menu-priced) | Real (generic route — **not** a live Zomato/Swiggy integration) |
| Loyalty points + tiers (earn on PAID only, redeem with server caps, refund on cancel) | Real (rates in platform settings, never hardcoded) |
| Automated marketing campaigns (lapsed/first-order/birthday/welcome, 7-day frequency cap) | Real (coupon + in-app notification queued; **no email/SMS sent** without a provider) |
| KDS audible alert + print ticket | Real (Web Audio beep; print stylesheet) |
| Scheduled report exports | CSV download real; **email export only when an email provider is configured** (marked `not_configured` until then) |
| Notifications list + ready-to-collect counter/instructions | Real (READY creates an `order_ready` notification) |

## Verified (2026-12-06)

- Phase 4 (Scale, 2026-12-06): multi-outlet management, advanced reports,
  webhooks + aggregator intake, loyalty points/tiers, automated marketing
  campaigns — see `docs/milestones.md` and `docs/integrations.md`. Backend
  `pytest`: **151 passed** (136 existing + 15 new Phase 4).
- Live 21-step Phase 4 smoke test passed (script: `/tmp/nahiq-phase4-smoke.py`,
  not committed): second outlet at a different price → order at the outlet
  price → webhook registered → order → webhook delivered with a valid HMAC
  signature → points earned → 10 points redeemed at checkout → marketing
  job queued a coupon for the lapsed customer only → reports matched the
  real orders (GMV ₹493.50).
- Phase 3 (Differentiation, 2026-12-06): break-time ordering, advanced kitchen capacity buckets,
  group ordering, advanced zones, personalised promotions, campaign analytics — see
  `docs/milestones.md`. Backend `pytest`: **136 passed** (121 + 15 new Phase 3).
- Phase 2 verification (2026-12-06) fixed 7 bugs (READY-transition `order_number` AttributeError,
  ad-package seeding never committing, ad-event singular/plural count mapping, two Phase 2
  test bugs, one unverified-restaurant test setup, and three frontend type errors).
- `npm run build` passes for website, restaurant and admin; mobile `npx tsc --noEmit` clean.
- Live 20-step Phase 2 smoke test passed (offer + coupon → order → cancel → redemption
  released → ad campaign → admin approve → Sponsored → reorder price-change diff).
- Live end-to-end smoke test against the running API (temp SQLite DB):
  browse → customise a product with a conditional question (Size=Large →
  "Choose a drink") → Quick Pickup checkout → simulated payment → status
  tracking (Accepted → Preparing → Ready) → QR pickup pass issued →
  verified (COLLECTED) → second verification rejected (400). Server-side
  pricing verified: ₹199 base + ₹50 Large + ₹30 Coke = ₹279 + 5% GST =
  ₹292.95; duplicate order blocked by Idempotency-Key. All 38 smoke steps
  passed (script: `/tmp/nahiq-smoke.py`, not committed).
- Live scope check against the running API: KAM gets `403` on an unmapped
  restaurant and `200` on a mapped one; City Manager gets `403` verifying a
  Coimbatore restaurant and `200` in Chennai; customer and shop owner get
  `403` on every `/admin` endpoint; Super Admin sees all 4 restaurants.
- All four SQL files (`001`, `002`, `003_roles`, `seed.sql`) parse as valid
  Postgres. Migrations are **not** run against SQLite — the parent runs
  them once against the live Supabase project.
- `npm run build`: **passes** for `apps/web`, `apps/restaurant`,
  `apps/admin`. Mobile `npx tsc --noEmit`: **clean**.

## Keys the user must supply next

None are needed to run locally (SQLite + demo OTP + simulated payments).
For staging/production (see `docs/milestones.md`): Supabase URL + anon/
service keys + JWT secret, Razorpay or Cashfree keys, an SMS/OTP provider,
FCM server key, Google Maps API key, Resend API key. Do **not** commit real
keys — use `.env` files.
