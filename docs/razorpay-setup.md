# Razorpay setup — payments + restaurant settlements (owner guide)

How money moves in NahiQ:

1. A customer pays by UPI/card in the mobile app.
2. The money lands in **your** (the platform owner's) Razorpay account —
   one account for the whole platform.
3. NahiQ records a **settlement** for that order: what the restaurant is
   owed = amount collected − Razorpay fee − GST on the fee. The gateway
   fee is **deducted from the restaurant's payout** (owner decision,
   2026-12-15). Defaults: 2% fee + 18% GST on the fee; e.g. ₹1,000
   collected → ₹20.00 fee + ₹3.60 GST → **₹976.40 owed to the
   restaurant**. Set `RAZORPAY_FEE_PERCENT` to your account's actual
   pricing (Step 6) so the deduction matches what Razorpay charges you.
4. Settlements run **weekly** (`SETTLEMENT_CYCLE=weekly`, the default).
   Each settlement belongs to the Mon–Sun week (IST) it was captured in;
   the admin Settlements page groups payables by settlement week and
   shows each restaurant's **Due this week** total. On your chosen
   payout day you pay each restaurant that total yourself (bank
   transfer / NEFT / UPI) and mark the rows **Paid** with the payout
   reference (UTR). The restaurant sees the same numbers in its
   Earnings page.

Until you add Razorpay keys, online payment is a clearly-labelled
**demo** in local development (no real money), and in production the app
says "online payments are not configured" and customers use
Pay at Counter. Nothing breaks — you can do this setup whenever ready.

> **Never** paste key secrets into chat, code, or git. They live only in
> `backend/.env` on your machine / your server's environment settings.

---

## Step 1 — Create the Razorpay account (test mode first)

1. Go to <https://razorpay.com> → **Sign Up**. Use the business email
   you want payments and invoices tied to.
2. You land in **Test Mode** automatically. Test mode needs no KYC and
   no real money moves — do the whole integration here first.
3. In the dashboard, check the toggle at the top says **Test Mode**
   (not Live Mode) for Steps 2–5.

## Step 2 — Get test keys and put them in `backend/.env`

1. Razorpay Dashboard → **Settings → API Keys** → **Generate Test Key**.
   You get a **Key Id** (starts with `rzp_test_…`) and a **Key Secret**
   (shown once — copy it immediately).
2. On your Windows laptop, open the repo folder, go into `backend\`,
   and copy `.env.example` to `.env` if you have not already
   (PowerShell: `Copy-Item .env.example .env`).
3. Open `backend\.env` in Notepad/VS Code and set these lines
   (remove the leading `#`):

   ```ini
   PAYMENT_PROVIDER=razorpay
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=<paste your test key secret>
   RAZORPAY_WEBHOOK_SECRET=<choose in Step 3>
   ```

   Optional, if your Razorpay pricing is not the standard rate:

   ```ini
   RAZORPAY_FEE_PERCENT=2
   RAZORPAY_FEE_GST_PERCENT=18
   SETTLEMENT_CYCLE=weekly
   ```

4. Install the Razorpay SDK (one time) and restart the backend:

   ```powershell
   cd backend
   .venv\Scripts\pip install -r requirements.txt
   .venv\Scripts\uvicorn app.main:app --port 8000
   ```

   The moment the keys are present, checkout switches from demo to
   Razorpay — no code change. Verify with
   `http://localhost:8000/api/v1/payments/methods` in a browser: it
   should say `"provider": "razorpay", "online_enabled": true`.

## Step 3 — Set up the webhook

The webhook is how Razorpay tells NahiQ "this payment really captured",
even if the customer's app closed mid-payment. The order only becomes
PAID on this signed webhook or on the verified checkout signature —
never on the app's word alone.

1. Your backend must be reachable from the internet for Razorpay to
   call it. For local testing, expose port 8000 with a tunnel
   (e.g. `ngrok http 8000`) and use the `https://…ngrok…` URL.
   In production use your real API domain.
2. Razorpay Dashboard (Test Mode) → **Settings → Webhooks → Add New
   Webhook**:
   - **Webhook URL:** `https://<your-api-domain>/api/v1/payments/webhook`
   - **Secret:** invent a long random string (this is *not* your key
     secret). Put the same value in `backend\.env` as
     `RAZORPAY_WEBHOOK_SECRET=` and restart the backend.
   - **Active events:** tick exactly these:
     `payment.captured`, `payment.failed`, `payment.authorized`,
     `order.paid`.
3. Save. Razorpay sends a test ping; the backend answers 200.

## Step 4 — Test a payment end to end (test mode)

1. Start backend + mobile app as usual. Place an order and choose
   **UPI**. Razorpay Checkout opens inside the app.
2. Pay with Razorpay's test instruments (no real money):
   - **Test UPI:** enter UPI ID `success@razorpay` (use
     `failure@razorpay` to see the failure path).
   - **Test card:** `4111 1111 1111 1111`, any future expiry, any CVV.
3. After success you should see, in order:
   - the app shows "Order confirmed — Payment received";
   - admin app → **Settlements**: one **PENDING** row for the order
     with collected / fee / GST / net, and the restaurant's pending
     total at the top;
   - restaurant app (log in as that owner) → **Earnings →
     Settlements & payouts**: the same row and pending balance.
