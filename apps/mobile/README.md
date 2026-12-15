# NahiQ — Customer Mobile App (Expo)

Pickup-first restaurant discovery and advance-ordering for customers. Expo + TypeScript +
Expo Router, wired to the NahiQ FastAPI backend through the shared typed client in
`packages/api-client`.

## Run

```bash
npm install
cp .env.example .env   # set EXPO_PUBLIC_API_URL if the backend is not on localhost:8000
npx expo start         # then open in Expo Go, or press `a` / `i`
```

- App name: **NahiQ**, slug `nahiq`, scheme `nahiq`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run export` — `expo export` (Android bundle used as a start-up smoke test;
  verified 2026-12-04: clean 7.5 MB Hermes bundle). Web export needs `react-native-web`,
  which is intentionally not installed — this is a mobile app.
- Built on Expo SDK 58 / React Native 0.88 / React 19.3. Dependencies are installed
  through the monorepo workspace, so `npm install` hoists shared packages to the
  repo-root `node_modules` (standard npm workspaces behaviour).

## Backend

Base URL comes from `EXPO_PUBLIC_API_URL` (default `http://localhost:8000`). The app
never invents data: if the backend is unreachable, screens show a clear error with a
retry button. Guest browsing (home, search, restaurant pages) works without logging in;
placing an order requires an account.

Auth tokens are stored in **expo-secure-store** (not AsyncStorage). Favourites, cart,
recently-viewed, search history, saved locations and notification preferences persist
locally with AsyncStorage.

## Demo OTP (dev only)

`POST /api/v1/auth/otp/request` returns `{ sent, demo_code }` in dev mode — **no real
SMS is sent**. The OTP screen is labelled "DEMO OTP — the backend returns the code in
dev mode; no SMS is sent" and displays the returned demo code so login can be tested.
In production the code arrives by SMS and the demo-code display must be removed.

## What is real vs stubbed

| Feature | Status |
| --- | --- |
| Register / email login / OTP login | Real, against the backend contract |
| Restaurant list, search, detail + menu | Real (`GET /restaurants`, `GET /restaurants/{id}`) |
| Pickup slots | Real (`GET /pickup/slots`), with remaining-capacity display |
| Order creation | Real (`POST /orders`, server computes totals + GST) |
| Orders list / detail / status timeline / cancel | Real (`GET /orders`, `GET /orders/{id}`, `PATCH /orders/{id}/status`) |
| Pickup OTP + QR code | Real OTP from the order; QR renders the OTP value |
| Idempotency | Real — one `uuid` Idempotency-Key per checkout attempt, reused on retry |
| Online payment | **Razorpay Checkout (WebView)** when the backend has keys; labelled **demo/simulated** in local dev without keys; "not configured" state otherwise. Server verifies the signature — see Payments below |
| Coupon `NAHIQ10` | **Local demo only** — 10% off shown as an estimate and sent as `coupon_code`; the backend contract has no coupon endpoint, so the server total is final and may differ |
| Menu customisation (size / spice / add-ons) | **Local demo** — the contract's `MenuItem` has no variants; options are sent in the order item's `customisations` field with price deltas in the unit price |
| Ratings / reviews after COLLECTED | **Local-only** — no `POST /reviews` in the shared client; the screen says so |
| Account deletion request | **Queued locally** — no deletion endpoint in the contract; the screen labels it "queued for admin" |
| Notification preferences | Local toggles only; no push provider wired |
| Veg-only filter on search | Best-effort note — the restaurant list carries no menu data, so veg filtering applies on the restaurant menu page |

## Payments (Razorpay)

- Checkout asks the backend `GET /payments/methods` and labels the
  payment options honestly: Razorpay, DEMO (simulated, local dev only,
  no real money), or not configured (online options disabled, Pay at
  Counter still works).
