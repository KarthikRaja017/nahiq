"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, roleLabel, type AdminOverview } from "@/lib/api";
import { inr } from "@/lib/format";
import { Card, ErrorBox, Spinner, Stat } from "@/components/ui";

export default function OverviewPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  useEffect(() => {
    authedApi().adminOverview().then(setData).catch(e => setError(errMsg(e))).finally(() => setLoading(false));
  }, []);
  if (loading) return <Spinner />;
  const scope = data?.scope;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Platform overview</h1>
      {scope && <p className="rounded-xl bg-lavender px-3 py-2 text-sm text-muted">Signed in as <b>{roleLabel(scope.role)}</b>{scope.city_name ? ` · ${scope.city_name}` : ""}{scope.unrestricted ? " · platform-wide" : scope.restaurant_ids ? ` · ${scope.restaurant_ids.length} restaurant(s) in scope` : ""}. Counts below are scoped to you by GET /admin/overview.</p>}
      {error && <ErrorBox message={error} />}
      {data ? (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="Restaurants in scope" value={String(data.restaurants)} />
          <Stat label="Pending verifications" value={String(data.pending_restaurants)} />
          <Stat label="Orders in scope" value={String(data.orders)} />
          <Stat label="Revenue (paid orders)" value={inr(data.revenue_paise)} />
          {data.users !== null && <Stat label="Total users" value={String(data.users)} sub="Super Admin only" />}
        </div>
        <Card className="p-4"><h2 className="font-extrabold">Raw overview payload</h2><pre className="mt-2 overflow-x-auto rounded-xl bg-lavender p-3 text-xs">{JSON.stringify(data, null, 2)}</pre>
          <p className="mt-2 text-xs text-muted">GET /admin/overview returns scope, users (Super Admin only, otherwise null), restaurants, pending_restaurants, orders and revenue_paise.</p></Card>
      </>) : !error && <p className="text-sm text-muted">No overview data returned.</p>}
    </div>
  );
}
