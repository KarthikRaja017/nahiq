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

export default function Terms() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Terms of service</Text>
      <Text style={{ fontSize: 13, fontWeight: "700", color: C.danger, marginTop: 8 }}>
        Draft — have reviewed by Indian legal counsel before public launch.
      </Text>
      <P>
        These Customer Terms (version 1.0) govern your use of NahiQ, a pickup-first restaurant discovery and
        advance-ordering platform in India. By creating an account or placing an order, you accept them.
      </P>

      <H>1. What NahiQ is</H>
      <P>
        NahiQ is a technology facilitator, not a restaurant, food seller or delivery service. Restaurants on
        NahiQ are independent businesses: they prepare and sell the food, and NahiQ provides discovery,
        advance ordering, pickup-slot reservation and payment facilitation. NahiQ does not cook, pack, store
        or deliver food.
      </P>

      <H>2. Food quality, allergens and FSSAI</H>
      <P>
        The restaurant alone is responsible for the quality, safety, freshness and preparation of its food,
        for accurate allergen and dietary information (veg / non-veg / vegan / Jain) on every menu item, and
        for holding a valid FSSAI licence. If you have an allergy, confirm directly with the restaurant
        before ordering. Restaurants whose FSSAI licence expires are automatically suspended and hidden until
        a valid licence is verified.
      </P>

      <H>3. Pricing — ₹0 platform fee, 0% commission</H>
      <P>
        NahiQ charges no platform fee and no per-order commission. You pay the restaurant&apos;s menu price
        plus GST (currently 5% on food orders). The final total is computed by the NahiQ server at order time
        and shown before you pay. Prices are in Indian rupees (INR).
      </P>

      <H>4. Payment</H>
      <P>
        Online payments go through a licensed payment gateway (Razorpay or Cashfree) on the
        restaurant&apos;s behalf. You authorise the gateway to charge your chosen method (UPI, card or net
        banking) for the order total. NahiQ never stores your card number, UPI PIN or bank credentials. If
        the restaurant rejects your order, no payment is collected, or any amount already collected is
        refunded.
      </P>

      <H>5. Pickup slots</H>
      <P>
        Your order reserves a pickup slot (a date and time window) with limited capacity, on a first-come
        basis. A fully booked slot cannot be selected. If the restaurant rejects the order, the slot is
        released. Arrive during your slot — the kitchen prepares your food for that window.
      </P>

      <H>6. Handover — OTP / QR, late arrival and no-show</H>
      <P>
        Show your pickup OTP or QR code at the counter; the restaurant verifies it before handing over your
        order, so food goes to the right person. Do not share your OTP with anyone except the restaurant
        counter at pickup.
      </P>
      <P>
        Late arrival: the restaurant holds your food for a reasonable period (ordinarily up to 30 minutes
        after the slot ends, while it remains safe to serve) and hands it over on OTP verification. No-show:
        if you do not collect within the holding period and do not contact the restaurant, the order is
        forfeited — the food may be disposed of for safety reasons and no refund is payable, because it was
        prepared for you and cannot be resold.
      </P>

      <H>7. Cancellation and refunds</H>
      <P>
        Cancellation is free until the restaurant accepts your order, with a full refund of any payment
        made. After acceptance, cancellation is at the restaurant&apos;s discretion. If the restaurant
        rejects your order, you get a full refund. Refunds go through the original payment gateway to the
        original payment method within 5–7 business days. See the Refund &amp; Cancellation Policy
        (Profile → Refund &amp; cancellation policy) for full details.
      </P>

      <H>8. Order service levels</H>
      <P>
        Restaurants must accept or reject orders promptly (within the acceptance timeout shown in the app),
        give accurate preparation times, and honour reserved pickup slots. Repeated failures can lead to a
        warning, reduced visibility or suspension.
      </P>

      <H>9. Your account and prohibited conduct</H>
      <P>
        Keep your login and OTP private and use NahiQ only for lawful personal ordering. Fake or bulk orders
        with no intent to collect, refund or OTP abuse, harassing restaurant staff, misusing another
        person&apos;s payment method, or interfering with the platform are prohibited. NahiQ may suspend or
        close an account that breaches these Terms, after notice where practicable.
      </P>

      <H>10. Grievances</H>
      <P>
        Contact support in the app first. NahiQ&apos;s Grievance Officer (IT Rules, 2021 / Consumer
        Protection (E-Commerce) Rules, 2020): [TO BE FILLED — name, email, postal address, working hours].
        Grievances are acknowledged within 48 hours and resolved within one month where possible. You may
        also complain under the Consumer Protection Act, 2019.
      </P>

      <H>11. Intellectual property and liability</H>
      <P>
        The NahiQ name, logo, app and content belong to NahiQ (or its licensors); restaurant names, menus
        and images belong to the restaurants. The platform is provided &ldquo;as is&rdquo;; to the maximum
        extent permitted by Indian law, NahiQ&apos;s total liability for any claim is limited to the amount
        you paid for the order in question, and NahiQ is not liable for indirect loss. Nothing here limits
        liability that cannot be limited under Indian law, or your statutory consumer rights.
      </P>

      <H>12. Changes, governing law and jurisdiction</H>
      <P>
        NahiQ may update these Terms; material changes are notified in the app and apply from their
        effective date. These Terms are governed by the laws of India, and the courts at Chennai, Tamil Nadu
        have jurisdiction, subject to your statutory right to complain where you reside.
      </P>
      <View style={{ height: 8 }} />
    </ScrollView>
  );
}
