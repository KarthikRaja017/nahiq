# NahiQ — Go-Live Checklist (Phase 5)

> No live accounts exist yet. Nothing in this document has been executed.
> Every integration below reads from environment variables and answers
> **503 "not configured"** when its keys are absent — the platform runs
> fully in demo mode until then. Do the steps in order; tick each one off
> only after verifying it on staging.

## 0. Preconditions (already done in code)
- [ ] Migrations `001` → `009` + `db/seed.sql` applied on Supabase Postgres
      (SQL Editor or `psql`, in order — see `db/README.md`).
- [ ] `ENVIRONMENT=production`, strong `JWT_SECRET` (≥ 32 random chars),
      `CORS_ORIGINS` set to the real domains (startup fails without them).
- [ ] Legal pages reviewed by Indian legal counsel; Grievance Officer
      contact details filled in (currently `[TO BE FILLED]` placeholders).

## 1. Supabase (database, auth, storage)
- [ ] Project created (region ap-southeast-1 Singapore); `DATABASE_URL` set
      to the **session pooler** (`:5432`) in `backend/.env`. The transaction
      pooler (`:6543`) also works — the backend sets `prepare_threshold=0`
      for PgBouncer.
- [ ] Storage bucket `nahiq-media` created (name via `SUPABASE_STORAGE_BUCKET`).
      Uploads go through `POST /uploads/sign` with the service-role key —
      the key never leaves the server.
- [ ] Row-Level Security enabled on tables if any frontend ever talks to
      Supabase directly (today all access goes through the FastAPI backend).
- [ ] Daily backups + point-in-time recovery enabled in Supabase.

## 2. Payments — Razorpay or Cashfree (pick one first)
- [ ] Account approved (KYC) for the chosen provider.
- [ ] Keys in `backend/.env`: Razorpay `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`
      / `RAZORPAY_WEBHOOK_SECRET`, or Cashfree `CASHFREE_APP_ID` /
      `CASHFREE_SECRET_KEY` / `CASHFREE_WEBHOOK_SECRET`
      (`CASHFREE_ENVIRONMENT=SANDBOX` first, `PRODUCTION` only at launch).
- [ ] `PAYMENT_PROVIDER=razorpay| cashfree` set (default `simulated`).
- [ ] Webhook URL registered with the provider:
      `https://<api-domain>/api/v1/payments/webhook`. Signature verification
      is provider-specific (see `backend/app/routers/payments.py`):
      Razorpay `X-Razorpay-Signature = HMAC(order_id|payment_id)`;
      Cashfree `x-webhook-signature = HMAC(timestamp + raw_body)`.
- [ ] Test end-to-end in SANDBOX: create-checkout → pay (UPI/card) →
      webhook → order PAID → GST invoice generated.
- [ ] Refund test: reject a paid order → gateway refund issued, provider
      refund id stored on the refund row.
- [ ] Settlement/payouts: confirm Razorpay Route / Cashfree Easy Split KYC
      so customer payments settle to restaurants (bank account collected at
      onboarding) minus gateway fees, with ₹0 NahiQ commission.
- [ ] `POST /payments/{id}/simulate-paid` is dev-gated (403 outside
      `ENVIRONMENT=development`) — verify it 403s on staging/production.

## 3. SMS OTP — MSG91 or Twilio
- [ ] Provider account + sender ID approved.
- [ ] Keys in `backend/.env`: `OTP_PROVIDER=msg91` (`MSG91_AUTH_KEY`,
      `MSG91_SENDER_ID`, optional `MSG91_TEMPLATE_ID`) or
      `OTP_PROVIDER=twilio` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
      `TWILIO_FROM_NUMBER`).
- [ ] `OTP_DEMO_MODE=false`. Demo mode is refused in production — the API
      answers 503 if no real provider is configured.
- [ ] Test: request OTP → SMS arrives → verify → login. Attempt limits
      (5) and resend cooldown (60s) verified.

## 4. Push notifications — FCM (+ APNs via FCM)
- [ ] Firebase project + `FCM_SERVER_KEY` in `backend/.env`; device tokens
      stored per user (mobile app registers the token on login — wire the
      send call in `notifications` when the key exists).
- [ ] Test: order accepted / ready pushes arrive on a real device.

## 5. Email — Resend
- [ ] `RESEND_API_KEY` + verified sender domain in `backend/.env`.
- [ ] Wire `_send_reset_link` (auth.py) and the FSSAI 30/7/0-day reminders
      (`jobs/fssai_expiry.py`) to Resend — today both only log in dev.
- [ ] Test: password reset email, FSSAI expiry warning, invoice emails.

## 6. Observability & background jobs
- [ ] `SENTRY_DSN` set for FastAPI + Next.js + Expo.
- [ ] `/health` checks DB connectivity (verify it fails loudly if the DB
      is down).
- [ ] Cron/scheduler for the background jobs (run daily 00:05 IST unless
      noted): `fssai_expiry` (suspend expired FSSAI), `auto_reject`
      (10-min accept timeout), `unpaid_expiry` (15-min unpaid orders).
      Each is runnable as `python -m backend.app.jobs.<name>` — schedule
      them with your host's cron / scheduler, not in-process.
- [ ] Structured request logs reviewed; no secrets in logs (grep).

## 7. Domains, SSL & apps
- [ ] Custom domains + SSL: `https://nahiq.in` (web), `https://app.nahiq.in`
      (mobile web, if any), `https://partner.nahiq.in` (restaurant),
      `https://admin.nahiq.in` (admin), `https://api.nahiq.in` (backend).
      `CORS_ORIGINS` must list exactly these.
- [ ] `apps/mobile`: `eas.json` configured, production bundle IDs,
      privacy manifest, account-deletion flow verified (Apple/Google Play
      requirement), real-device testing over HTTPS.
- [ ] Load test on Postgres: seed 10k orders, run the pickup-slot
      concurrency path, confirm no overbooking.

## 8. Launch-day smoke test (run in order)
1. Customer registers (OTP by SMS) → discovers nearby restaurants → order.
2. Restaurant accepts → preparing → ready → pickup OTP verified → collected.
3. Invoice downloads (order + subscription) with correct GST split.
4. Reject a paid order → gateway refund lands within the provider's window.
5. FSSAI-expired restaurant is hidden from discovery and cannot take orders.
6. Founding 50 counter shows the right claimed count; a 51st approval gets
   no founding slot.