- With Razorpay keys on the backend, `POST /payments/create-checkout`
  returns a Razorpay Order (amount computed server-side) and the app
  opens **Razorpay Checkout.js in a WebView**
  (`src/components/RazorpayCheckout.tsx`) — UPI, cards, netbanking,
  wallets. This works in **Expo Go**; the native `react-native-razorpay`
  module would need a custom dev/EAS build and does not run in Expo Go.
- Known WebView limitation: UPI *intent* deep-links (tap to open
  GPay/PhonePe) are handed to the OS best-effort and can be blocked by
  some Android WebViews; entering a UPI ID (collect) always works.
  Swapping to the native SDK in a dev build later needs no backend
  change — same create-checkout/verify contract.
- On success the app sends the payment id + signature to
  `POST /payments/verify`; the order counts as paid only after the
  server verifies it (the signed Razorpay webhook is the backstop).
  Failure/cancel leaves the order placed-but-unpaid and retryable for
  the same order (idempotency key is reused).
- Owner setup (account, keys, webhook, settlements):
  `docs/razorpay-setup.md` at the repo root.

## Design

- Brand tokens come from `packages/design-system` (`tokens`, `orderStatusMeta`,
  `paymentStatusMeta`, `currency`). Colours: primary purple `#351078`, royal `#5725C8`,
  bright `#792EFF`, orange `#FF6A00`, lavender `#F3EEFF`, text `#21133F`.
- Plain `StyleSheet` is used instead of NativeWind (keeps the Expo Router + Reanimated
  setup simple and avoids a Tailwind build step in the mobile app).
- The NahiQ logo is the real brand asset copied from
  `apps/web/public/brand_assets/nahiq-logo.png` into `assets/nahiq-logo.png`, used on
  the splash, onboarding and login screens. It is not redrawn or modified.
- **Manrope font:** loaded with `@expo-google-fonts/manrope` (weights 400–800) via
  `expo-font`. `src/theme/fonts.ts` is the single swap point (Manrope is the licensed
  match for the requested Okra look; Okra is proprietary); screens import
  `Text`/`TextInput` from `src/components/typography.tsx`, which maps each style's
  `fontWeight` to the matching Manrope family.
- Pickup slot picker uses `@gorhom/bottom-sheet` (with Reanimated + gesture-handler).
  If it ever breaks a native build, `src/components/SlotPicker.tsx` can be swapped for a
  plain Modal list without changing its props.
- No emojis in the UI.

## Routes

- `/` — splash → onboarding (first run) or home tabs
- `/(auth)/onboarding`, `/(auth)/location`, `/(auth)/login`, `/(auth)/register`, `/(auth)/otp`
- `/(tabs)` — Home / Search / Orders / Profile
- `/restaurant/[id]`, `/cart`, `/checkout`, `/orders/[id]`, `/favourites`
- `/help`, `/privacy`, `/terms`, `/delete-account`, `/saved-locations`, `/notifications`

## Contract gaps found (for the backend team)

1. **No coupon endpoint** — `NAHIQ10` is local-only; the server may ignore `coupon_code`.
2. **No menu variants / add-ons** — `MenuItem` has no option groups, so customisation
   price deltas are client-side; the server must honour `customisations` + the sent unit
   price or totals will mismatch.
3. **No category names** — `MenuItem` carries only `category_id`; the app groups by it
   and labels groups generically.
4. **No reviews endpoint** — `POST /reviews` is not in the shared client; ratings are
   local-only.
5. **No account-deletion endpoint** — deletion requests are recorded locally as queued.
6. **Order detail has no itemised lines** — `Order` carries `total_paise` only, so the
   receipt screen shows the server total without an item breakdown.
7. **No restaurant hours / contact / pay-at-restaurant flag** — `Restaurant` has no
   `hours`, `phone` or `accepts_pay_at_restaurant`; open/closed comes from
   `is_open && accepts_orders` only, and "pay at restaurant" is offered unconditionally
   with a note.
8. **No dish-level search** — list search is restaurant-level (`q`); dish search happens
   on the restaurant page.
9. **No earliest-slot endpoint** — "earliest available pickup" is derived from the
   slot list for today.
