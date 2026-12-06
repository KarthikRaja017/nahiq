"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, ClipboardList, ChefHat, UtensilsCrossed, Clock, BarChart3, CreditCard, Users, Rocket, LogOut, Menu as MenuIcon, Megaphone, Tag, Store, Wallet, Settings, Flame, FileBarChart, Plug } from "lucide-react";
import { clearAuth, getStoredUser } from "@/lib/api";
import ApprovalStatusBanner from "./ApprovalStatusBanner";
import BackendBanner from "./BackendBanner";
import PendingOrderAlert from "./PendingOrderAlert";
import { cn } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/menu", label: "Menu Management", icon: UtensilsCrossed },
  { href: "/kitchen", label: "Kitchen & Pickup", icon: Flame },
  { href: "/offers", label: "Offers & Coupons", icon: Tag },
  { href: "/advertising", label: "Advertising", icon: Megaphone },
  { href: "/analytics", label: "Analytics & Reports", icon: BarChart3 },
  { href: "/reports", label: "Reports", icon: FileBarChart },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/outlets", label: "Outlet Management", icon: Store },
  { href: "/payments", label: "Payments & Billing", icon: Wallet },
  { href: "/settings", label: "Settings", icon: Settings },
  // Existing pages, kept working.
  { href: "/kds", label: "Kitchen Display", icon: ChefHat },
  { href: "/availability", label: "Availability", icon: Clock },
  { href: "/subscription", label: "Subscription", icon: CreditCard },
  { href: "/staff", label: "Staff", icon: Users },
  { href: "/onboarding", label: "Onboarding", icon: Rocket },
];

const ADMIN_APP_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_ADMIN_URL) || "http://localhost:3002";

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname(); const router = useRouter();
  const [user, setUser] = useState<{ email: string; role: string } | null>(null);
  const [restName, setRestName] = useState("My Restaurant");
  const [blocked, setBlocked] = useState<string | null>(null);
  const [supportView, setSupportView] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (pathname === "/login") {
      setUser(null);
      setBlocked(null);
      setSupportView(false);
      return;
    }
    const u = getStoredUser();
    setUser(u);
    setRestName(localStorage.getItem("nahiq_restaurant_name") || "My Restaurant");
    if (pathname === "/onboarding") return; // self-registration: guests may onboard
    if (!u) { setBlocked(null); router.replace("/login"); return; }
    if (u.role === "super_admin") {
      // Read-only support view: the backend allows super_admin scope, but
      // this portal's write actions are for shop owners — no write paths
      // are built for super_admin here.
      setBlocked(null);
      setSupportView(true);
      localStorage.setItem("nahiq_support_view", "1");
      return;
    }
    setSupportView(false);
    localStorage.removeItem("nahiq_support_view");
    setBlocked(u.role !== "shop_owner" ? u.role : null);
  }, [router, pathname]);
  if (pathname === "/login") return <>{children}</>;
  if (blocked) {
    const isCustomer = blocked === "customer";
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FBF9FF] p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-6 text-center shadow-sm">
          <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={140} height={36} className="mx-auto h-9 w-auto" />
          <h1 className="mt-4 text-xl font-extrabold">This portal is for shop owners</h1>
          <p className="mt-2 text-sm text-muted">
            {isCustomer
              ? "You signed in as a Customer. Customers order from the NahiQ mobile app — this Restaurant Portal is only for the shop owners who run a restaurant on NahiQ."
              : `You signed in as ${blocked.replace(/_/g, " ")}. City Managers and Key Account Managers work in the admin app, not in the Restaurant Portal.`}
          </p>
          <div className="mt-5 space-y-2">
            {!isCustomer && <a href={`${ADMIN_APP_URL}/login`} className="block rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-royal">Go to the admin app →</a>}
            {isCustomer && <p className="rounded-xl bg-lavender px-3 py-2 text-sm font-semibold text-primary">Open the NahiQ mobile app to browse restaurants and place orders.</p>}
            <button onClick={() => { clearAuth(); router.replace("/login"); }} className="w-full cursor-pointer rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-lavender">Sign out and use a shop-owner account</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-[#FBF9FF]">
      <BackendBanner />
      <ApprovalStatusBanner />
      <PendingOrderAlert />
      {supportView && (
        <div className="bg-violet-100 px-4 py-2 text-center text-sm font-bold text-violet-900">
          Support view — you are signed in as a Super Admin. This portal is read-only for you: menu, order and availability changes are made by the shop owner.
        </div>
      )}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-3">
        <button className="lg:hidden cursor-pointer" onClick={() => setOpen(!open)} aria-label="Menu"><MenuIcon /></button>
        <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={120} height={32} className="h-8 w-auto" priority />
        <span className="hidden text-xs font-bold uppercase tracking-wide text-muted sm:block">Restaurant Portal{supportView ? " · Support view" : ""}</span>
        <div className="ml-auto flex items-center gap-3">
          <div className="text-right"><p className="text-sm font-bold leading-tight">{restName}</p><p className="text-xs text-muted">{user?.email} · {user?.role === "shop_owner" ? "Shop Owner" : user?.role}</p></div>
          <button onClick={() => { clearAuth(); router.replace("/login"); }} className="flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-muted hover:bg-lavender cursor-pointer"><LogOut size={15} /> Sign out</button>
        </div>
      </header>
      <div className="flex">
        <aside className={cn("fixed z-20 h-full w-60 shrink-0 border-r border-line bg-white p-3 lg:static lg:block", open ? "block" : "hidden")}>
          <nav className="space-y-1">{NAV.map(n => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold", pathname === n.href ? "bg-lavender text-primary" : "text-muted hover:bg-lavender/60 hover:text-ink")}>
              <n.icon size={18} /> {n.label}</Link>))}
          </nav>
          <p className="mt-6 px-3 text-xs leading-relaxed text-muted">Shop-owner surface. Demo-grade auth: token stored in localStorage. Never use for real production auth.</p>
        </aside>
        <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
