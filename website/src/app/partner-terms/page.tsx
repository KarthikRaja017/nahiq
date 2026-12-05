import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Restaurant Partner Terms & Subscription Agreement — NahiQ",
  description:
    "Partner Terms and Subscription Agreement for restaurants on NahiQ — pickup-first ordering, ₹0 commission, subscription plans, FSSAI obligations and order service levels.",
};

export default function PartnerTermsPage() {
  return (
    <LegalPage
      title="Restaurant Partner Terms & Subscription Agreement"
      intro="This agreement governs restaurants that list on NahiQ — a pickup-first discovery and advance-ordering platform in India. By completing onboarding and accepting these Partner Terms (version 1.0), the restaurant (the “Partner”) enters into this agreement with NahiQ."
    >
      <h2>1. The relationship</h2>
      <p>
        NahiQ is a <strong>technology facilitator</strong>: it provides
        discovery, advance ordering, pickup-slot reservations, payment
        facilitation and order management software. The Partner is an
        independent business that prepares and sells its own food directly to
        customers. Nothing in this agreement creates employment, agency,
        partnership or a joint venture. The Partner is solely responsible for
        its food, its premises, its staff, its prices and its compliance with
        food, tax and labour law.
      </p>
      <h2>2. Partner obligations — food, allergens and FSSAI</h2>
      <ul>
        <li>
          <strong>Food quality and safety:</strong> food must be fit for
          consumption, prepared hygienically, and accurately described
          (ingredients, vegetarian / non-vegetarian / vegan / Jain status,
          spice level and portion).
        </li>
        <li>
          <strong>Allergens:</strong> the Partner must disclose accurate
          allergen information for every menu item and keep it up to date.
          Mislabelled allergen information is grounds for immediate
          suspension.
        </li>
        <li>
          <strong>FSSAI:</strong> the Partner must hold a valid FSSAI licence
          (14-digit number, uploaded at onboarding), keep it current, and
          renew it before expiry. <strong>On expiry, the restaurant is
          automatically suspended</strong> — hidden from discovery and unable
          to accept new orders — until a valid licence is uploaded and
          verified by NahiQ. NahiQ may also require the Partner&apos;s GSTIN,
          trade licence and other documents at onboarding or on renewal.
        </li>
        <li>
          <strong>Menu and pricing:</strong> the Partner sets its own menu
          prices; prices shown to customers must match the price charged, and
          must include GST as applicable. NahiQ adds no markup.
        </li>
      </ul>
      <h2>3. Pricing — ₹0 platform fee, 0% commission</h2>
      <p>
        NahiQ charges <strong>no platform fee and no per-order
        commission</strong>: the Partner keeps the full menu price of every
        order (less only payment-gateway charges where applicable — see §5 —
        and GST payable by the Partner). NahiQ&apos;s revenue comes from the
        monthly/annual subscription in §4 and optional sponsored listings.
      </p>
      <h2>4. Subscription plans and billing</h2>
      <p>Subscription plans (prices excluding GST; GST extra at 18%):</p>
      <ul>
        <li>
          <strong>Starter — ₹299/month</strong> (₹2,990/year): 1 outlet, 100
          menu items, pickup slots, basic analytics.
        </li>
        <li>
          <strong>Growth — ₹599/month</strong> (₹5,990/year): 3 outlets, 500
          menu items, coupons, busy mode, multi-counter, advanced analytics.
        </li>
        <li>
          <strong>Pro — ₹999/month</strong> (₹9,990/year): 10 outlets, 2,000
          menu items, staff accounts, CSV export, priority support.
        </li>
      </ul>
      <p>
        <strong>Multi-outlet discounts:</strong> billed per outlet at the
        plan price — 2–4 outlets: 10% off per outlet; 5–9 outlets: 15% off
        per outlet; 10+ outlets: custom pricing by manual quote from NahiQ.
        <strong> Billing is in advance</strong> for the chosen cycle
        (monthly or annual), auto-renews on the same terms until cancelled,
        and is charged to the Partner&apos;s registered payment method. Annual
        plans are billed once a year (two months effectively free versus
        monthly). Plan prices are stored in the platform&apos;s subscription
        plan data and may change on renewal with at least 30 days&apos;
        notice.
      </p>
      <h2>5. Payment gateway charges</h2>
      <p>
        Online customer payments are processed by a licensed payment gateway
        (Razorpay or Cashfree). Gateway charges (as levied by the gateway,
        currently disclosed at subscription and on each settlement statement)
        are deducted from the Partner&apos;s payouts where the gateway charges
        the Partner; NahiQ does not add any margin to gateway charges. Payout
        timing follows the gateway&apos;s settlement cycle. The Partner must
        keep valid bank / payout details on file.
      </p>
      <h2>6. Founding 50 offer</h2>
      <p>
        The first 50 outlets that complete onboarding and are approved may
        claim a Founding 50 slot: a <strong>60-day free trial with Growth
        entitlements</strong>, and a <strong>12-month price lock</strong> —
        the plan price at the time of claiming is locked until 12 months
        after the trial ends. The trial converts to a paid subscription at
        the locked price unless cancelled before the trial ends. Founding
        slots are limited to one per outlet and are assigned in order of
        approval.
      </p>
      <h2>7. Failed payments, grace period, downgrade and suspension</h2>
      <ul>
        <li>
          If a renewal payment fails, NahiQ retries the payment and gives a
          <strong> grace period of 7 days</strong> during which the restaurant
          stays live and the Partner is notified by email and in the portal.
        </li>
        <li>
          If payment still fails after the grace period, the subscription is
          marked past-due and the restaurant is <strong>suspended from
          discovery</strong> until payment succeeds or the plan is changed.
        </li>
        <li>
          The Partner may <strong>downgrade</strong> to a lower plan at any
          time; the change takes effect at the next billing cycle, and
          entitlements above the new plan (extra outlets, staff accounts,
          coupons) are removed then.
        </li>
        <li>
          NahiQ may also suspend a restaurant for FSSAI expiry (§2),
          repeated SLA failures (§8), prohibited conduct (§9), or a court /
          regulator order.
        </li>
      </ul>
      <h2>8. Cancellation and refunds of subscription fees</h2>
      <p>
        The Partner may cancel at any time from the restaurant portal;
        cancellation takes effect at the <strong>end of the current billing
        cycle</strong> (the restaurant stays live until then) and
        <strong> fees for a partial cycle are not refunded</strong>, except
        where required by law or where NahiQ is at fault (for example a
        billing error or a material service defect that NahiQ fails to fix
        after notice). Annual plans cancelled mid-year are not refunded for
        the unused months, except in those statutory / defect cases. If NahiQ
        terminates the agreement for the Partner&apos;s breach, no refund is
        due.
      </p>
      <h2>9. Order service levels (SLA)</h2>
      <p>The Partner must:</p>
      <ul>
        <li>
          <strong>Accept or reject</strong> each incoming order promptly,
          within the acceptance timeout shown in the portal (orders not
          actioned in time are auto-rejected and the slot released).
        </li>
        <li>
          Give an <strong>accurate preparation time</strong> and keep it
          updated if preparation runs late.
        </li>
        <li>
          <strong>Honour reserved pickup slots</strong> — have the order
          ready in the slot window and verify the customer&apos;s OTP / QR
          code before handover.
        </li>
        <li>
          Hold late-arriving customers&apos; food for a reasonable period
          (ordinarily up to 30 minutes after the slot end while it remains
          safe to serve); uncollected food after that period is treated as
          forfeited under the Customer Terms, with no refund payable by the
          Partner or NahiQ.
        </li>
      </ul>
      <p>
        Repeated SLA failures, excessive rejections or customer complaints
        may lead to a warning, reduced visibility, or suspension.
      </p>
      <h2>10. Cancellations, rejections and refunds (orders)</h2>
      <p>
        Customers may cancel free of charge before the Partner accepts an
        order. After acceptance, cancellation is at the Partner&apos;s
        discretion. If the Partner rejects an order, any customer payment is
        refunded in full via the payment gateway within 5–7 business days.
        The Partner must not charge a customer outside NahiQ for an order
        placed through NahiQ, and must process any agreed refund through
        NahiQ so the customer&apos;s payment record stays accurate.
      </p>
      <h2>11. Prohibited conduct</h2>
      <p>
        The Partner must not: list food it does not sell or cannot prepare;
        misrepresent prices, ingredients, allergens or FSSAI status; divert
        NahiQ customers to off-platform payments for NahiQ orders; manipulate
        ratings or reviews; misuse customer personal data (see the{" "}
        <a href="/privacy" className="font-semibold text-royal underline">
          Privacy Policy
        </a>
        ); or use the platform for any unlawful purpose. Breach may lead to
        suspension or termination.
      </p>
      <h2>12. Data and privacy</h2>
      <p>
        NahiQ shares with the Partner only the customer data needed to fulfil
        an order (name, phone, order details, pickup slot). The Partner must
        use that data only to fulfil the order, must not sell it, share it
        with third parties, or contact the customer for unrelated marketing,
        and must delete it when it is no longer needed. The Partner&apos;s own
        data is handled under the Privacy Policy and the Digital Personal Data
        Protection Act, 2023.
      </p>
      <h2>13. Intellectual property</h2>
      <p>
        NahiQ&apos;s name, logo, software and brand are NahiQ&apos;s property.
        The Partner grants NahiQ a licence to display its name, logo, menu
        and food images on the platform to promote its listing. The Partner
        warrants it owns or is licensed to use everything it uploads.
      </p>
      <h2>14. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by Indian law, NahiQ&apos;s total
        liability to the Partner under this agreement is limited to the
        subscription fees paid by the Partner in the 3 months before the
        claim, and NahiQ is not liable for loss of profits or indirect loss.
        The Partner indemnifies NahiQ against claims arising from its food,
        its premises, its staff, or its breach of this agreement or of law.
        Nothing here limits liability that cannot be limited under Indian law.
      </p>
      <h2>15. Grievances, governing law and jurisdiction</h2>
      <p>
        Partner grievances should be raised with NahiQ support in the first
        instance; NahiQ&apos;s Grievance Officer (IT Rules, 2021 / Consumer
        Protection (E-Commerce) Rules, 2020) is:
      </p>
      <ul>
        <li>Name: <strong>[TO BE FILLED — Grievance Officer name]</strong></li>
        <li>Email: <strong>[TO BE FILLED — grievance email]</strong></li>
        <li>Postal address: <strong>[TO BE FILLED — registered address]</strong></li>
        <li>Working hours: <strong>[TO BE FILLED]</strong></li>
      </ul>
      <p>
        This agreement is governed by the laws of India. The courts at
        Chennai, Tamil Nadu have exclusive jurisdiction. NahiQ may amend
        these Partner Terms with at least 30 days&apos; notice for material
        changes; continued use after the effective date means acceptance.
      </p>
    </LegalPage>
  );
}
