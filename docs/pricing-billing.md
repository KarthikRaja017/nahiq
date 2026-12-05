# NahiQ — Pricing, billing & GST invoices (Phase 2)

## Launch pricing

Prices live **only as data** in `subscription_plans` (seeded by
`db/seed.sql` and `backend/app/services/seed_service.py`, migrated by
`db/migrations/006_pricing_billing.sql`). Billing code reads the DB row —
never hardcode a price in application logic.

| Plan | Monthly | Annual | Recommended | Entitlements |
|---|---|---|---|---|
| Starter | ₹299 (29,900 paise) | ₹2,990 (299,000) | — | 1 outlet, 100 menu items |
| Growth | ₹599 (59,900) | ₹5,990 (599,000) | yes | 3 outlets, 500 items, coupons, busy mode, multi-counter |
| Pro | ₹999 (99,900) | ₹9,990 (999,000) | — | 10 outlets, 2,000 items, staff accounts, CSV export, priority support |

## Multi-outlet discounts

Applied server-side (`app/services/billing.py:price_subscription`) to the
per-outlet plan price at billing time, for the restaurant's outlet count
(the restaurant itself + active `restaurant_outlets` rows):

- 1 outlet: 0%
- 2–4 outlets: 10% off per outlet
- 5–9 outlets: 15% off per outlet
- 10+ outlets: **custom pricing** — no automatic price; the API returns
  400 "contact NahiQ for a manual quote".

## Founding 50

The first 50 outlets that complete onboarding **and** get approved claim a
slot (`founding_slot_number` 1–50, unique — the DB constraint is the guard
against concurrent double-assignment). Slot assignment happens at subscribe
time (if already approved) or at approval time (if already subscribed).

- 60-day trial with **Growth entitlements** (including staff accounts,
  coupons, busy mode, CSV export for the trial's duration).
- Price locked until trial end + 365 days (`price_locked_until`).
- `GET /api/v1/subscriptions/founding-status` →
  `{claimed, remaining, is_available, limit: 50}`.

## Entitlements (server-side)

`app/services/billing.py:has_entitlement` / `require_entitlement`; checked
in `POST /restaurants/{id}/outlets` (Starter: max 1 outlet total),
`POST /restaurants/{id}/staff` (Pro or founding trial),
`GET /restaurants/{id}/export.csv` (Pro or founding trial), and exposed for
UI gating at `GET /subscriptions/entitlements?restaurant_id=&feature=`
(features: `staff_accounts`, `coupons`, `busy_mode`, `csv_export`,
`max_outlets`). Blocked requests get **403** with a plain message. Coupons
themselves are Phase 4 — only the gating exists here.

## Payment is simulated

There is **no live payment gateway yet**. Subscribe/renew/change-plan
create the subscription and its invoice with
`payment_reference="simulated"`; no real money moves. When Razorpay/Cashfree
keys are configured, the payment step plugs in at subscribe time and the
invoice's `payment_reference` becomes the provider payment id.

## GST invoices

- Table `invoices` (migration 006). `invoice_number` is unique and
  sequential **per type per Indian financial year (April–March)**:
  `NHQ-ORD-2627-000001` (orders), `NHQ-SUB-2627-000001` (subscriptions).
  Allocation happens inside the transaction; the unique constraint is the
  DB-level duplicate guard.
- Orders: **5% GST** on the subtotal — same-state sale: CGST 2.5% +
  SGST 2.5%. If the buyer's state is known and differs from the
  restaurant's state, IGST 5% instead. Buyer state is usually unknown (no
  address is stored on the order), so CGST+SGST is the default — this
  assumption is documented in `app/services/invoices.py`.
- Subscriptions: **18% GST** (CGST 9% + SGST 9%), SAC **998314** —
  **confirm both the SAC and the 18% rate with a CA before going live**.
- Platform fee is always **₹0** — NahiQ charges no per-order commission.
- Auto-generation: an order invoice is created when an order reaches PAID
  (webhook and the dev `simulate-paid` endpoint, so the flow is testable
  end-to-end); subscription invoices are created on subscribe/renew/
  change-plan. Generation is idempotent — one invoice per order.
- Endpoints: `GET /orders/{id}/invoice` (JSON) and `/invoice/html`
  (printable HTML, no PDF dependency — the browser prints/saves it);
  `GET /subscriptions/invoices` (scoped list) and
  `/subscriptions/invoices/{id}/html`. Scope: customers see only their own
  order invoices; shop owners their restaurants'; staff per role scope.

## Promotions add-ons

Table `promotions_addons` (featured / zone / sponsored) exists but is
**behind the `addons_enabled` platform setting, default `false`**.
`POST /admin/addons` (Super Admin only) returns 403 while the flag is off.

## Key endpoints

- `GET /subscriptions/plans` (public) — monthly/annual prices + entitlements
- `GET /subscriptions/founding-status` (public)
- `POST /subscriptions/subscribe {restaurant_id, plan_code, billing_cycle}`
- `POST /subscriptions/{id}/renew` · `POST /subscriptions/{id}/cancel`
  (sets `cancel_at_period_end`, access continues to period end) ·
  `POST /subscriptions/{id}/change-plan {plan_code, billing_cycle}`
- `GET /subscriptions/restaurant/{id}` — current plan, cycle, renewal date,
  founding trial + price-lock dates
- `GET /subscriptions` — scoped subscription list (admin page)
