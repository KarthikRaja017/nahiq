import React, { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { C, PrimaryButton, styles } from "../../src/components/ui";

/**
 * Mobile OTP login.
 *
 * DEMO OTP — the backend returns the code in dev mode; no SMS is sent.
 * The demo code is shown on this screen only because the dev backend returns
 * it in the API response. In production the code arrives by SMS and this
 * notice + demo-code display must be removed.
 */
export default function Otp() {
  const router = useRouter();
  const signIn = useAuth((s) => s.signIn);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [step, setStep] = useState<"request" | "verify">("request");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const request = async () => {
    if (!/^\+?[0-9]{10,13}$/.test(phone.trim())) {
      setError("Enter a valid phone number.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await api.requestOtp(phone.trim());
      setDemoCode(res.demo_code ?? null);
      setStep("verify");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (code.trim().length < 4) {
      setError("Enter the OTP code.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await api.verifyOtp(phone.trim(), code.trim());
      await signIn(res.access_token, res.user);
      router.replace("/(tabs)");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 24 }}>
      <View style={{ alignItems: "center", marginTop: 32, marginBottom: 28 }}>
        <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 180, height: 60 }} resizeMode="contain" />
      </View>
      <Text style={styles.title}>Log in with OTP</Text>
      <Text style={[styles.subtitle, { marginTop: 6 }]}>
        We&apos;ll verify your mobile number. No password needed.
      </Text>

      <View
        style={{
          backgroundColor: "#FFF4E8",
          borderWidth: 1,
          borderColor: C.lightOrange,
          borderRadius: 12,
          padding: 12,
          marginTop: 20,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>
          DEMO OTP — the backend returns the code in dev mode; no SMS is sent.
        </Text>
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4, lineHeight: 18 }}>
          In production the code arrives by SMS and is never shown on screen.
        </Text>
      </View>

      {step === "request" ? (
        <>
          <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Mobile number</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+91 98765 43210"
            placeholderTextColor={C.textSecondary}
          />
          {error ? <Text style={[styles.fieldError, { fontSize: 13 }]}>{error}</Text> : null}
          <PrimaryButton label="Send OTP" onPress={() => void request()} loading={busy} style={{ marginTop: 24 }} />
        </>
      ) : (
        <>
          <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Enter OTP sent to {phone}</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            placeholder="6-digit code"
            placeholderTextColor={C.textSecondary}
            maxLength={6}
          />
          {demoCode ? (
            <View style={{ backgroundColor: C.lavender, borderRadius: 12, padding: 12, marginTop: 16 }}>
              <Text style={{ fontSize: 13, color: C.textSecondary }}>Demo code (dev only)</Text>
              <Text style={{ fontSize: 24, fontWeight: "800", color: C.primaryPurple, letterSpacing: 4, marginTop: 4 }}>
                {demoCode}
              </Text>
            </View>
          ) : (
            <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 12 }}>
              The backend did not return a demo code — check your SMS.
            </Text>
          )}
          {error ? <Text style={[styles.fieldError, { fontSize: 13 }]}>{error}</Text> : null}
          <PrimaryButton label="Verify & log in" onPress={() => void verify()} loading={busy} style={{ marginTop: 24 }} />
          <Pressable
            onPress={() => {
              setStep("request");
              setDemoCode(null);
              setCode("");
            }}
            style={{ alignItems: "center", paddingVertical: 14 }}
          >
            <Text style={{ color: C.royalPurple, fontWeight: "700" }}>Change number / resend</Text>
          </Pressable>
        </>
      )}
      <Pressable onPress={() => router.replace("/(tabs)")} style={{ alignItems: "center", paddingVertical: 14 }}>
        <Text style={{ color: C.textSecondary, fontWeight: "600" }}>Continue as guest</Text>
      </Pressable>
    </ScrollView>
  );
}
