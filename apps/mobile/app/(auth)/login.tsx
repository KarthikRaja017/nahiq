import React, { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../src/components/typography";
import { Link, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
  const insets = useSafeAreaInsets();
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
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: Math.max(insets.top, 24) + 16, paddingBottom: 32 }}
    >
      <View style={{ alignItems: "center", marginBottom: 24 }}>
        <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 168, height: 54 }} resizeMode="contain" />
        <Text style={[styles.title, { marginTop: 18, textAlign: "center" }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { marginTop: 6, textAlign: "center" }]}>
          Log in to order ahead and skip the pickup queue.
        </Text>
      </View>

      <View style={[styles.card, { padding: 20 }]}>
        <Text style={styles.fieldLabel}>Email</Text>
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
          <View style={{ marginTop: 14, backgroundColor: "#FEF2F2", borderRadius: 12, padding: 10 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: C.danger }}>{error}</Text>
          </View>
        ) : null}

        <PrimaryButton
          label="Log in"
          onPress={() => void handleSubmit(onSubmit)()}
          loading={formState.isSubmitting}
          style={{ marginTop: 22 }}
        />

        <Link href="/(auth)/otp" asChild>
          <Pressable style={{ alignItems: "center", paddingTop: 14, paddingBottom: 4 }}>
            <Text style={{ color: C.royalPurple, fontWeight: "700", fontSize: 14 }}>Log in with mobile OTP instead</Text>
          </Pressable>
        </Link>
      </View>

      <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 22 }}>
        <Text style={{ color: C.textSecondary, fontSize: 14 }}>New to NahiQ? </Text>
        <Link href="/(auth)/register" asChild>
          <Pressable>
            <Text style={{ color: C.primaryPurple, fontWeight: "800", fontSize: 14 }}>Create an account</Text>
          </Pressable>
        </Link>
      </View>
      <Pressable onPress={() => router.replace("/(tabs)")} style={{ alignItems: "center", paddingVertical: 14 }}>
        <Text style={{ color: C.textSecondary, fontWeight: "600", fontSize: 13.5 }}>Continue as guest</Text>
      </Pressable>
    </ScrollView>
  );
}
