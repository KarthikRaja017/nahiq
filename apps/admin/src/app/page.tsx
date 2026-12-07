"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  IndianRupee,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { authedApi, errMsg, roleLabel, type AdminOverview } from "@/lib/api";
import { inr } from "@/lib/format";
import { Card, ErrorBox, Spinner, Stat } from "@/components/ui";

export default function OverviewPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    authedApi()
      .adminOverview()
      .then(setData)
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner />;
  const scope = data?.scope;

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-line/90 bg-white p-5 shadow-[0_1px_2px_rgba(33,19,63,0.04),0_8px_24px_-14px_rgba(53,16,120,0.12)] sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary">
              {scope ? roleLabel(scope.role) : "Admin"}
              {scope?.city_name ? ` · ${scope.city_name}` : ""}
            </span>
            {scope && (
              <span className="text-xs font-semibold text-muted">
                {scope.unrestricted
                  ? "Platform-wide visibility"
                  : scope.restaurant_ids
                    ? `${scope.restaurant_ids.length} restaurant(s) in scope`
                    : "City-scoped visibility"}
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">Platform overview</h1>
          <p className="mt-1 text-sm text-muted">
            Monitor partner verification, live order volume, and paid GMV across your scope.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/verification"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-royal"
          >
            <ShieldCheck size={14} /> Verification Queue <ArrowRight size={13} />
          </Link>
          <Link
            href="/analytics"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-ink transition hover:border-royal/40 hover:bg-lavender/50"
          >
            <BarChart3 size={14} /> Analytics
          </Link>
        </div>
      </div>

      {error && <ErrorBox message={error} />}

      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
            <Stat
              label="Restaurants"
              value={String(data.restaurants)}
              sub="In your scope"
              icon={<Store size={16} />}
            />
            <Stat
              label="Pending verifications"
              value={String(data.pending_restaurants)}
              sub={data.pending_restaurants > 0 ? "Needs review" : "All caught up"}
              icon={<ShieldAlert size={16} />}
              tone={data.pending_restaurants > 0 ? "warning" : "success"}
            />
            <Stat
              label="Orders in scope"
              value={String(data.orders)}
              sub="Across active stores"
              icon={<ClipboardList size={16} />}
            />
            <Stat
              label="Paid revenue"
              value={inr(data.revenue_paise)}
              sub="Zero commission"
              icon={<IndianRupee size={16} />}
              tone="accent"
            />
            {data.users !== null && (
              <Stat
                label="Total users"
                value={String(data.users)}
                sub="Super Admin only"
                icon={<Users size={16} />}
              />
            )}
          </div>

          {/* Pending verification callout + quick shortcuts */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-ink">Compliance & verification</h2>
                  <p className="mt-1 text-sm text-muted">
                    {data.pending_restaurants > 0
                      ? `${data.pending_restaurants} restaurant${data.pending_restaurants === 1 ? "" : "s"} awaiting FSSAI & GSTIN approval before appearing to customers.`
                      : "All onboarded restaurants in your scope have been reviewed."}
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                  <ShieldCheck size={18} />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/verification"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-lavender px-3.5 py-2 text-xs font-bold text-primary transition hover:bg-lavender-light"
                >
                  Open Verification Queue →
                </Link>
                <Link
                  href="/restaurants"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-xs font-bold text-ink transition hover:bg-lavender/50"
                >
                  Browse Restaurants
                </Link>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-extrabold text-ink">Quick navigation</h2>
              <p className="mt-1 text-sm text-muted">Jump directly to high-frequency operational views.</p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {[
                  { href: "/orders", label: "Live Orders", sub: "Filter & audit" },
                  { href: "/reports", label: "Platform Reports", sub: "CSV & GST splits" },
                  { href: "/subscriptions", label: "Subscriptions", sub: "Starter / Growth / Pro" },
                  { href: "/zones", label: "Zones", sub: "Campuses & IT parks" },
                ].map((q) => (
                  <Link
                    key={q.href}
                    href={q.href}
                    className="rounded-xl border border-line/80 bg-[var(--color-surface)] px-3.5 py-2.5 transition hover:border-royal/40 hover:bg-lavender/40"
                  >
                    <p className="text-xs font-extrabold text-ink">{q.label}</p>
                    <p className="text-[11px] text-muted">{q.sub}</p>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </>
      ) : (
        !error && <p className="text-sm text-muted">No overview data returned.</p>
      )}
    </div>
  );
}
