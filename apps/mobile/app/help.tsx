import React from "react";
import { ScrollView, Text, View } from "react-native";
import { C, styles } from "../src/components/ui";

function Faq(props: { q: string; a: string }) {
  return (
    <View style={[styles.card, { marginBottom: 12 }]}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{props.q}</Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, lineHeight: 20, marginTop: 6 }}>{props.a}</Text>
    </View>
  );
}

export default function Help() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Help & support</Text>
      <Text style={[styles.subtitle, { marginTop: 6, marginBottom: 18 }]}>
        Answers to common questions. For anything else, write to support@nahiq.example — a human replies
        within one business day.
      </Text>
      <Faq
        q="How does pickup work?"
        a="Order in advance, choose a pickup slot, and collect your food at the restaurant. Show your pickup OTP or QR code at the counter — the restaurant verifies it before handing over your order."
      />
      <Faq
        q="Can I cancel my order?"
        a="Yes, free of charge until the restaurant accepts your order. After acceptance, cancellation is at the restaurant's discretion and any refund follows the payment status on your order. Full details are in the Refund & Cancellation Policy (Profile → Refund & cancellation policy): refunds go to your original payment method within 5–7 business days."
      />
      <Faq
        q="What if I don't collect my order?"
        a="The restaurant holds your food for up to 30 minutes after your pickup slot ends. After that the order is forfeited and no refund is payable, because the food was prepared for you and cannot be resold."
      />
      <Faq
        q="How do I pay?"
        a="Pay online while ordering, or pay at the restaurant where the restaurant supports it. Online payment in this build is simulated for local development — no real money moves."
      />
      <Faq
        q="My OTP didn't arrive"
        a="In this development build no SMS is sent — the demo OTP is shown on the OTP screen. In production the code arrives by SMS."
      />
      <Faq
        q="The app says it can't reach the server"
        a="The app needs the NahiQ backend running. In development, start it on port 8000 and set EXPO_PUBLIC_API_URL to the backend's address."
      />
    </ScrollView>
  );
}
