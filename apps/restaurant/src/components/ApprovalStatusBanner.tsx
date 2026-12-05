"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { authedApi, getStoredUser, type MyRestaurantStatus } from "@/lib/api";

/**
 * Restaurant Approval Status banner — shown to shop owners whose
 * restaurant is pending, rejected or FSSAI-suspended. Reads
 * verification_status from GET /admin/my-scope (my_restaurants).
 * Approved + active restaurants see nothing.
 */
export default function ApprovalStatusBanner() {
  const [rows, setRows] = useState<MyRestaurantStatus[]>([]);
  useEffect(() => {
    const u = getStoredUser();
    if (!u || u.role !== "shop_owner") return;
    authedApi().getMyScope().then(s => setRows(s.my_restaurants ?? [])).catch(() => { /* banner stays hidden */ });
  }, []);
  const flagged = rows.filter(r => r.verification_status !== "approved" || !r.is_active);
  if (!flagged.length) return null;
  const copy: Record<string, { cls: string; title: string }> = {
    pending: { cls: "bg-amber-100 text-amber-900", title: "Approval pending" },
    rejected: { cls: "bg-red-100 text-red-800", title: "Application rejected" },
    suspended_fssai_expired: { cls: "bg-red-100 text-red-800", title: "Suspended — FSSAI expired" },
  };
  return (
    <div className="space-y-2 px-4 pt-3 sm:px-6">
      {flagged.map(r => {
        const c = copy[r.verification_status] ?? copy.pending;
        return (
          <div key={r.id} className={`rounded-xl px-4 py-3 text-sm font-semibold ${c.cls}`}>
            <b>{c.title}</b> — {r.name}
            {r.verification_status === "rejected" && r.rejection_reason ? `: ${r.rejection_reason}` : ""}
            {r.verification_status === "suspended_fssai_expired" ? " — renew your FSSAI licence below (dashboard) and it goes back for re-verification." : ""}
            {r.fssai_valid_until ? ` · FSSAI valid until ${r.fssai_valid_until}.` : ""}
            {" "}<Link href="/onboarding" className="underline">Resubmit / update details →</Link>
          </div>
        );
      })}
    </div>
  );
}
