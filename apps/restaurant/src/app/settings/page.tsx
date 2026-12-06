"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, type ScopedRestaurant } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { Button, Card, Empty, ErrorBox, Spinner } from "@/components/ui";
import FssaiRenewalForm from "@/components/FssaiRenewalForm";

export default function SettingsPage() {
  const [rid, setRid] = useState("");
  const [restaurant, setRestaurant] = useState<ScopedRestaurant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      let id = restaurantId();
      if (!id) {
        try { id = String((await authedApi().getMyScope()).my_restaurants?.[0]?.id ?? ""); } catch { /* ignore */ }
      }
      if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
      setRid(id);
      try {
        const r = await authedApi().getRestaurant(id);
        setRestaurant(r as unknown as ScopedRestaurant);
      } catch (e) { setError(errMsg(e)); }
      setLoading(false);
    }
    void load();
  }, []);

  if (loading) return <Spinner />;
  if (!restaurant) return <Empty title="No restaurant selected" hint="Open the dashboard first so your restaurant is picked." />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Settings</h1>
      {error && <ErrorBox message={error} onRetry={() => location.reload()} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Restaurant profile</h2>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Name</dt><dd className="font-bold">{restaurant.name}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">City / Area</dt><dd>{[restaurant.city, restaurant.area].filter(Boolean).join(" · ") || "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Cuisines</dt><dd>{restaurant.cuisine_type ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Phone</dt><dd>{restaurant.phone ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Email</dt><dd>{restaurant.email ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">FSSAI licence</dt><dd>{restaurant.fssai_license_number ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">FSSAI valid until</dt><dd>{restaurant.fssai_valid_until ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">GSTIN</dt><dd>{restaurant.gstin ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Verification</dt><dd className="font-bold">{restaurant.verification_status}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-muted">Profile edits (name, address, cuisines) are made through onboarding / support — the portal edits hours, capacity, menu and offers instead.</p>
      </Card>
      <FssaiRenewalForm restaurantId={rid} currentExpiry={restaurant.fssai_valid_until ?? undefined} />
      <Card className="p-4">
        <h2 className="font-extrabold">Quick links</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.location.assign("/availability")}>Availability &amp; hours</Button>
          <Button variant="outline" onClick={() => window.location.assign("/kitchen")}>Kitchen &amp; Pickup</Button>
          <Button variant="outline" onClick={() => window.location.assign("/staff")}>Staff</Button>
          <Button variant="outline" onClick={() => window.location.assign("/subscription")}>Subscription</Button>
        </div>
      </Card>
    </div>
  );
}
