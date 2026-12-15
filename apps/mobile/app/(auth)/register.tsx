import React, { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { Link, useRouter } from "expo-router";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { C, PrimaryButton, styles } from "../../src/components/ui";

const schema = z.object({
  full_name: z.string().min(2, "Please enter your name"),
  email: z.string().email("Enter a valid email address"),
  phone: z.string().regex(/^\+?[0-9]{10,13}$/, "Enter a valid phone number"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});
type Form = z.infer<typeof schema>;

export default function Register() {
  const router = useRouter();
  const signIn = useAuth((s) => s.signIn);
  const [error, setError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const { control, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", email: "", phone: "", password: "" },
  });

  const onSubmit = async (values: Form) => {
    setError(null);
    // Phase 3 — the backend requires terms_accepted=true on registration.
    if (!termsAccepted) {
      setError("Please read and accept the Terms of Service to create an account.");
      return;
    }
    try {
      const res = await api.register({ ...values, terms_accepted: true });
      await signIn(res.access_token, res.user);
      router.replace("/(tabs)");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const field = (
    name: keyof Form,
    label: string,
    placeholder: string,
    extra?: { keyboardType?: "email-address" | "phone-pad"; secureTextEntry?: boolean; autoCapitalize?: "none" | "words" },
  ) => (
    <>
      <Text style={[styles.fieldLabel, { marginTop: 16 }]}>{label}</Text>
      <Controller
        control={control}
        name={name}
        render={({ field: f, fieldState }) => (
          <>
            <TextInput
              style={[styles.input, fieldState.error && styles.inputError]}
              value={f.value}
              onChangeText={f.onChange}
              onBlur={f.onBlur}
              keyboardType={extra?.keyboardType}
              secureTextEntry={extra?.secureTextEntry}
              autoCapitalize={extra?.autoCapitalize ?? "none"}
              placeholder={placeholder}
              placeholderTextColor={C.textSecondary}
            />
            {fieldState.error ? <Text style={styles.fieldError}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
    </>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 24 }}>
      <View style={{ alignItems: "center", marginTop: 32, marginBottom: 28 }}>
        <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 180, height: 60 }} resizeMode="contain" />
      </View>
      <Text style={styles.title}>Create your account</Text>
      <Text style={[styles.subtitle, { marginTop: 6 }]}>Order ahead, save favourites and track pickups.</Text>
      {field("full_name", "Full name", "Your name", { autoCapitalize: "words" })}
      {field("email", "Email", "you@example.com", { keyboardType: "email-address" })}
      {field("phone", "Phone", "+91 98765 43210", { keyboardType: "phone-pad" })}
      {field("password", "Password", "At least 8 characters", { secureTextEntry: true })}
      <Pressable
        onPress={() => setTermsAccepted((v) => !v)}
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 20 }}
      >
        <View
          style={{
            width: 22, height: 22, borderRadius: 6, marginTop: 1,
            borderWidth: 2, borderColor: termsAccepted ? C.primaryPurple : C.border,
            backgroundColor: termsAccepted ? C.primaryPurple : "transparent",
            alignItems: "center", justifyContent: "center",
          }}
        >
          {termsAccepted ? <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>✓</Text> : null}
        </View>
        <Text style={{ flex: 1, fontSize: 14, color: C.text, lineHeight: 20 }}>
          I accept the NahiQ{" "}
          <Text style={{ color: C.royalPurple, fontWeight: "700" }} onPress={() => router.push("/terms")}>
            Terms of Service
          </Text>{" "}
          and{" "}
          <Text style={{ color: C.royalPurple, fontWeight: "700" }} onPress={() => router.push("/privacy")}>
            Privacy Policy
          </Text>{" "}
          (version 1.0). I understand NahiQ is pickup-only, orders are collected in my chosen slot, and uncollected orders are forfeited without refund.
        </Text>
      </Pressable>
      {error ? <Text style={[styles.fieldError, { fontSize: 13, marginTop: 12 }]}>{error}</Text> : null}
      <PrimaryButton
        label="Create account"
        onPress={() => void handleSubmit(onSubmit)()}
        loading={formState.isSubmitting}
        style={{ marginTop: 24 }}
      />
      <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 16 }}>
        <Text style={{ color: C.textSecondary }}>Already have an account? </Text>
        <Link href="/(auth)/login" asChild>
          <Pressable>
            <Text style={{ color: C.royalPurple, fontWeight: "700" }}>Log in</Text>
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}
