import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../src/components/typography";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "../src/lib/api";
import { isLoggedInNow } from "../src/store/auth";
import { C, PrimaryButton, styles } from "../src/components/ui";

const CATEGORIES = ["order", "payment", "pickup", "account", "other"] as const;

function Faq(props: { q: string; a: string }) {
  return (
    <View style={[styles.card, { marginBottom: 12 }]}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{props.q}</Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, lineHeight: 20, marginTop: 6 }}>{props.a}</Text>
    </View>
  );
}

export default function Help() {
  const loggedIn = isLoggedInNow();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("order");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ["support-tickets", "mine"],
    queryFn: () => api.listMyTickets(),
    enabled: loggedIn,
  });
  const tickets = ticketsQuery.data ?? [];

  const sendTicket = async () => {
    if (!subject.trim() || !message.trim()) { setError("Subject and message are both needed."); return; }
    setSending(true);
    setError(null);
    try {
      await api.createSupportTicket({ subject: subject.trim(), message: message.trim(), category });
      setSubject(""); setMessage(""); setSent(true);
      void ticketsQuery.refetch();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Help & support</Text>
      <Text style={[styles.subtitle, { marginTop: 6, marginBottom: 18 }]}>
        Answers to common questions. For anything else, raise a ticket below — a human replies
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

      <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Raise a support ticket</Text>
      {!loggedIn ? (
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 8 }}>
          Log in to raise a ticket — your tickets and their status are tied to your account.
        </Text>
      ) : (
        <>
          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Category</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CATEGORIES.map((c) => (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: category === c ? C.primaryPurple : C.border,
                  backgroundColor: category === c ? C.lavender : "#FFFFFF",
                }}
              >
                <Text style={{ fontWeight: "600", color: C.text, fontSize: 13 }}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Subject</Text>
          <TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder="What went wrong?" placeholderTextColor={C.textSecondary} />
          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Message</Text>
          <TextInput
            style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
            value={message}
            onChangeText={setMessage}
            placeholder="Describe the problem — order number helps."
            placeholderTextColor={C.textSecondary}
            multiline
          />
          {error ? <Text style={[styles.fieldError, { marginTop: 8 }]}>{error}</Text> : null}
          {sent ? <Text style={{ fontSize: 13, color: C.success, fontWeight: "700", marginTop: 8 }}>Ticket raised — we reply within one business day.</Text> : null}
          <PrimaryButton label={sending ? "Sending…" : "Send ticket"} onPress={() => void sendTicket()} loading={sending} style={{ marginTop: 14 }} />
        </>
      )}

      {tickets.length > 0 ? (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Your tickets</Text>
          {tickets.map((t) => (
            <View key={t.id} style={[styles.card, { marginTop: 10 }]}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: C.text, flex: 1 }}>{t.subject}</Text>
                <Text style={{ fontSize: 12, fontWeight: "700", color: C.textSecondary }}>{t.status}</Text>
              </View>
              <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>{t.message}</Text>
            </View>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}
