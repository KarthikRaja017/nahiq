import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy — NahiQ",
  description:
    "Refund and Cancellation Policy for NahiQ pickup orders and restaurant subscriptions — free cancellation before acceptance, refunds within 5–7 business days.",
};

export default function RefundPolicyPage() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      intro="How cancellations and refunds work for NahiQ pickup orders and for restaurant subscriptions. NahiQ charges customers no platform fee and no per-order commission — refunds return what you actually paid."
    >
      <h2>1. Cancelling an order — free before acceptance</h2>
      <p>
        You may cancel your order <strong>free of charge at any time before
        the restaurant accepts it</strong> — from the app (Orders → Cancel)
        or by contacting the restaurant. Any payment already made is refunded
        in full.
      </p>
      <h2>2. After the restaurant accepts your order</h2>
      <p>
        Once accepted, the restaurant may already be preparing your food, so
        cancellation is <strong>at the restaurant&apos;s discretion</strong>.
        If the restaurant agrees to cancel, the refund follows the
        order&apos;s payment status: if you paid online, the paid amount is
        refunded; if you were paying at pickup, nothing is charged. If the
        restaurant does not agree, the order stands and you should collect it
        in your pickup slot.
      </p>
      <h2>3. When the restaurant rejects your order</h2>
      <p>
        A restaurant may reject an order it cannot fulfil (for example, an
        item is out of stock or the kitchen is at capacity). In that case{" "}
        <strong>no payment is collected</strong>, or, if payment was already
        taken, a <strong>full refund</strong> is issued automatically. You
        are notified in the app as soon as the rejection happens.
      </p>
      <h2>4. Refund timelines — 5–7 business days</h2>
      <p>
        Approved refunds are initiated through the original payment gateway
        (Razorpay or Cashfree) to the <strong>original payment
        method</strong> (the same UPI account, card or bank account) within{" "}
        <strong>5–7 business days</strong> of the refund being approved.
        The exact date the money appears depends on your bank or UPI app —
        NahiQ cannot speed up a bank&apos;s processing. If a refund has not
        appeared after 7 business days, contact support with your order
        number and we will share the gateway refund reference so your bank
        can trace it.
      </p>
      <h2>5. No refund for no-shows</h2>
      <p>
        If you do not collect your order within the holding period after your
        pickup slot (ordinarily up to 30 minutes after the slot end) and do
        not contact the restaurant, the order is treated as forfeited: the
        food was prepared for you and cannot be resold, so <strong>no refund
        is payable</strong>. Arriving late within the holding period still
        gets you your food on OTP / QR verification.
      </p>
      <h2>6. Wrong, incomplete or quality issues</h2>
      <p>
        If your order is wrong, incomplete, or the food is not of acceptable
        quality, tell the restaurant at pickup and raise it in the app (or
        with support) the same day, with a photo where possible. NahiQ will
        take it up with the restaurant: depending on the case, the remedy is
        a replacement, a partial refund, or a full refund, decided within 2
        business days. Repeated quality failures can lead to the restaurant
        being suspended.
      </p>
      <h2>7. Failed payments and duplicate charges</h2>
      <p>
        If a payment fails, no order is placed and no money is taken. If you
        are charged twice for one order (a duplicate debit), the extra charge
        is refunded in full within 5–7 business days once confirmed with the
        gateway — contact support with the order number and both transaction
        references.
      </p>
      <h2>8. Subscription refunds (restaurants)</h2>
      <p>
        Restaurant subscriptions are billed in advance and{" "}
        <strong>fees for a partial billing cycle are not refunded</strong>{" "}
        when a Partner cancels mid-cycle; the subscription stays active until
        the end of the paid cycle. Exceptions: where required by law, or
        where NahiQ is at fault (a billing error, or a material service
        defect NahiQ fails to fix after notice) — in those cases the unused
        portion is refunded pro-rata within 7 business days. The 60-day
        Founding 50 trial is free and can be cancelled before it ends with
        no charge. Full subscription terms are in the{" "}
        <a href="/partner-terms" className="font-semibold text-royal underline">
          Restaurant Partner Terms
        </a>
        .
      </p>
      <h2>9. How to request a refund</h2>
      <ol>
        <li>Open the order in the app and tap Cancel (before acceptance), or contact the restaurant / NahiQ support with your order number.</li>
        <li>We confirm the refund eligibility and initiate it through the payment gateway.</li>
        <li>You receive the gateway refund reference by email / in-app notification.</li>
        <li>The amount is credited to your original payment method within 5–7 business days.</li>
      </ol>
      <h2>10. Grievances</h2>
      <p>
        If a refund is delayed or refused and you disagree, contact
        NahiQ&apos;s Grievance Officer (details in the{" "}
        <a href="/terms" className="font-semibold text-royal underline">
          Terms of Service
        </a>
        ). Grievances are acknowledged within 48 hours. You may also raise a
        consumer complaint under the Consumer Protection Act, 2019.
      </p>
    </LegalPage>
  );
}
