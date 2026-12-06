import React, { useEffect, useState } from "react";
import { Alert, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Bell, ChevronRight, Clock, CreditCard, Heart, HelpCircle, LogOut, MapPin, RotateCcw, Settings, Shield, Star, Trash2, User } from "lucide-react-native";
import { useAuth } from "../../src/store/auth";
import { api, errorMessage } from "../../src/lib/api";
import type { LoyaltyAccount } from "@nahiq/api-client";
import { C, PrimaryButton, styles } from "../../src/components/ui";

function Row(props: { label: string; icon: React.ReactNode; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable
      onPress={props.onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border }}
    >
      {props.icon}
      <Text style={{ flex: 1, fontSize: 15, color: props.danger ? C.danger : C.text }}>{props.label}</Text>
      <ChevronRight size={18} color={C.textSecondary} />
    </Pressable>
  );
}

export default function Profile() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const signOut = useAuth((s) => s.signOut);
  const location = useAuth((s) => s.location);
  const [loyalty, setLoyalty] = useState<LoyaltyAccount | null>(null);

  useEffect(() => {
    if (!user) { setLoyalty(null); return; }
    let live = true;
    void api.getMyLoyalty().then((l) => { if (live) setLoyalty(l); }).catch(() => { /* loyalty is optional */ });
    return () => { live = false; };
  }, [user]);

  const handleSignOut = () => {
    Alert.alert("Log out?", "You can log back in any time.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: () => {
          void signOut().then(() => router.replace("/(auth)/login"));
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 56, paddingBottom: 32 }}>
      <View style={{ alignItems: "center", marginBottom: 8 }}>
        <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 140, height: 47 }} resizeMode="contain" />
      </View>
      <View style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 16, marginTop: 16 }}>
        {user ? (
          <>
            <Text style={{ fontSize: 18, fontWeight: "800", color: C.text }}>{user.full_name ?? "NahiQ customer"}</Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>{user.email}</Text>
            {user.phone ? <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 2 }}>{user.phone}</Text> : null}
          </>
        ) : (
          <>
            <Text style={{ fontSize: 18, fontWeight: "800", color: C.text }}>Guest</Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>
              Log in to track orders, save favourites and reorder.
            </Text>
            <PrimaryButton label="Log in / Sign up" onPress={() => router.push("/(auth)/login")} style={{ marginTop: 14 }} />
          </>
        )}
        <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 10 }}>
          Location: {location.area ?? location.city}
        </Text>
      </View>

      {user && loyalty ? (
        <View style={{ backgroundColor: C.lavender, borderRadius: 16, padding: 16, marginTop: 16 }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: C.text }}>Loyalty — {loyalty.tier}</Text>
          <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>
            {loyalty.points_balance} points · {loyalty.lifetime_earned} earned all time
          </Text>
          <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 4 }}>
            1 point per ₹{loyalty.earn_paise_per_point / 100} spent · 1 point = ₹{loyalty.point_value_paise / 100} at checkout.
            {loyalty.tier === "Gold" ? " Gold perk: a birthday-month coupon is sent automatically." : ""}
            {loyalty.tier === "Platinum" ? " Platinum perk: a birthday-month coupon is sent automatically." : ""}
          </Text>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Your stuff</Text>
      <Row label="My Orders" icon={<Clock size={20} color={C.primaryPurple} />} onPress={() => router.push("/(tabs)/orders")} />
      <Row label="Favourites" icon={<Heart size={20} color={C.primaryPurple} />} onPress={() => router.push("/favourites")} />
      <Row label="Reorder" icon={<RotateCcw size={20} color={C.primaryPurple} />} onPress={() => router.push("/(tabs)/orders")} />
      <Row label="Ratings & Reviews" icon={<Star size={20} color={C.primaryPurple} />} onPress={() => router.push("/(tabs)/orders")} />
      <Row label="Notifications" icon={<Bell size={20} color={C.primaryPurple} />} onPress={() => router.push("/notifications")} />
      <Row label="Payment History" icon={<CreditCard size={20} color={C.primaryPurple} />} onPress={() => router.push("/payment-history")} />

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Profile & settings</Text>
      <Row label="My Profile" icon={<User size={20} color={C.primaryPurple} />} onPress={() => router.push("/my-profile")} />
      <Row label="Saved locations" icon={<MapPin size={20} color={C.primaryPurple} />} onPress={() => router.push("/saved-locations")} />
      <Row label="Notification preferences" icon={<Bell size={20} color={C.primaryPurple} />} onPress={() => router.push("/notifications")} />
      <Row label="Account Settings" icon={<Settings size={20} color={C.primaryPurple} />} onPress={() => router.push("/account-settings")} />

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Support & legal</Text>
      <Row label="Help & support" icon={<HelpCircle size={20} color={C.primaryPurple} />} onPress={() => router.push("/help")} />
      <Row label="Privacy policy" icon={<Shield size={20} color={C.primaryPurple} />} onPress={() => router.push("/privacy")} />
      <Row label="Terms of service" icon={<Shield size={20} color={C.primaryPurple} />} onPress={() => router.push("/terms")} />
      <Row label="Refund & cancellation policy" icon={<Shield size={20} color={C.primaryPurple} />} onPress={() => router.push("/refund-policy")} />

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Account</Text>
      {user ? (
        <>
          <Row label="Log out" icon={<LogOut size={20} color={C.danger} />} onPress={handleSignOut} danger />
          <Row label="Request account deletion" icon={<Trash2 size={20} color={C.danger} />} onPress={() => router.push("/delete-account")} danger />
        </>
      ) : null}
      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 24, textAlign: "center" }}>
        NahiQ v0.1.0 — Skip the Queue. Live More.
      </Text>
    </ScrollView>
  );
}
