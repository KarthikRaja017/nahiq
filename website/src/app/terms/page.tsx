import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service — NahiQ",
  description:
    "Customer Terms of Service for NahiQ — India's pickup-first restaurant discovery and advance-ordering platform. Pickup slots, OTP handover, cancellations and refunds.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="These Customer Terms govern your use of NahiQ — a pickup-first restaurant discovery and advance-ordering platform operating in India. By creating an account or placing an order, you accept these Terms (version 1.0)."
    >
      <h2>1. What NahiQ is</h2>
      <p>
        NahiQ is a <strong>technology facilitator</strong>, not a restaurant,
        food seller, caterer or delivery service. Restaurants listed on NahiQ
        are independent businesses. Each restaurant prepares and sells the
        food; NahiQ provides the discovery, advance-ordering, pickup-slot
        reservation and payment facilitation that connect you with them.
        NahiQ does not cook, pack, store or deliver food, and does not
        employ the restaurants&apos; staff.
      </p>
      <h2>2. Who is responsible for the food</h2>
      <p>
        The restaurant is solely responsible for the quality, safety,
        freshness, ingredients, preparation and packaging of the food it
        sells, including:
      </p>
      <ul>
        <li>
          <strong>Food quality and safety</strong> — the food must be fit for
          consumption and prepared hygienically.
        </li>
        <li>
          <strong>Allergen information</strong> — accurate allergen and
          dietary information (vegetarian / non-vegetarian / vegan / Jain)
          for every menu item. If you have an allergy, confirm directly with
          the restaurant before ordering; NahiQ cannot verify allergen claims.
        </li>
        <li>
          <strong>FSSAI compliance</strong> — every listed restaurant must
          hold a valid FSSAI licence. NahiQ hides restaurants whose licence
          has expired or is missing, and suspends them automatically until a
          valid licence is provided and verified (see §9).
        </li>
      </ul>
      <p>
        Complaints about food quality, allergens or hygiene should be raised
        with the restaurant first and with NahiQ support (see §11) so we can
        act against the restaurant, including suspension.
      </p>
      <h2>3. Pricing — ₹0 platform fee, 0% commission</h2>
      <p>
        NahiQ charges customers <strong>no platform fee and no per-order
        commission</strong>. The price you pay is the restaurant&apos;s menu
        price plus applicable GST (currently 5% on food orders, split as
        CGST + SGST for same-state sales or IGST for inter-state sales, as
        shown at checkout). The final total is computed by the NahiQ server
        at order time — never by the app on your device — and is shown to you
        before you pay. Prices are in Indian rupees (INR).
      </p>
      <h2>4. Payment authorisation and gateway terms</h2>
      <p>
        Online payments are processed by a licensed payment gateway (Razorpay
        or Cashfree) on behalf of the restaurant. By paying online you
        authorise the gateway to charge your chosen method (UPI, card or net
        banking) for the order total. NahiQ never stores your full card
        number, UPI PIN or bank credentials. Payments are authorised at
        order placement; if the restaurant rejects your order, no payment is
        collected, or any amount already collected is refunded (see the{" "}
        <a href="/refund-policy" className="font-semibold text-royal underline">
          Refund / Cancellation Policy
        </a>
        ). Payment failures, chargebacks and gateway outages are handled
        under the gateway&apos;s terms and the refund timelines in §7.
      </p>
      <h2>5. Pickup slots — a reservation, not a delivery promise</h2>
      <ul>
        <li>
          When you order, you reserve a <strong>pickup slot</strong> (a date
          and time window) at the restaurant. Slots have limited capacity
          and are reserved on a first-come basis; a fully booked slot cannot
          be selected.
        </li>
        <li>
          Your slot is held only while your order is accepted and being
          prepared. If the restaurant rejects the order, the slot is released.
        </li>
        <li>
          Arrive during your slot. The restaurant prepares your order for
          that window; arriving much earlier may mean it is not ready, and
          arriving late is covered by §6.
        </li>
      </ul>
      <h2>6. Pickup handover — OTP / QR verification, late arrival and no-show</h2>
      <p>
        At the restaurant, show your <strong>pickup OTP or QR code</strong>.
        The restaurant verifies it before handing over your order — this is
        how we make sure food goes to the right person. Do not share your
        OTP with anyone except the restaurant counter at pickup; anyone with
        the code can collect the order.
      </p>
      <ul>
        <li>
          <strong>Late arrival:</strong> if you arrive after your slot ends,
          the restaurant will hold your food for a reasonable period
          (ordinarily up to 30 minutes after the slot end, while it remains
          safe to serve) and hand it over on OTP verification, subject to
          availability.
        </li>
        <li>
          <strong>No-show / forfeiture:</strong> if you do not collect your
          order within the holding period and do not contact the restaurant,
          the order is treated as forfeited: the food may be disposed of for
          safety reasons and <strong>no refund is payable</strong>, because
          the food was prepared for you and cannot be resold. The
          restaurant&apos;s holding period is shown on your order where
          applicable.
        </li>
      </ul>
      <h2>7. Cancellation and refunds</h2>
      <p>
        <strong>Free cancellation before acceptance:</strong> you may cancel
        free of charge at any time before the restaurant accepts your order,
        and any payment already made is refunded in full.{" "}
        <strong>After acceptance</strong>, cancellation is at the
        restaurant&apos;s discretion (the food may already be in preparation);
        if the restaurant agrees, the refund follows the order&apos;s payment
        status. <strong>If the restaurant rejects your order</strong>, no
        payment is collected, or a full refund is issued. Refunds are made
        through the original payment gateway to the original payment method
        within <strong>5–7 business days</strong> of approval; the exact
        credit date depends on your bank or UPI app. Full details are in the{" "}
        <a href="/refund-policy" className="font-semibold text-royal underline">
          Refund / Cancellation Policy
        </a>
        .
      </p>
      <h2>8. Order service levels</h2>
      <p>
        Restaurants on NahiQ must accept or reject an order promptly (within
        the acceptance timeout shown in the app), give an accurate preparation
        time, and honour reserved pickup slots. If a restaurant repeatedly
        misses these service levels, NahiQ may warn, limit or suspend it.
        NahiQ will show you the order status (accepted, preparing, ready,
        collected) but is not liable for a restaurant&apos;s delay in
        preparation beyond a refund where one is due under §7.
      </p>
      <h2>9. Restaurant suspension — FSSAI expiry</h2>
      <p>
        A restaurant whose FSSAI licence expires is <strong>automatically
        suspended</strong>: it is hidden from discovery, cannot accept new
        orders, and returns to the platform only after a valid licence is
        uploaded and verified by NahiQ. Orders already accepted before
        suspension are handled under §7.
      </p>
      <h2>10. Your account — suspension and prohibited conduct</h2>
      <p>
        You must provide accurate contact details, keep your login and OTP
        private, and use NahiQ only for lawful personal ordering. Prohibited
        conduct includes placing fake or bulk orders with no intent to
        collect, abusing refunds or OTPs, harassing restaurant staff,
        misusing another person&apos;s payment method, and interfering with
        the platform. NahiQ may suspend or close an account that breaches
        these Terms, after notice where practicable.
      </p>
      <h2>11. Grievances</h2>
      <p>
        If something goes wrong, contact NahiQ support first so we can fix
        it. Our Grievance Officer (appointed under the Information
        Technology (Intermediary Guidelines and Digital Media Ethics Code)
        Rules, 2021 and the Consumer Protection (E-Commerce) Rules, 2020) is:
      </p>
      <ul>
        <li>Name: <strong>[TO BE FILLED — Grievance Officer name]</strong></li>
        <li>Email: <strong>[TO BE FILLED — grievance email]</strong></li>
        <li>Postal address: <strong>[TO BE FILLED — registered address]</strong></li>
        <li>Working hours: <strong>[TO BE FILLED]</strong></li>
      </ul>
      <p>
        Grievances are acknowledged within 48 hours and resolved within one
        month where possible. You may also raise a consumer complaint under
        the Consumer Protection Act, 2019.
      </p>
      <h2>12. Intellectual property</h2>
      <p>
        The NahiQ name, logo, app, website and content are the intellectual
        property of NahiQ (or its licensors). You may not copy, reproduce or
        use them except as needed to use the service. Restaurant names,
        menus and images belong to the respective restaurants.
      </p>
      <h2>13. Limitation of liability</h2>
      <p>
        NahiQ provides the platform &ldquo;as is&rdquo;. To the maximum extent
        permitted by Indian law, NahiQ&apos;s total liability for any claim
        arising from your use of the platform is limited to the amount you
        paid for the order in question, and NahiQ is not liable for indirect
        or consequential loss. Nothing in these Terms limits liability that
        cannot be limited under Indian law, including for death or personal
        injury caused by negligence, or your statutory consumer rights.
      </p>
      <h2>14. Changes, governing law and jurisdiction</h2>
      <p>
        NahiQ may update these Terms from time to time; material changes are
        notified in the app and the new version applies from its effective
        date. Continued use after that date means you accept the updated
        Terms. These Terms are governed by the laws of India, and the courts
        at Chennai, Tamil Nadu have exclusive jurisdiction, subject to your
        statutory right to bring a consumer complaint where you reside.
      </p>
      <p>
        Questions about these Terms: write to{" "}
        <strong>[TO BE FILLED — support email]</strong> or use the in-app
        Help section.
      </p>
    </LegalPage>
  );
}
