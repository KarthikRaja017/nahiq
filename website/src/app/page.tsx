import type { Metadata } from "next";
import Hero from "@/components/sections/home/Hero";
import SignupSection from "@/components/sections/home/SignupSection";
import Benefits from "@/components/sections/home/Benefits";
import HowItWorks from "@/components/sections/home/HowItWorks";
import AppPreview from "@/components/sections/home/AppPreview";
import Cuisines from "@/components/sections/home/Cuisines";
import Story from "@/components/sections/home/Story";
import FinalCta from "@/components/sections/home/FinalCta";

export const metadata: Metadata = {
  title: "NahiQ — Skip the Queue. Live More.",
  description:
    "Discover restaurants, place your order in advance, and enjoy your favourite food without wasting time waiting. NahiQ is launching soon in India.",
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <SignupSection />
      <Benefits />
      <HowItWorks />
      <AppPreview />
      <Cuisines />
      <Story />
      <FinalCta />
    </>
  );
}
