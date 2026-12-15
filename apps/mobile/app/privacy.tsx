import React from "react";
import { ScrollView, View } from "react-native";
import { Text } from "../src/components/typography";
import { C, styles } from "../src/components/ui";

function H(props: { children: string }) {
  return <Text style={{ fontSize: 17, fontWeight: "800", color: C.text, marginTop: 20 }}>{props.children}</Text>;
}

function P(props: { children: React.ReactNode }) {
  return <Text style={{ fontSize: 14, color: C.textSecondary, lineHeight: 21, marginTop: 8 }}>{props.children}</Text>;
}

export default function Privacy() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Privacy policy</Text>
      <Text style={{ fontSize: 13, fontWeight: "700", color: C.danger, marginTop: 8 }}>
        Draft — have reviewed by Indian legal counsel before public launch.
      </Text>
      <P>
        NahiQ is the Data Fiduciary for personal data collected through our apps and website. This policy
        explains what we collect, why, and your rights under the Digital Personal Data Protection Act, 2023
        (DPDP Act) and the Information Technology Act, 2000.
      </P>

      <H>1. Data we collect</H>
      <P>
        Account data: your name, email and phone number (login via OTP), with your password stored only as
        a salted hash. Order data: restaurants, items, pickup slots, payment status, pickup OTP/QR
        verification records, ratings and support messages. Location data: your GPS location or the area you
        pick manually — used only to show nearby restaurants and estimate travel time, and only when you
        allow it. Device data: login tokens (stored in your device&apos;s secure store), app version and
        basic usage logs for security and debugging. We do not collect your contacts, photos or data from
        other apps.
      </P>

      <H>2. Why we collect it</H>
      <P>
        Under the DPDP Act we process data only for a lawful purpose and with your consent where required:
        to create and secure your account, place and fulfil pickup orders, process payments and refunds,
        show nearby restaurants, send order updates, verify restaurant (FSSAI/GST) compliance, prevent fraud
        and abuse, and answer support and grievance requests. We do not sell your personal data, and we do
        not use it for third-party advertising.
      </P>

      <H>3. Who we share it with</H>
      <P>
        Restaurants you order from (your name, phone and order details — only what is needed to prepare and
        hand over your order); the payment gateway (Razorpay or Cashfree) for payment and refunds; service
        providers acting on our instructions (hosting/database, SMS for OTP, email) under contracts that
        require them to protect the data; and regulators or law enforcement where required by Indian law or
        a lawful order. We do not share data with data brokers or advertisers, and location data is never
        sold.
      </P>

      <H>4. Consent and children</H>
      <P>
        By creating an account and accepting the Terms, you consent to this processing. You may withdraw
        consent for optional processing (location access, promotional messages) at any time in the app or
        device settings; withdrawing consent for data needed to run your account may mean the service cannot
        work for you. NahiQ is not directed at children under 18 and we do not knowingly collect data from
        children.
      </P>

      <H>5. Retention — how long we keep your data</H>
      <P>
        Account data: while your account is active, and up to 90 days after deletion. Order and payment
        records: as required by Indian tax law (up to 8 years for GST invoices), then deleted or anonymised.
        Pickup verification records: up to 180 days for dispute handling. Support and grievance records: up
        to 2 years after resolution. Location history is not stored — only the area you last selected is
        kept to pre-fill your next visit.
      </P>

      <H>6. Your rights under the DPDP Act, 2023</H>
      <P>
        You may access a summary of the personal data we hold about you; correct or update inaccurate data
        from your profile or by writing to us; erase / delete your account (Profile → Request account
        deletion in the app, or by email — we delete your personal data within 30 days, except data we must
        keep by law, such as GST invoices, or to resolve pending orders, payments or disputes); withdraw
        consent for optional processing; nominate someone to exercise your rights if you die or become
        incapacitated; and raise a grievance with our Grievance Officer and, if unresolved, with the Data
        Protection Board of India.
      </P>

      <H>7. Security</H>
      <P>
        We protect your data with encrypted transport (HTTPS), hashed passwords, secure on-device token
        storage, role-based access controls, and audit logging. No system is perfectly secure; if we discover
        a personal data breach affecting you, we will notify you and the Data Protection Board of India as
        required by the DPDP Act.
      </P>

      <H>8. Grievance Officer and contact</H>
      <P>
        [TO BE FILLED — Grievance Officer name, email, postal address and working hours]. Privacy
        grievances are acknowledged within 48 hours. You may also contact the Data Protection Board of India
        if your grievance is not resolved.
      </P>

      <H>9. Changes</H>
      <P>
        We may update this policy when our data practices change; material changes are notified in the app
        and apply from their effective date. This policy is governed by the laws of India.
      </P>
      <View style={{ height: 8 }} />
    </ScrollView>
  );
}
