import React, { useEffect, useState } from "react";
import { Alert, Image, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Award,
  Bell,
  ChevronRight,
  Clock,
  CreditCard,
  Heart,
  HelpCircle,
  LogOut,
  MapPin,
  RotateCcw,
  Settings,
  Shield,
  Star,
  Trash2,
  User,
} from "lucide-react-native";
import { useAuth } from "../../src/store/auth";
import { api } from "../../src/lib/api";
import type { LoyaltyAccount } from "@nahiq/api-client";
import { C, PrimaryButton, cardShadow, styles } from "../../src/components/ui";

function Row(props: { label: string; icon: React.ReactNode; onPress: () => void; danger?: boolean; last?: boolean }) {
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 14,
        paddingHorizontal: 14,
        borderBottomWidth: props.last ? 0 : 1,
        borderBottomColor: C.border,
        backgroundColor: pressed ? C.lavender : "transparent",
      })}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          backgroundColor: props.danger ? "#FEE2E2" : C.lavender,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {props.icon}
      </View>
      <Text style={{ flex: 1, fontSize: 15, fontWeight: "600", color: props.danger ? C.danger : C.text }}>{props.label}</Text>
      <ChevronRight size={18} color={C.textSecondary} />
    </Pressable>
  );
}

export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuth((s) => s.user);
  const signOut = useAuth((s) => s.signOut);
  const location = useAuth((s) => s.location);
  const [loyalty, setLoyalty] = useState<LoyaltyAccount | null>(null);

  useEffect(() => {
    if (!user) {
      setLoyalty(null);
      return;
    }
    let live = true;
    void api
      .getMyLoyalty()
      .then((l) => {
        if (live) setLoyalty(l);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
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

  const initial = (user?.full_name || user?.email || "G").slice(0, 1).toUpperCase();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: Math.max(insets.top, 16) + 8, paddingBottom: 36 }}
    >
      <View style={{ alignItems: "center", marginBottom: 12 }}>
        <Image source={require("../../assets/nahiq-logo.png")} style={{ width: 130, height: 42 }} resizeMode="contain" />
      </View>

      <View style={[styles.card, { padding: 18 }]}>
        {user ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: C.primaryPurple,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 20, fontWeight: "800" }}>{initial}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontWeight: "800", color: C.text }}>{user.full_name ?? "NahiQ customer"}</Text>
              <Text style={{ fontSize: 13.5, color: C.textSecondary, marginTop: 2 }}>{user.email}</Text>
              {user.phone ? <Text style={{ fontSize: 13, color: C.textSecondary, marginTop: 1 }}>{user.phone}</Text> : null}
            </View>
          </View>
        ) : (
          <>
            <Text style={{ fontSize: 18, fontWeight: "800", color: C.text }}>Guest</Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>
              Log in to track orders, save favourites and reorder.
            </Text>
            <PrimaryButton label="Log in / Sign up" onPress={() => router.push("/(auth)/login")} style={{ marginTop: 14 }} />
          </>
        )}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            marginTop: 14,
            paddingTop: 12,
            borderTopWidth: 1,
            borderTopColor: C.border,
          }}
        >
          <MapPin size={14} color={C.orange} />
          <Text style={{ fontSize: 13, fontWeight: "600", color: C.textSecondary }}>
            Active location: <Text style={{ color: C.text, fontWeight: "700" }}>{location.area ?? location.city}</Text>
          </Text>
        </View>
      </View>

      {user && loyalty ? (
        <View
          style={{
            backgroundColor: C.primaryPurple,
            borderRadius: 18,
            padding: 18,
            marginTop: 14,
            ...cardShadow,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Award size={18} color="#FFB380" />
              <Text style={{ fontSize: 15, fontWeight: "800", color: "#FFFFFF" }}>NahiQ Loyalty · {loyalty.tier}</Text>
            </View>
            <View style={{ backgroundColor: "rgba(255,106,0,0.22)", borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: "800", color: "#FFB380" }}>{loyalty.points_balance} pts</Text>
            </View>
          </View>
          <Text style={{ fontSize: 13, color: "#E9DFFF", marginTop: 8 }}>
            {loyalty.lifetime_earned} earned all time · 1 pt per ₹{loyalty.earn_paise_per_point / 100} spent (worth ₹{loyalty.point_value_paise / 100} at checkout)
          </Text>
          {loyalty.tier === "Gold" || loyalty.tier === "Platinum" ? (
            <Text style={{ fontSize: 12, fontWeight: "700", color: "#FFB380", marginTop: 6 }}>
              {loyalty.tier} perk: automatic birthday-month bonus coupon.
            </Text>
          ) : null}
        </View>
      ) : null}

      <Text style={[styles.fieldLabel, { marginTop: 22, marginLeft: 4 }]}>Your activity</Text>
      <View style={[styles.card, { padding: 0, overflow: "hidden" }]}>
        <Row label="My Orders" icon={<Clock size={17} color={C.primaryPurple} />} onPress={() => router.push("/(tabs)/orders")} />
        <Row label="Favourites" icon={<Heart size={17} color={C.primaryPurple} />} onPress={() => router.push("/favourites")} />
        <Row label="Reorder" icon={<RotateCcw size={17} color={C.primaryPurple} />} onPress={() => router.push("/(tabs)/orders")} />
        <Row label="Ratings & Reviews" icon={<Star size={17} color={C.primaryPurple} />} onPress={() => router.push("/(tabs)/orders")} />
        <Row label="Notifications" icon={<Bell size={17} color={C.primaryPurple} />} onPress={() => router.push("/notifications")} />
        <Row label="Payment History" icon={<CreditCard size={17} color={C.primaryPurple} />} onPress={() => router.push("/payment-history")} last />
      </View>

      <Text style={[styles.fieldLabel, { marginTop: 22, marginLeft: 4 }]}>Profile & settings</Text>
      <View style={[styles.card, { padding: 0, overflow: "hidden" }]}>
        <Row label="My Profile" icon={<User size={17} color={C.primaryPurple} />} onPress={() => router.push("/my-profile")} />
        <Row label="Saved locations" icon={<MapPin size={17} color={C.primaryPurple} />} onPress={() => router.push("/saved-locations")} />
        <Row label="Notification preferences" icon={<Bell size={17} color={C.primaryPurple} />} onPress={() => router.push("/notifications")} />
        <Row label="Account Settings" icon={<Settings size={17} color={C.primaryPurple} />} onPress={() => router.push("/account-settings")} last />
      </View>

      <Text style={[styles.fieldLabel, { marginTop: 22, marginLeft: 4 }]}>Support & legal</Text>
      <View style={[styles.card, { padding: 0, overflow: "hidden" }]}>
        <Row label="Help & support" icon={<HelpCircle size={17} color={C.primaryPurple} />} onPress={() => router.push("/help")} />
        <Row label="Privacy policy" icon={<Shield size={17} color={C.primaryPurple} />} onPress={() => router.push("/privacy")} />
        <Row label="Terms of service" icon={<Shield size={17} color={C.primaryPurple} />} onPress={() => router.push("/terms")} />
        <Row label="Refund & cancellation policy" icon={<Shield size={17} color={C.primaryPurple} />} onPress={() => router.push("/refund-policy")} last />
      </View>

      {user ? (
        <>
          <Text style={[styles.fieldLabel, { marginTop: 22, marginLeft: 4 }]}>Account</Text>
          <View style={[styles.card, { padding: 0, overflow: "hidden" }]}>
            <Row label="Log out" icon={<LogOut size={17} color={C.danger} />} onPress={handleSignOut} danger />
            <Row label="Request account deletion" icon={<Trash2 size={17} color={C.danger} />} onPress={() => router.push("/delete-account")} danger last />
          </View>
        </>
      ) : null}

      <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 24, textAlign: "center", fontWeight: "600" }}>
        NahiQ v0.1.0 — Skip the Queue. Live More.
      </Text>
    </ScrollView>
  );
}
