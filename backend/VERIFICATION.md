# NahiQ Backend — Verification

Date: 2026-12-04. Run by the backend agent (not the user).

## Tests

```
$ cd backend && python -m pytest -q
5 passed in ~10-15s
```

- `tests/test_order_workflow.py` — place → accept → preparing → ready →
  collect with OTP (happy path; totals recomputed server-side).
- `tests/test_rejection.py` — reject with reason; `PENDING_ACCEPTANCE → READY`
  and `ACCEPTED → READY` → 422; terminal states reject further transitions.
- `tests/test_idempotency.py` — same `Idempotency-Key` twice → one order,
  second returns the original; slot reserved only once.
- `tests/test_overbooking.py` — slot capacity 2, third order → 409;
  cancellation releases capacity and a new order succeeds.
- `tests/test_permissions.py` — restaurant B user gets 403 on restaurant A's
  orders/menus/analytics; customer gets 403 on restaurant verify; admin passes.

(51 warnings, all pre-existing deprecation warnings from `python-jose` /
`starlette` TestClient — no test failures.)

## Live server verification (curl, port 8000)

Started with `uvicorn app.main:app --port 8000` against a fresh SQLite DB,
ran the flow below, then stopped the server — **no server is left running**
(port 8000 confirmed free afterwards).

```
== health ==
{"status": "ok"}

== seed ==
{"created_restaurants":3,"plans":3}

== plans ==
Starter ₹199, Growth ₹399, Premium ₹699 (DB-driven, price_paise 19900/39900/69900)

== demo OTP ==
{"sent":true,"demo":true,"demo_code":"482931"}

== create restaurant (owner) ==
{"id":4,"owner_id":2,"name":"Verify Kitchen","city":"Chennai","area":"T. Nagar",
 "cuisine_type":"South Indian","default_slot_capacity":5,"is_verified":false,...}

== add menu item ==
menu_item_id=21  (Masala Dosa, 9000 paise)

== slots ==
{"id":1,"restaurant_id":4,"date":"2030-06-01","start_time":"10:00","end_time":"10:30",
 "capacity":5,"reserved_count":0,"remaining":5,"is_available":true,
 "earliest_pickup_time":"18:09"}

== create order (Idempotency-Key: verify-1, 2x Masala Dosa) ==
{"id":1,"status":"PENDING_ACCEPTANCE","payment_status":"PENDING",
 "subtotal_paise":18000,"gst_paise":900,"total_paise":18900,
 "items":[{"item_name":"Masala Dosa","unit_price_paise":9000,"quantity":2,
           "line_total_paise":18000}],"pickup_otp":"960404"}

== idempotency replay ==  1   (same order id returned)

== invalid transition PENDING_ACCEPTANCE -> READY ==  422
== simulate-paid (dev) ==  {"order_id":1,"payment_status":"PAID","provider":"simulated"}
== accept -> preparing -> ready ==  ACCEPTED / PREPARING / READY
== pickup OTP from order detail ==  otp=220690  (refreshed at READY)
== wrong OTP ==  400
== pickup-verify ==  {"id":1,"status":"COLLECTED","payment_status":"PAID","total_paise":18900}
== review (COLLECTED order) ==  {"id":1,"order_id":1,"rating":5,"comment":"Hot and on time"}

== webhook HMAC (simulated provider, X-Webhook-Signature over raw body) ==
{"received":true,"duplicate":false,"payment_status":"PAID"}

== admin overview as customer ==  403
== docs ==  200  (GET /docs reachable)
```

Also verified live: `GET /restaurants?city=Chennai` lists the 3 seeded
restaurants plus Verify Kitchen; `GET /analytics/restaurant/4` (owner)
returned `total_orders: 1, paid_orders: 1, revenue_paise: 18900,
avg_order_value_paise: 18900, popular_items: [Masala Dosa x2]`.

## Coordinator re-verification (2026-12-04, independent run)

- `python -m pytest -q` → **5 passed**.
- Fresh server on port 8000: health ok; seed → 3 restaurants; customer
  registered; owner login `owner@nahiq.demo` / `demo1234`; order created
  (2× Idli ₹40 → subtotal 8000 + GST 400 = **8400 paise**); idempotency
  replay returned the same order id; invalid transition → **422**;
  ACCEPTED → PREPARING → READY; wrong OTP → **400**; pickup-verify →
  **COLLECTED**; slot capacity decremented 10 → 9. Server stopped afterwards,
  port 8000 confirmed free, verification DB removed.
- `npm run build` passes for `apps/web`, `apps/restaurant`, `apps/admin`
  (run by the coordinator after a root `npm install` fixed a missing
  `framer-motion` in the hoisted `node_modules`).
- Mobile `npx tsc --noEmit` clean.
- Doc fix from this run: demo credentials (`owner@nahiq.demo` / `demo1234`)
  are now documented in `backend/README.md` — the portal agents could not
  find them before.

## Notes / limits of this verification

- Postgres migrations (`db/migrations/001_init.sql`, `002_pickup.sql`,
  `db/seed.sql`) were **not executed against a live Postgres server** — no
  Supabase project exists yet. They were reviewed for ordering (FKs resolve
  in file order) and use only standard Postgres syntax; they must be applied
  to Supabase before the backend is pointed at Postgres.
- No Next.js builds were run (other agents own those apps).
- The verification DB (`backend/nahiq.db`) was removed after the run so the
  repo ships clean; it is recreated automatically on first start.
