# NahiQ — API Summary

Base URL: `http://localhost:8000` (env `NEXT_PUBLIC_API_URL` /
`EXPO_PUBLIC_API_URL`). Interactive docs: `GET /docs` (OpenAPI/Swagger),
`GET /openapi.json`. All versioned routes under `/api/v1` except `/health`.

Auth: `Authorization: Bearer <JWT>` unless marked public. Errors are JSON
`{"detail": ...}` with HTTP 400/401/403/404/409/422.

## Health
| Method & path | Auth | Notes |
|---|---|---|
| `GET /health` | public | `{"status":"ok"}` |

## Auth — `/api/v1/auth`
| Method & path | Notes |
|---|---|
| `POST /auth/register` `{email, phone, password, full_name?, role?}` | → `{access_token, user}` — only `customer`/`shop_owner` may self-register (+ first-ever `super_admin` bootstrap); staff roles → 403 |
| `POST /auth/login` `{email, password}` | → `{access_token, user}` |
| `GET /auth/me` | current user, including `city_id` |
| `POST /auth/otp/request` `{phone}` | demo mode returns `{sent, demo:true, demo_code}` |
| `POST /auth/otp/verify` `{phone, code}` | → `{access_token, user}` |

## Restaurants & menus
| Method & path | Notes |
|---|---|
| `GET /restaurants?city=&cuisine=&q=` | public; results now include derived `is_open`, `accepts_orders`, `cuisines`, `cover_url`, `avg_pickup_minutes` |
| `GET /restaurants/{id}` | public, menu included |
| `GET /restaurants/{id}/menu` | public |
| `POST /restaurants` | Super Admin, KAM (auto-mapped to that KAM), shop owner; City Manager → 403 |
| `POST /restaurants/{rid}/menu-items` | owner of that restaurant only |
| `PATCH /menu-items/{id}` · `DELETE /menu-items/{id}` | owner only |

## Location discovery (Milestone 4) — `/api/v1`
| Method & path | Notes |
|---|---|
| `GET /restaurants/nearby?lat=&lng=&radius_km=4` | public. Restaurants within `radius_km` (default **4**, 0.5–50), nearest first. Each result adds server-computed `distance_km`, `eta_minutes` (distance ÷ 25 km/h city speed, min 5), `is_open`, `accepts_orders`, `cuisines`, `avg_pickup_minutes`, `pickup_available_today`. Invalid lat/lng → 400. |
| `GET /restaurants/along-route?origin_lat=&origin_lng=&dest_lat=&dest_lng=&corridor_km=1` | public. Restaurants within `corridor_km` (default **1**, 0.1–10) of the route, sorted by `distance_along_route_km`. Each result adds `distance_from_route_km`, `distance_along_route_km`, plus `route_geometry` (road polyline `[lat, lng]` pairs) for the map. `mode` is `"osrm"` when the public OSRM demo server answered, otherwise `"straight_line"` (straight origin→destination corridor). `route_distance_km` / `route_duration_minutes` describe the route itself. Same origin and destination → 400. |

Discovery rules (both endpoints): only **verified, active, non-deleted**
restaurants **with coordinates** are returned. Open/closed is computed from
`restaurant_hours` in IST (fallback 10:00–22:00 when no hours are stored).
**FSSAI note:** the codebase has no FSSAI columns yet (they belong to the
launch-compliance work), so the operative gate today is verified + active;
once FSSAI columns land, `fssai_valid_until < today` must also exclude a
restaurant here. ETA is a travel-time estimate only — the restaurant's prep
time is returned separately as `avg_pickup_minutes`.

## Cart
| Method & path | Notes |
|---|---|
| `POST /carts` `{restaurant_id}` | creates cart |
| `GET /carts/{id}` | owner only |
| `POST /carts/{id}/items` `{menu_item_id, quantity, customisations?}` | single-restaurant enforced (400 otherwise) |

## Pickup
| Method & path | Notes |
|---|---|
| `GET /pickup/slots?restaurant_id=&date=` | slots with `remaining` capacity + `earliest_pickup_time` |

## Orders
| Method & path | Notes |
|---|---|
| `POST /orders` + `Idempotency-Key` header | `{cart_id?, restaurant_id, outlet_id?, pickup_slot_id, payment_method, items?}` — server recomputes totals + GST, snapshots prices, reserves slot capacity in-transaction (409 if full) |
| `GET /orders/{id}` | scoped to owner/customer/admin |
| `GET /orders?mine=&restaurant_id=` | scoped listing |
| `PATCH /orders/{id}/status` `{status, reason?}` | state-machine validated (invalid → 422); `COLLECTED` only via pickup-verify |
| `POST /orders/{id}/pickup-verify` `{otp}` | 6-digit, 15-min, single-use (wrong → 400, expired → 410) |

