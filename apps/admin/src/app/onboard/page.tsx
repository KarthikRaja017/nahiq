"use client";
export const dynamic = "force-dynamic";
import OnboardRestaurantForm from "@/components/OnboardRestaurantForm";

export default function OnboardPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-extrabold">Onboard a restaurant</h1>
      <p className="text-sm text-muted">POST /restaurants — Super Admin and Key Account Manager only (a City Manager gets 403). A KAM-onboarded restaurant is auto-mapped to that KAM. It still needs verification by a Super Admin, or the City Manager of its city, before it goes live.</p>
      <OnboardRestaurantForm />
    </div>
  );
}
