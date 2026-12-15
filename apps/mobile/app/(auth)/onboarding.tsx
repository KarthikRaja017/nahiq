import React, { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Text } from "../../src/components/typography";
import { useRouter } from "expo-router";
import { C, PrimaryButton, styles } from "../../src/components/ui";
import { useAuth } from "../../src/store/auth";

const SLIDES = [
  {
    title: "Skip the Queue. Live More.",
    body: "Discover restaurants near you, order in advance and pick up your food without waiting in line.",
  },
  {
    title: "Order ahead, pick up on time",
    body: "Choose a pickup slot that fits your day. Your food is ready when you arrive — hot and waiting.",
  },
  {
    title: "Pay your way",
    body: "Pay online while ordering, or pay at the restaurant where the restaurant supports it. No surprises at checkout.",
  },
];

export default function Onboarding() {
  const router = useRouter();
  const setOnboarded = useAuth((s) => s.setOnboarded);
  const [slide, setSlide] = useState(0);
  const last = slide === SLIDES.length - 1;

  const finish = async () => {
    await setOnboarded();
    router.replace("/(auth)/location");
  };

  return (
    <View style={[styles.screen, { padding: 24, justifyContent: "space-between" }]}>
      <View style={{ alignItems: "center", marginTop: 48 }}>
        <Image
          source={require("../../assets/nahiq-logo.png")}
          style={{ width: 200, height: 67 }}
          resizeMode="contain"
        />
      </View>
      <View>
        <View style={{ backgroundColor: C.lavender, borderRadius: 24, padding: 28, minHeight: 220, justifyContent: "center" }}>
          <Text style={{ fontSize: 26, fontWeight: "800", color: C.text, lineHeight: 32 }}>
            {SLIDES[slide].title}
          </Text>
          <Text style={{ fontSize: 15, color: C.textSecondary, lineHeight: 22, marginTop: 12 }}>
            {SLIDES[slide].body}
          </Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 20 }}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={{
                width: i === slide ? 24 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: i === slide ? C.primaryPurple : C.border,
              }}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: 12 }}>
        <PrimaryButton
          label={last ? "Get started" : "Next"}
          onPress={() => (last ? void finish() : setSlide(slide + 1))}
        />
        {!last ? (
          <Pressable onPress={() => void finish()} style={{ alignItems: "center", paddingVertical: 8 }}>
            <Text style={{ color: C.textSecondary, fontWeight: "600" }}>Skip</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
