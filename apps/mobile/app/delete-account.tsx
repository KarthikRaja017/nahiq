import React, { useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Text, TextInput } from "../src/components/typography";
import { useRouter } from "expo-router";
import { api, errorMessage } from "../src/lib/api";
import { useAuth } from "../src/store/auth";
import { C, PrimaryButton, styles } from "../src/components/ui";

/**
 * Account deletion (DELETE /customers/me): the server soft-deletes the
 * account and anonymises the profile immediately. This is permanent —
 * the screen says so, and the user is signed out afterwards.
 */
export default function DeleteAccount() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const signOut = useAuth((s) => s.signOut);
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api.deleteMyAccount();
      await signOut();
      setSubmitted(true);
    } catch (err) {
      Alert.alert("Could not delete account", errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (submitted) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={{ fontSize: 18, fontWeight: "800", color: C.text, textAlign: "center" }}>
          Your account has been deleted
        </Text>
        <Text style={{ fontSize: 14, color: C.textSecondary, textAlign: "center", marginTop: 10, lineHeight: 20 }}>
          Your profile has been anonymised and you have been signed out.
          Past orders are kept only as anonymised financial records.
        </Text>
        <PrimaryButton label="Back to home" onPress={() => router.replace("/(tabs)")} style={{ marginTop: 20 }} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={styles.title}>Delete your account</Text>
      <Text style={[styles.subtitle, { marginTop: 8, lineHeight: 22 }]}>
        This permanently deletes your NahiQ account ({user?.email ?? "your email"}) and anonymises
        your profile. It takes effect immediately — there is no admin review step.
      </Text>
      <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Reason (optional)</Text>
      <TextInput
        style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
        value={reason}
        onChangeText={setReason}
        placeholder="Tell us why, if you'd like…"
        placeholderTextColor={C.textSecondary}
        multiline
      />
      <PrimaryButton
        label={busy ? "Deleting…" : "Delete my account"}
        onPress={() => void submit()}
        loading={busy}
        disabled={busy}
        style={{ marginTop: 20, backgroundColor: C.danger }}
      />
      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 12, lineHeight: 18 }}>
        Deletion is handled by DELETE /customers/me on the server. If the server cannot be
        reached, the request is not recorded anywhere — try again when you are online.
      </Text>
    </ScrollView>
  );
}
