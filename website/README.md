# NahiQ — Skip the Queue. Live More.

Premium pre-launch marketing website for **NahiQ**, a restaurant discovery and
advance-ordering platform launching in India. Built with Next.js 15 (App Router),
TypeScript, Tailwind CSS 4, lucide-react and framer-motion.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm start          # serve the production build
```

Node 20+ required (developed on Node 24).

## Pages

- `/` — Home: hero with app mockup, launch signup, benefits, how it works,
  app preview (3 phone mockups), cuisine discovery, brand story, final CTA.
- `/for-restaurants` — Partner landing: hero, why partner, order-management
  dashboard preview, pickup workflow, benefits, FAQ, partner registration.
- `/about` — Brand story: the queue problem, mission, vision, values, approach.

## Email signup

The launch-list form posts to `POST /api/notify`. It validates the email,
dedupes by email address, and — when `NEXT_PUBLIC_API_URL` is set (see
`.env.example`, default `http://localhost:8000`) — stores the signup in
Postgres via the backend `POST /api/v1/waitlist` (`waitlist_signups`
table, `db/migrations/008_phase4.sql`). Without a backend configured,
`/api/notify` falls back to storing signups (email + source + timestamp)
in `data/signups.json` for local dev only. No other personal data is
collected. Success is only shown after the server confirms the write.

To point the form at a different backend instead, set:

```bash
NEXT_PUBLIC_API_URL=https://your-backend.example.com
NEXT_PUBLIC_NOTIFY_ENDPOINT=/api/notify
```

## Brand notes & known fallbacks

- **Logo:** the user-supplied approved logo, stored at
  `public/brand_assets/nahiq-logo.png` (2172×724, transparent background,
  includes the “SKIP THE QUEUE. LIVE MORE.” tagline). It is used exactly as
  supplied in the navigation, footer and mobile menu — proportions and colours
  are not modified. The component is `src/components/ui/Logo.tsx`. The
  favicon (`public/favicon.png`, 512×512) is a crop of the Q symbol from this
  same logo. Because the wordmark is dark purple, the footer shows it on a
  white chip for legibility; the logo file itself is untouched.
- **Font:** Manrope (weights 400 / 500 / 600 / 700 / 800) via `next/font/google`,
  configured in `src/app/fonts.ts` — the single swap point for this app (Manrope
  is the licensed match for the requested Okra look; Okra is proprietary).
  System sans-serif is only the fallback.
- **Photography:** real Unsplash photos, downloaded into `public/images/`
  so the site is self-contained (no hotlinking). Every source URL was verified
  to return HTTP 200 before downloading; one candidate
  (photo-1540189549336-e6e99c46f5c4) returned 404 and was not used. Source
  photo IDs: burger 1568901346375-23c9450c58cd, burger-alt
  1561758033-d89a9ad46330, pizza 1513104890138-7c749659a591, pizza-slice
  1565299624946-b28f40a0ae38, indian 1585937421612-70a008356fbe, chinese
  1585032226651-759b368d7246, south-indian 1631452180519-c014fe946bc7,
  beverages 1544145945-f90425340c7e, fries 1573080496219-bb080dd4f877,
  restaurant 1517248135467-4c7edcad34c4, restaurant-alt
  1555396273-367ea4eb4db5, cafe 1552566626-52f8b828add9, fine-dining
  1559339352-11d035aa65de, pancakes 1567620905732-2d1ec7ab7445, bowl
  1546833999-b9f581a1996d, samosa 1601050690597-df0568f70950, fine-dining-alt
  1414235077428-338989a2e8c0, rice 1512058564366-18510be2db19. People are
  shown only as faceless silhouettes/illustrations — no stock-photo faces.
- **Pricing:** intentionally not invented. The For Restaurants page states that
  subscription/partnership details are shared on enquiry.
- **Pre-launch honesty:** features are presented as “coming soon / launch list”,
  never as live or operational.

## Project structure

```
src/
  app/                    App Router routes + /api/notify
  components/
    layout/               Nav, Footer
    sections/home/        Hero, SignupSection, Benefits, HowItWorks,
                          AppPreview, Cuisines, Story, FinalCta
    ui/                   Logo, NotifyForm, PhoneMockup, Faq, Reveal
  lib/data.ts             Images, cuisines, FAQs
public/favicon.svg        Q-symbol favicon
data/signups.json         Created on first signup (git-ignored)
```

## Design tokens

Purple dominant (`#351078` / `#5725C8` / `#792EFF`), orange for actions
(`#FF6A00` / `#FF914D`), lavender backgrounds (`#F3EEFF` / `#E9DFFF`),
ink text `#21133F`, secondary text `#665B79`, borders `#E7DFF5`.
See `@theme` in `src/app/globals.css`.
