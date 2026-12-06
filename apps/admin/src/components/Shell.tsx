"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Store, ShieldCheck, Users, ClipboardList, CreditCard, Megaphone, ScrollText, KeyRound, Building2, UserCog, Rocket, BarChart3, LogOut, MapPin, Menu as MenuIcon, FileBarChart, Send } from "lucide-react";
import { authedApi, clearAuth, getStoredUser, roleLabel, type MyScope, type Role } from "@/lib/api";
import BackendBanner from "./BackendBanner";
import { cn } from "./ui";

/** Nav per role, from GET /admin/my-scope. Staff only: super_admin sees
 * everything; city_manager and KAM see only their scope. Shop owners and
 * customers are refused here (see the blocked screen below). */
const NAV: { href: string; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard, roles: ["super_admin", "city_manager"] },
  { href: "/kam", label: "KAM dashboard", icon: Rocket, roles: ["super_admin", "key_account_manager"] },
  { href: "/onboard", label: "Onboard restaurant", icon: Store, roles: ["super_admin", "key_account_manager"] },
  { href: "/restaurants", label: "Restaurants", icon: Store, roles: ["super_admin", "city_manager"] },
  { href: "/verification", label: "Verification", icon: ShieldCheck, roles: ["super_admin", "city_manager"] },
  { href: "/customers", label: "Customers", icon: Users, roles: ["super_admin"] },
  { href: "/orders", label: "Orders", icon: ClipboardList, roles: ["super_admin", "city_manager", "key_account_manager"] },
  { href: "/analytics", label: "Analytics", icon: BarChart3, roles: ["super_admin", "city_manager", "key_account_manager"] },
  { href: "/reports", label: "Platform Reports", icon: FileBarChart, roles: ["super_admin", "city_manager"] },
  { href: "/marketing", label: "Marketing Campaigns", icon: Send, roles: ["super_admin"] },
  { href: "/subscriptions", label: "Subscriptions", icon: CreditCard, roles: ["super_admin", "city_manager"] },
  { href: "/promotions", label: "Promotions", icon: Megaphone, roles: ["super_admin"] },
  { href: "/ads", label: "Ad Management", icon: Megaphone, roles: ["super_admin"] },
  { href: "/banners", label: "Banners & images", icon: Store, roles: ["super_admin"] },
  { href: "/audit", label: "Audit log", icon: ScrollText, roles: ["super_admin"] },
  { href: "/roles", label: "Roles & permissions", icon: KeyRound, roles: ["super_admin"] },
  { href: "/staff", label: "Staff & Roles", icon: UserCog, roles: ["super_admin"] },
  { href: "/cities", label: "Cities", icon: Building2, roles: ["super_admin"] },
  { href: "/zones", label: "Zones", icon: MapPin, roles: ["super_admin", "city_manager"] },
];

const RESTAURANT_PORTAL_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_RESTAURANT_URL) || "http://localhost:3001";

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname(); const router = useRouter();
  const [user, setUser] = useState<{ email: string; role: string } | null>(null);
  const [scope, setScope] = useState<MyScope | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (pathname === "/login") {
      setUser(null);
      setScope(null);
      setBlocked(null);
      return;
    }
    const u = getStoredUser(); setUser(u);
    if (!u) { setScope(null); setBlocked(null); router.replace("/login"); return; }
    if (u.role === "shop_owner" || u.role === "customer") {
      setBlocked(u.role);
      return;
    }
    setBlocked(null);
    authedApi().getMyScope().then(s => {
      setScope(s);
      if (s.role === "shop_owner" || s.role === "customer") setBlocked(s.role);
    }).catch(() => { /* fall back to the stored role; pages surface API errors themselves */ });
  }, [router, pathname]);
  if (pathname === "/login") return <>{children}</>;
  if (blocked) {
    const isOwner = blocked === "shop_owner";
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FBF9FF] p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-6 text-center shadow-sm">
          <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={140} height={36} className="mx-auto h-9 w-auto" />
          <h1 className="mt-4 text-xl font-extrabold">This portal isn&apos;t for your role</h1>
          <p className="mt-2 text-sm text-muted">
            {isOwner
              ? "You signed in as a Shop Owner. Shop owners manage their restaurants in the Restaurant Portal — not in the admin app."
              : "You signed in as a Customer. Customers order from the NahiQ mobile app — the admin app is for platform staff only."}
          </p>
          <div className="mt-5 space-y-2">
            {isOwner && <a href={`${RESTAURANT_PORTAL_URL}/login`} className="block rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-royal">Go to the Restaurant Portal →</a>}
            {!isOwner && <p className="rounded-xl bg-lavender px-3 py-2 text-sm font-semibold text-primary">Open the NahiQ mobile app to browse restaurants and place orders.</p>}
            <button onClick={() => { clearAuth(); router.replace("/login"); }} className="w-full cursor-pointer rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-lavender">Sign out and use a staff account</button>
          </div>
        </div>
      </div>
    );
  }
  const role = (scope?.role ?? user?.role ?? "") as Role;
  const nav = NAV.filter(n => n.roles.includes(role));
  const label = roleLabel(role);
  return (
    <div className="min-h-screen bg-[#FBF9FF]">
      <BackendBanner />
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-3">
        <button className="lg:hidden cursor-pointer" onClick={() => setOpen(!open)} aria-label="Menu"><MenuIcon /></button>
        <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={120} height={32} className="h-8 w-auto" priority />
        <span className="hidden rounded-full bg-lavender px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-primary sm:block">{label}{scope?.city_name ? ` · ${scope.city_name}` : ""}</span>
        <div className="ml-auto flex items-center gap-3">
          <div className="text-right"><p className="text-sm font-bold leading-tight">{user?.email ?? ""}</p><p className="text-xs text-muted">Role: {label}{scope?.city_name ? ` · ${scope.city_name}` : ""}</p></div>
          <button onClick={() => { clearAuth(); router.replace("/login"); }} className="flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-muted hover:bg-lavender cursor-pointer"><LogOut size={15} /> Sign out</button>
        </div>
      </header>
      <div className="flex">
        <aside className={cn("fixed z-20 h-full w-60 shrink-0 border-r border-line bg-white p-3 lg:static lg:block", open ? "block" : "hidden")}>
          <nav className="space-y-1">{nav.map(n => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold", pathname === n.href ? "bg-lavender text-primary" : "text-muted hover:bg-lavender/60 hover:text-ink")}>
              <n.icon size={18} /> {n.label}</Link>))}
          </nav>
          <p className="mt-6 px-3 text-xs leading-relaxed text-muted">Staff-only area. What you see is limited to your scope{scope?.city_name ? ` (${scope.city_name})` : ""} — the backend returns 403 outside it. Token stored in localStorage (demo-grade auth).</p>
        </aside>
        <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
