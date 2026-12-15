import React, { useMemo, useRef } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { Text } from "./typography";
import { C } from "./ui";
import type { PaymentCheckout } from "@nahiq/api-client";

/**
 * Razorpay Checkout inside a WebView (Checkout.js).
 *
 * Why not react-native-razorpay? That is a native module — it does not
 * run in Expo Go and needs a custom dev build / EAS build. Checkout.js
 * in a WebView works in Expo Go today and supports UPI collect, cards,
 * netbanking and wallets. Limitation: UPI *intent* deep-links (tap to
 * open GPay/PhonePe) are best-effort from a WebView — we hand upi://
 * URLs to the OS via Linking, but some Android WebViews block them;
 * UPI ID (collect) entry always works. When the app moves to a dev
 * build, swapping this component for the native SDK needs no backend
 * change: the same order/verify contract applies.
 *
 * The result of this component is NEVER trusted on its own — the caller
 * sends razorpay_payment_id + signature to POST /payments/verify, and
 * the signed webhook is the backstop.
 */
export interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface Props {
  checkout: PaymentCheckout | null;
  onSuccess: (result: RazorpaySuccess) => void;
  onFailure: (message: string) => void;
  onCancel: () => void;
}

function checkoutHtml(checkout: PaymentCheckout): string {
  const options = {
    key: checkout.key_id,
    amount: checkout.amount_paise,
    currency: checkout.currency || "INR",
    name: checkout.name || "NahiQ",
    description: checkout.description || "NahiQ pickup order",
    order_id: checkout.razorpay_order_id,
    prefill: checkout.prefill ?? {},
    theme: { color: "#351078" },
  };
  // JSON-embedded options; handler/modal callbacks post back to RN.
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>body{font-family:sans-serif;background:#F3EEFF;color:#21133F;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}p{font-size:15px;font-weight:600}</style>
</head><body><p>Opening secure Razorpay checkout…</p>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
  function post(obj){ window.ReactNativeWebView.postMessage(JSON.stringify(obj)); }
  var options = ${JSON.stringify(options)};
  options.handler = function (response) {
    post({ type: "success",
           razorpay_order_id: response.razorpay_order_id,
           razorpay_payment_id: response.razorpay_payment_id,
           razorpay_signature: response.razorpay_signature });
  };
  options.modal = { ondismiss: function () { post({ type: "cancel" }); } };
  try {
    var rzp = new Razorpay(options);
    rzp.on("payment.failed", function (response) {
      post({ type: "failure",
             message: (response.error && response.error.description) || "Payment failed" });
    });
    rzp.open();
  } catch (e) {
    post({ type: "failure", message: "Could not open Razorpay checkout. Check your connection and try again." });
  }
</script></body></html>`;
}

export default function RazorpayCheckout({ checkout, onSuccess, onFailure, onCancel }: Props) {
  const settled = useRef(false);
  const html = useMemo(() => (checkout ? checkoutHtml(checkout) : ""), [checkout]);

  if (!checkout) return null;

  const finish = (fn: () => void) => {
    if (settled.current) return;
    settled.current = true;
    fn();
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let data: { type?: string; message?: string } & Partial<RazorpaySuccess>;
    try {
      data = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (data.type === "success" && data.razorpay_payment_id && data.razorpay_signature) {
      finish(() =>
        onSuccess({
          razorpay_order_id: data.razorpay_order_id ?? checkout.razorpay_order_id ?? "",
          razorpay_payment_id: data.razorpay_payment_id!,
          razorpay_signature: data.razorpay_signature!,
        }),
      );
    } else if (data.type === "failure") {
      finish(() => onFailure(data.message || "Payment failed. Please try again."));
    } else if (data.type === "cancel") {
      finish(onCancel);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => finish(onCancel)}>
      <View style={styles.header}>
        <Text style={styles.title}>Pay securely with Razorpay</Text>
        <Pressable onPress={() => finish(onCancel)} accessibilityLabel="Cancel payment">
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
      </View>
      <WebView
        source={{ html, baseUrl: "https://checkout.razorpay.com" }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={["*"]}
        startInLoadingState
        renderLoading={() => (
          <View style={styles.loading}>
            <ActivityIndicator color={C.primaryPurple} size="large" />
            <Text style={styles.loadingText}>Loading payment options…</Text>
          </View>
        )}
        onShouldStartLoadWithRequest={(request) => {
          const url = request.url;
          if (/^(https?|about|data|blob):/.test(url)) return true;
          // UPI intent / wallet app deep-links: hand to the OS.
          Linking.openURL(url).catch(() => undefined);
          return false;
        }}
        onError={() =>
          finish(() => onFailure("Could not load Razorpay checkout. Check your connection and try again."))
        }
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  title: { fontSize: 16, fontWeight: "800", color: C.text },
  cancel: { fontSize: 14, fontWeight: "800", color: C.primaryPurple },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.lavender },
  loadingText: { marginTop: 10, fontSize: 14, fontWeight: "600", color: C.textSecondary },
});