Order statuses: `PENDING_ACCEPTANCE, ACCEPTED, PREPARING, READY, COLLECTED,
REJECTED, CANCELLED, REFUND_PENDING, REFUNDED`.
Payment statuses: `PENDING, AUTHORIZED, PAID, FAILED, REFUND_PENDING,
PARTIALLY_REFUNDED, REFUNDED`.

## Payments & refunds
| Method & path | Notes |
|---|---|
| `POST /payments/webhook` | HMAC-SHA256 `X-Webhook-Signature` over raw body; idempotent by provider event id |
| `POST /payments/{order_id}/simulate-paid` | **dev only**, provider `simulated` |
| `POST /refunds` `{order_id, amount_paise?, reason}` | → `REFUND_PENDING → REFUNDED` |

## Subscriptions, admin, analytics, engagement
| Method & path | Notes |
|---|---|
| `GET /subscriptions/plans` | DB-driven launch plans (Starter ₹299 / Growth ₹599 / Pro ₹999, monthly+annual, entitlements) |
| `GET /subscriptions/founding-status` | public — `{claimed, remaining, is_available}` (Founding 50) |
| `POST /subscriptions/subscribe` `{restaurant_id, plan_code, billing_cycle}` | owner — DB-priced, multi-outlet discount, Founding 50, GST invoice; payment simulated until live keys |
| `POST /subscriptions/{id}/renew` · `POST /subscriptions/{id}/cancel` · `POST /subscriptions/{id}/change-plan` | owner — cancel sets `cancel_at_period_end`, access continues to period end |
| `GET /subscriptions` | scoped subscription list (admin) |
| `GET /subscriptions/restaurant/{id}` | owner/admin — plan, cycle, renewal date, founding trial + price-lock |
| `GET /subscriptions/entitlements?restaurant_id=&feature=` | server-side entitlement check (staff_accounts / coupons / busy_mode / csv_export / max_outlets) |
| `GET /subscriptions/invoices` · `GET /subscriptions/invoices/{id}/html` | scoped GST invoices (printable HTML) |
| `GET /orders/{id}/invoice` · `GET /orders/{id}/invoice/html` | GST invoice for a paid order (JSON / printable HTML); auto-generated on PAID |
| `POST /subscriptions` `{restaurant_id, plan_id}` | legacy, owner |
| `POST /restaurants/{id}/outlets` | owner — Starter max 1 outlet (403 on 2nd) |
| `POST /restaurants/{id}/staff` · `GET /restaurants/{id}/export.csv` | owner — Pro (or founding trial) only, else 403 |
| `POST /admin/addons` | Super Admin — blocked while `addons_enabled` flag is off (default) |
| `GET /admin/my-scope` | any authenticated user → `{role, city_id, city_name, restaurant_ids\|null, unrestricted}` |
| `GET /admin/my-restaurants` | staff only, scoped to caller |
| `GET /admin/overview` · `GET /admin/restaurants/pending` | staff only, scoped to caller |
| `GET /admin/audit-logs` | Super Admin only |
| `GET/POST /admin/cities` · `GET/POST /admin/staff` · `GET/POST/DELETE /admin/kam-mappings` | Super Admin only (`city_id` required when creating a City Manager) |
| `PATCH /admin/restaurants/{id}/verify` `{approved}` | Super Admin anywhere; City Manager in own city only; KAM → 403 |
| `GET /analytics/overview` | staff only, scoped totals + per-restaurant rows |
| `GET /analytics/restaurant/{id}` | scoped — 403 outside caller's scope |
| `POST /reviews` `{order_id, rating, comment?}` | COLLECTED orders only, by that customer |
| `GET /restaurants/{id}/reviews` | public |
| `GET /notifications/mine` · `POST /notifications` | stored/listed (no push delivery yet) |
| `POST /support/tickets` · `GET /support/tickets` | customer/admin |
| `POST /seed` | **dev only** — demo restaurants + plans |

## Known API gaps (for Milestones 4–5)
No coupon endpoint (mobile sends `coupon_code`, server may ignore it);
`MenuItem` has no variants/add-ons or category names; no `POST /reviews`
in the mobile sense is present but untested from mobile; no account-deletion
endpoint; order payloads have no itemised lines in list views; no restaurant
hours/phone/pay-at-restaurant flags; no dish-level search; no earliest-slot
endpoint (derive from today's slots). See `docs/milestones.md`.
