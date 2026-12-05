import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy — NahiQ",
  description:
    "Privacy Policy for NahiQ under India's Digital Personal Data Protection Act, 2023 — what we collect, why, how long we keep it, and your rights including account deletion.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="NahiQ (“we”, “us”) is the Data Fiduciary for personal data collected through the NahiQ apps and website. This policy explains what we collect, why, and your rights under the Digital Personal Data Protection Act, 2023 (DPDP Act) and the Information Technology Act, 2000."
    >
      <h2>1. Data we collect</h2>
      <ul>
        <li>
          <strong>Account data:</strong> name, email address and phone number
          (used for login via OTP), and your password (stored only as a
          salted hash).
        </li>
        <li>
          <strong>Order data:</strong> restaurants, items, pickup slots,
          payment status, pickup OTP/QR verification records, ratings and
          support messages.
        </li>
        <li>
          <strong>Location data:</strong> your GPS location or the area you
          pick manually — used only to show nearby restaurants and estimate
          pickup travel time. Location is collected only when you allow it;
          you can use a manual area instead.
        </li>
        <li>
          <strong>Restaurant data (Partners):</strong> business name, address,
          phone, email, GSTIN, FSSAI licence number and documents, bank /
          payout details, and staff account details.
        </li>
        <li>
          <strong>Device and usage data:</strong> login tokens (stored in
          your device&apos;s secure store), app version, and basic usage logs
          used for security and debugging. We do not collect contacts,
          photos or data from other apps.
        </li>
      </ul>
      <h2>2. Why we collect it (purpose and lawful basis)</h2>
      <p>
        Under the DPDP Act we process your data only for a lawful purpose
        and with your consent where required: to create and secure your
        account (OTP verification), to place and fulfil pickup orders, to
        process payments and refunds through our payment gateway, to show
        nearby restaurants, to send order updates, to verify restaurant
        (FSSAI/GST) compliance, to prevent fraud and abuse, and to respond
        to support and grievance requests. We do not sell your personal data
        to anyone, and we do not use it for advertising to third parties.
      </p>
      <h2>3. Who we share it with</h2>
      <ul>
        <li>
          <strong>Restaurants you order from:</strong> your name, phone and
          order details — only what is needed to prepare and hand over your
          order.
        </li>
        <li>
          <strong>Payment gateway</strong> (Razorpay or Cashfree) — payment
          details needed to authorise and settle the payment and process
          refunds.
        </li>
        <li>
          <strong>Service providers</strong> acting on our instructions
          (hosting / database, SMS for OTP, email) under contracts that
          require them to protect the data.
        </li>
        <li>
          <strong>Regulators and law enforcement</strong> where required by
          Indian law or a lawful order.
        </li>
      </ul>
      <p>
        We do not share your data with data brokers or advertisers. Location
        data is never sold or shared except as needed to show you nearby
        restaurants.
      </p>
      <h2>4. Consent and children</h2>
      <p>
        By creating an account and accepting the Terms, you consent to the
        processing described here. You may withdraw consent for optional
        processing (such as location access or promotional messages) at any
        time in the app or device settings; withdrawing consent for data
        needed to run your account may mean the service cannot work for you.
        NahiQ is not directed at children under 18, and we do not knowingly
        collect data from children; accounts must be created by an adult or
        with a parent/guardian&apos;s consent.
      </p>
      <h2>5. Retention — how long we keep your data</h2>
      <ul>
        <li>Account data: while your account is active, and for up to 90 days after deletion to close out pending matters.</li>
        <li>Order and payment records: retained as required by Indian tax and accounting law (currently up to 8 years for GST invoices), then deleted or anonymised.</li>
        <li>Pickup OTP/QR verification records: retained for up to 180 days for dispute handling, then deleted.</li>
        <li>Support and grievance records: retained for up to 2 years after resolution.</li>
        <li>Location data: not stored as a history — only the area you last selected is kept to pre-fill your next visit.</li>
      </ul>
      <h2>6. Your rights under the DPDP Act, 2023</h2>
      <p>You may:</p>
      <ul>
        <li><strong>Access</strong> a summary of the personal data we hold about you.</li>
        <li><strong>Correct or update</strong> inaccurate or incomplete data from your profile or by writing to us.</li>
        <li><strong>Erase / delete your account</strong> — request account deletion from Profile → Request account deletion in the app, or by email. We delete your personal data within 30 days, except data we must keep by law (e.g. GST invoices) or to resolve pending orders, payments or disputes.</li>
        <li><strong>Withdraw consent</strong> for optional processing as in §4.</li>
        <li><strong>Nominate</strong> another person to exercise your rights in the event of your death or incapacity (write to us with their details).</li>
        <li><strong>Raise a grievance</strong> with our Grievance Officer (see §8) and, if unresolved, with the Data Protection Board of India.</li>
      </ul>
      <h2>7. Security</h2>
      <p>
        We protect your data with encrypted transport (HTTPS), hashed
        passwords, secure on-device token storage, access controls so staff
        see only the data their role needs, and audit logging. No system is
        perfectly secure; if we discover a personal data breach that affects
        you, we will notify you and the Data Protection Board of India as
        required by the DPDP Act.
      </p>
      <h2>8. Grievance Officer and contact</h2>
      <ul>
        <li>Name: <strong>[TO BE FILLED — Grievance Officer name]</strong></li>
        <li>Email: <strong>[TO BE FILLED — grievance / privacy email]</strong></li>
        <li>Postal address: <strong>[TO BE FILLED — registered address]</strong></li>
        <li>Working hours: <strong>[TO BE FILLED]</strong></li>
      </ul>
      <p>
        Privacy grievances are acknowledged within 48 hours. You may also
        contact the Data Protection Board of India if your grievance is not
        resolved.
      </p>
      <h2>9. Changes to this policy</h2>
      <p>
        We may update this policy when our data practices change; material
        changes are notified in the app and the updated policy applies from
        its effective date. This policy is governed by the laws of India.
      </p>
    </LegalPage>
  );
}
