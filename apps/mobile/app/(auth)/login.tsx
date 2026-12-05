import React, { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { api, errorMessage } from "../../src/lib/api";
import { useAuth } from "../../src/store/auth";
import { C, PrimaryButton, styles } from "../../src/components/ui";

const schema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});
type Form = z.infer<typeof schema>;

export default function Login() {
  const router = useRouter();
  const signIn = useAuth((s) => s.signIn);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: Form) => {
    setError(null);
    try {
      const res = await api.login(values.email, values.password);
      await signIn(res.access_token, res.user);
      router.replace("/(tabs)");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 24 }}>
      <View style={{ alignItems: "center", marginTop: 32, marginBottom: 28 }}>
        <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 180, height: 60 }} resizeMode="contain" />
      </View>
      <Text style={styles.title}>Welcome back</Text>
      <Text style={[styles.subtitle, { marginTop: 6 }]}>Log in to order ahead and track your pickups.</Text>

      <Text style={[styles.fieldLabel, { marginTop: 24 }]}>Email</Text>
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <>
            <TextInput
              style={[styles.input, fieldState.error && styles.inputError]}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="you@example.com"
              placeholderTextColor={C.textSecondary}
            />
            {fieldState.error ? <Text style={styles.fieldError}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
      <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Password</Text>
      <Controller
        control={control}
        name="password"
        render={({ field, fieldState }) => (
          <>
            <TextInput
              style={[styles.input, fieldState.error && styles.inputError]}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              secureTextEntry
              placeholder="Your password"
              placeholderTextColor={C.textSecondary}
            />
            {fieldState.error ? <Text style={styles.fieldError}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
      {error ? (
        <Text style={[styles.fieldError, { fontSize: 13, marginTop: 12 }]}>{error}</Text>
      ) : null}
      <PrimaryButton
        label="Log in"
        onPress={() => void handleSubmit(onSubmit)()}
        loading={formState.isSubmitting}
        style={{ marginTop: 24 }}
      />
      <Link href="/(auth)/otp" asChild>
        <Pressable style={{ alignItems: "center", paddingVertical: 14 }}>
          <Text style={{ color: C.royalPurple, fontWeight: "700" }}>Log in with mobile OTP instead</Text>
        </Pressable>
      </Link>
      <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 8 }}>
        <Text style={{ color: C.textSecondary }}>New to NahiQ? </Text>
        <Link href="/(auth)/register" asChild>
          <Pressable>
            <Text style={{ color: C.royalPurple, fontWeight: "700" }}>Create an account</Text>
          </Pressable>
        </Link>
      </View>
      <Pressable onPress={() => router.replace("/(tabs)")} style={{ alignItems: "center", paddingVertical: 14 }}>
        <Text style={{ color: C.textSecondary, fontWeight: "600" }}>Continue as guest</Text>
      </Pressable>
    </ScrollView>
  );
}
