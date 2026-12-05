"use client";
export const dynamic = "force-dynamic";
import Link from "next/link";
import { Card, Table } from "@/components/ui";

const ROLES = ["super_admin", "city_manager", "key_account_manager", "shop_owner", "customer"];
const LABELS: Record<string, string> = {
  super_admin: "Super Admin", city_manager: "City Manager", key_account_manager: "Key Account Manager",
  shop_owner: "Shop Owner", customer: "Customer",
};
/** Read-only matrix of the five roles. Scope is enforced server-side
 * (backend/app/core/deps.py); this page only documents it. */
const PERMS: { perm: string; allowed: Record<string, string> }[] = [
  { perm: "Use the admin app (apps/admin)", allowed: { super_admin: "✓", city_manager: "✓", key_account_manager: "✓", shop_owner: "—", customer: "—" } },
  { perm: "Use the Restaurant Portal (apps/restaurant)", allowed: { super_admin: "Support view (read-only)", city_manager: "—", key_account_manager: "—", shop_owner: "✓", customer: "—" } },
  { perm: "Use the customer mobile app", allowed: { super_admin: "—", city_manager: "—", key_account_manager: "—", shop_owner: "—", customer: "✓" } },
  { perm: "Browse restaurants & place orders", allowed: { super_admin: "—", city_manager: "—", key_account_manager: "—", shop_owner: "—", customer: "✓" } },
  { perm: "Onboard restaurants (POST /restaurants)", allowed: { super_admin: "✓", city_manager: "—", key_account_manager: "✓ (auto-mapped)", shop_owner: "✓ (own, self-register)", customer: "—" } },
  { perm: "Verify / reject restaurants", allowed: { super_admin: "✓ (anywhere)", city_manager: "✓ (own city only)", key_account_manager: "—", shop_owner: "—", customer: "—" } },
  { perm: "View orders & analytics in scope", allowed: { super_admin: "✓ (all)", city_manager: "✓ (own city)", key_account_manager: "✓ (mapped only)", shop_owner: "✓ (own restaurants)", customer: "Own orders only" } },
  { perm: "Manage own restaurant menu / orders", allowed: { super_admin: "Support view", city_manager: "—", key_account_manager: "—", shop_owner: "✓", customer: "—" } },
  { perm: "Create City Managers, KAMs & Super Admins", allowed: { super_admin: "✓", city_manager: "—", key_account_manager: "—", shop_owner: "—", customer: "—" } },
  { perm: "Manage cities", allowed: { super_admin: "✓", city_manager: "Own city (read)", key_account_manager: "—", shop_owner: "—", customer: "—" } },
  { perm: "Map / unmap restaurants to KAMs", allowed: { super_admin: "✓", city_manager: "—", key_account_manager: "—", shop_owner: "—", customer: "—" } },
  { perm: "View audit log", allowed: { super_admin: "✓", city_manager: "—", key_account_manager: "—", shop_owner: "—", customer: "—" } },
  { perm: "Edit subscription plans", allowed: { super_admin: "— (no endpoint yet)", city_manager: "—", key_account_manager: "—", shop_owner: "—", customer: "—" } },
  { perm: "Self-register (POST /auth/register)", allowed: { super_admin: "First one only (bootstrap)", city_manager: "—", key_account_manager: "—", shop_owner: "✓", customer: "✓" } },
];

export default function RolesPage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Roles &amp; permissions</h1>
        <Link href="/staff" className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-royal">Manage staff →</Link>
      </div>
      <p className="rounded-xl bg-lavender px-3 py-2 text-sm text-muted">Read-only matrix for the five platform roles. Scope is enforced server-side — the frontend only reflects it, so a 403 from the backend means the action is outside your scope. Staff accounts are created on <Link href="/staff" className="font-bold text-royal underline">/staff</Link> (Super Admin only).</p>
      <Card className="p-2"><Table head={["Permission", ...ROLES.map(r => LABELS[r])]}>
        {PERMS.map(p => (
          <tr key={p.perm} className="border-b border-line">
            <td className="px-3 py-2 font-semibold">{p.perm}</td>
            {ROLES.map(r => <td key={r} className="px-3 py-2 text-center">{p.allowed[r] ?? "—"}</td>)}
          </tr>))}
      </Table></Card>
    </div>
  );
}
