# NahiQ Integrations — webhooks & aggregator intake (Phase 4, Scale)

## Outbound webhooks (restaurant → your systems)

A restaurant registers a webhook URL in the Restaurant Portal →
Integrations (or `POST /api/v1/integrations/restaurants/{rid}/webhooks`).
The signing secret is returned **once** at creation — store it; it is
never returned again.

| Item | Value |
|---|---|
| Events | `order.created`, `order.accepted`, `order.ready`, `order.cancelled`, `payment.verified` |
| Method | `POST` with a JSON body |
| Headers | `Content-Type: application/json`, `X-NahiQ-Event: <event>`, `X-NahiQ-Signature: <hmac>`, `X-NahiQ-Delivery: <delivery id>` |
| Signature | `HMAC_SHA256(signing_secret, raw_request_body)` (hex). Verify with a constant-time compare. |
| Success | Any 2xx response. Anything else (or a network error) is a failure. |

Example payload:

```json
{
  "event_type": "order.created",
  "event_id": "order.created-42-a1b2c3d4",
  "order_id": 42,
  "restaurant_id": 7,
  "outlet_id": 3,
  "user_id": 19,
  "status": "PENDING_ACCEPTANCE",
  "payment_status": "PENDING",
  "total_paise": 12600,
  "pickup_mode": "quick",
  "created_at": "2026-12-06T10:30:00"
}
```

### Delivery is not fire-and-forget

Every event is written to the `webhook_deliveries` outbox **in the same
transaction as the order/payment change**, then delivered by the job
(`POST /api/v1/integrations/jobs/run-webhooks`, Super Admin, or
`python -m app.jobs.webhook_delivery` from `backend/`).

Retry policy: up to **5 attempts** per delivery, with backoff **1 min,
5 min, 15 min, 60 min, 240 min** after each failure. A delivery that
exhausts its attempts is marked `failed` and kept for inspection
(`GET /api/v1/integrations/restaurants/{rid}/webhooks/{eid}/deliveries`).
`event_id` is unique per event — dedupe on it if you retry from your side.

Delivery attempts never block order or payment flows: enqueueing is
transactional, sending happens after.

## Aggregator intake (inbound order.created)

A **generic, signed** webhook route for aggregators. This is **not** a
live Zomato/Swiggy integration — no order data flows from Zomato or
Swiggy until an aggregator (or the restaurant's own middleware) is
configured to POST here.

### Setup

1. Restaurant Portal → Integrations → Aggregator intake → choose the
   aggregator name (`generic`, `zomato`, `swiggy`, `urbanpiper`) →
   **Create / rotate secret**. The secret is shown once.
   (API: `POST /api/v1/integrations/restaurants/{rid}/aggregator-credentials`.)
2. Configure the aggregator to POST order.created events to
   `POST /api/v1/integrations/aggregator/orders` with headers:
   - `X-Aggregator: <name>`
   - `X-Aggregator-Signature: HMAC_SHA256(secret, raw_request_body)` (hex)

### Payload contract

```json
{
  "restaurant_id": 7,
  "external_order_id": "ZM-987654",
  "customer_user_id": 19,
  "outlet_id": 3,
  "payment_method": "UPI",
  "items": [
    { "menu_item_id": 12, "quantity": 2, "price_paise": 100, "customisations": null }
  ]
}
```

- `restaurant_id`, `external_order_id`, `customer_user_id` and `items`
  are required. `customer_user_id` must be an existing NahiQ user id.
- **Prices come from NahiQ's menu.** The `price_paise` in the payload is
  ignored — NahiQ's menu (plus the outlet's price override, if any) is
  the price of record. GST is computed server-side.
- Unknown menu items, or items from another restaurant, are rejected
  with 400. A bad signature is 401.

### Behaviour

- The order is created as `PENDING_ACCEPTANCE` with
  `payment_status: PENDING` and `source: "aggregator"`, waiting for the
  restaurant to accept it in the portal / KDS like any other order.
- **Dedupe:** `(aggregator, external_order_id)` is unique. Re-posting
  the same external order id returns the original order with
  `"duplicate": true` — no second order is created.
- Every intake is recorded in `aggregator_orders` with the raw payload.

## POS / KDS hooks

- The KDS page (`/kds`) has an **audible new-order alert** toggle (Web
  Audio API beep, no external dependency) and a **print-friendly order
  ticket** button per order (prints only the ticket via a print stylesheet).
- Order data for a POS/KDS integration should come from the outbound
  webhooks above, or from `GET /api/v1/orders?restaurant_id={id}`.
