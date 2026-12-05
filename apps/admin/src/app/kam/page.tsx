"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, getStoredUser, type AnalyticsOverview, type ScopedRestaurant } from "@/lib/api";
import { inr } from "@/lib/format";
import { Card, Empty, ErrorBox, Spinner, Stat, Table } from "@/components/ui";
import OnboardRestaurantForm from "@/components/OnboardRestaurantForm";

export default function KamPage() {
  const [mine, setMine] = useState<ScopedRestaurant[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const isSuperAdmin = getStoredUser()?.role === "super_admin";
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [m, a] = await Promise.all([authedApi().myRestaurants(), authedApi().analyticsOverview()]);
      setMine(m); setAnalytics(a); setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (loading) return <Spinner />;
  const rows = analytics?.restaurants ?? [];
  const rowFor = (id: number) => rows.find(r => r.restaurant_id === id);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">KAM dashboard</h1>
        <p className="text-sm text-muted">
          {isSuperAdmin
            ? "Super Admin view of the KAM dashboard — your scope is platform-wide, so this shows every restaurant. A KAM here sees only the restaurants mapped to them."
            : "Your mapped restaurants, with analytics from GET /analytics/overview. Onboard a new restaurant below — it is auto-mapped to you and queued for verification (you cannot verify it yourself)."}
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {analytics && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="Mapped restaurants" value={String(mine.length)} />
          <Stat label="Total orders" value={String(analytics.total_orders)} />
          <Stat label="Total revenue (paid)" value={inr(analytics.total_revenue_paise)} />
        </div>
      )}
      {mine.length ? (
        <Card className="p-2"><Table head={["Restaurant", "City", "Cuisine", "Verified", "Orders", "Revenue"]}>
          {mine.map(r => {
            const row = rowFor(r.id);
            return (
              <tr key={r.id} className="border-b border-line">
                <td className="px-3 py-2 font-semibold">{r.name}</td>
                <td className="px-3 py-2">{r.city}</td>
                <td className="px-3 py-2">{r.cuisine_type ?? "—"}</td>
                <td className="px-3 py-2">{r.is_verified ? "Yes" : "Pending"}</td>
                <td className="px-3 py-2">{row ? row.total_orders : "—"}</td>
                <td className="px-3 py-2">{row ? inr(row.revenue_paise) : "—"}</td>
              </tr>);
          })}
        </Table></Card>
      ) : !error && <Empty title="No restaurants mapped to you yet" hint="Ask a Super Admin to map restaurants to your account on /staff, or onboard one below — it maps to you automatically." />}
      <div>
        <h2 className="mb-3 text-lg font-extrabold">Onboard a restaurant</h2>
        <OnboardRestaurantForm />
      </div>
    </div>
  );
}
