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

export default function RefundPolicy() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Refund &amp; cancellation policy</Text>
      <Text style={{ fontSize: 13, fontWeight: "700", color: C.danger, marginTop: 8 }}>
        Draft — have reviewed by Indian legal counsel before public launch.
      </Text>
      <P>
        How cancellations and refunds work for NahiQ pickup orders. NahiQ charges no platform fee and no
        per-order commission — refunds return what you actually paid.
      </P>

      <H>1. Free cancellation before acceptance</H>
      <P>
        Cancel free of charge at any time before the restaurant accepts your order (Orders → Cancel in the
        app, or by contacting the restaurant). Any payment already made is refunded in full.
      </P>

      <H>2. After the restaurant accepts</H>
      <P>
        Once accepted, the restaurant may already be preparing your food, so cancellation is at the
        restaurant&apos;s discretion. If it agrees, online payments are refunded and nothing is charged for
        pay-at-pickup orders. If it does not agree, the order stands and you should collect it in your
        pickup slot.
      </P>

      <H>3. When the restaurant rejects your order</H>
      <P>
        If the restaurant cannot fulfil your order (for example, an item is out of stock or the kitchen is
        at capacity), no payment is collected, or a full refund is issued automatically. You are notified in
        the app as soon as the rejection happens.
      </P>

      <H>4. Refund timelines — 5–7 business days</H>
      <P>
        Approved refunds are initiated through the original payment gateway (Razorpay or Cashfree) to the
        original payment method (the same UPI account, card or bank account) within 5–7 business days of
        approval. The exact credit date depends on your bank or UPI app. If a refund has not appeared after
        7 business days, contact support with your order number and we will share the gateway refund
        reference so your bank can trace it.
      </P>

      <H>5. No refund for no-shows</H>
      <P>
        If you do not collect your order within the holding period after your pickup slot (ordinarily up to
        30 minutes after the slot end) and do not contact the restaurant, the order is forfeited — the food
        was prepared for you and cannot be resold, so no refund is payable. Arriving late within the holding
        period still gets you your food on OTP / QR verification.
      </P>

      <H>6. Wrong, incomplete or quality issues</H>
      <P>
        If your order is wrong, incomplete, or the food is not of acceptable quality, tell the restaurant at
        pickup and raise it in the app (or with support) the same day, with a photo where possible. Depending
        on the case, the remedy is a replacement, a partial refund, or a full refund, decided within 2
        business days.
      </P>

      <H>7. Failed payments and duplicate charges</H>
      <P>
        If a payment fails, no order is placed and no money is taken. If you are charged twice for one
        order, the extra charge is refunded in full within 5–7 business days once confirmed with the
        gateway — contact support with the order number and both transaction references.
      </P>

      <H>8. How to request a refund</H>
      <P>
        Cancel in the app before acceptance, or contact the restaurant / NahiQ support with your order
        number. We confirm eligibility, initiate the refund through the payment gateway, and send you the
        gateway refund reference by email or in-app notification. The amount is credited to your original
        payment method within 5–7 business days.
      </P>

      <H>9. Grievances</H>
      <P>
        If a refund is delayed or refused and you disagree, contact NahiQ&apos;s Grievance Officer (details
        in the Terms of Service). Grievances are acknowledged within 48 hours. You may also raise a consumer
        complaint under the Consumer Protection Act, 2019.
      </P>
      <View style={{ height: 8 }} />
    </ScrollView>
  );
}