4. Also test cancelling the Razorpay sheet and a failed payment
   (`failure@razorpay`): the order stays unpaid, no settlement row is
   created, and the customer can retry payment for the same order.

## Step 5 — Run migration 017 on Supabase (production database)

Local SQLite creates the new table automatically. For the live Supabase
Postgres, run the new migration once, after 001–016:

- Supabase Dashboard → **SQL Editor** → paste the contents of
  `db/migrations/017_razorpay_settlements.sql` → **Run**.
  It is idempotent (safe to re-run) and only adds
  `payments.provider_order_id` + the `restaurant_settlements` table.

## Step 6 — Go live (KYC + live keys)

1. Razorpay Dashboard → switch to **Live Mode** → complete account
   activation / KYC: business type (proprietorship/company), PAN,
   GSTIN if you have one, bank account where Razorpay settles *your*
   money, business address, and website/app details. Razorpay reviews
   this; it can take a few working days. Keep test mode working
   meanwhile.
2. After activation: **Settings → API Keys → Generate Live Key**
   (Key Id starts with `rzp_live_…`).
3. Create the **live** webhook the same way as Step 3 (Live Mode →
   Settings → Webhooks), pointing at your production API URL, with a
   **new** webhook secret.
4. On the production server (never in git), set:

   ```ini
   PAYMENT_PROVIDER=razorpay
   RAZORPAY_KEY_ID=rzp_live_xxxxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=<live key secret>
   RAZORPAY_WEBHOOK_SECRET=<live webhook secret>
   ENVIRONMENT=production
   ```

5. Restart the backend, place one small real order yourself, pay by
   UPI, and confirm the settlement row appears. Refund it from the
   Razorpay dashboard if you like — a full refund before payout
   automatically reverses the settlement row in NahiQ.

**Fees:** check your actual per-transaction rate in the Razorpay
dashboard (Settings / pricing page for your account — UPI, cards and
netbanking can differ) and set `RAZORPAY_FEE_PERCENT` to match, so the
ledger's "owed to restaurant" is exact. GST on the fee is 18%.

## Step 7 — Settling restaurants (your weekly routine)

Pick one fixed payout day (e.g. every Monday for the previous Mon–Sun
week) and tell restaurants that cycle — then keep to it.

1. Razorpay settles captured money into **your bank account** on its
   own cycle (typically T+2 working days; see Dashboard → Settlements).
   Because of that lag, paying on Monday for the week that ended Sunday
   means the last days' money may not have reached your bank yet —
   either keep a small float, or pay a few days after week-end.
2. In the NahiQ admin app → **Settlements**, the top card shows
   **Due this week** (with the week label, e.g. "14–20 Dec 2026") —
   everything still unpaid from this and earlier weeks. "Payable by
   restaurant" shows each restaurant's due-this-week amount, and the
   ledger can be filtered by settlement week. Every amount shown is
   already net of the gateway fee + GST deducted from the payout.
3. Transfer each restaurant its due-this-week net total in one payment
   (NEFT/IMPS/UPI to the bank details you collected at onboarding).
4. For every settlement row covered by that transfer, paste the same
   transfer reference (NEFT UTR / UPI reference) into the row and click
   **Mark paid**. The restaurant immediately sees it as PAID with that
   reference in its Earnings page — that reference is their proof of
   payment, so never mark paid before the transfer is actually done.
5. A row marked **REVERSED** means the order was fully refunded before
   payout — do not pay it. If you already paid a restaurant and the
   order is refunded afterwards, recover/adjust it manually with the
   restaurant; the ledger deliberately does not rewrite paid rows.

## Later: Razorpay Route (automatic splits)

Manual settlement is fine to launch. When volume grows, the compliant
way to split money automatically is **Razorpay Route**:

- Each restaurant becomes a **linked account** under your Razorpay
  account (Razorpay collects each restaurant's KYC + bank details).
- At payment time the split is declared: restaurant's share goes to
  their linked account, your fee/commission stays with you, and
  Razorpay pays restaurants directly on its settlement cycle.
- This needs Route enabled on your account (ask Razorpay support /
  your account manager — it is an approval, not just a toggle) and a
  code change to pass transfer instructions when creating orders.
  The settlement ledger in NahiQ stays as the audit record either way.

Until Route is adopted, do not promise restaurants automatic payouts —
the promise is the weekly cycle above (e.g. "settled every Monday for
the previous week, net of the payment gateway fee").

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| App says "online payments are not configured" | Keys missing in `backend/.env`, or backend not restarted after adding them. Check `/api/v1/payments/methods`. |
| Checkout opens but order never becomes PAID | Webhook URL unreachable (local backend without a tunnel) or webhook secret mismatch between dashboard and `.env`. Check Dashboard → Settings → Webhooks → delivery logs. |
| `Payments not configured — razorpay SDK is not installed` | Run `.venv\Scripts\pip install -r requirements.txt` in `backend\`. |
| Settlement net looks wrong | `RAZORPAY_FEE_PERCENT` does not match your account's actual rate (Step 6). Existing rows keep the rate they were created with. |
| Test keys work, live payment fails | Live webhook not created (Step 6.3), or live keys pasted into the test fields. Key Id must start with `rzp_live_`. |
