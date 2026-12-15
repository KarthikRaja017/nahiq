"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  ChefHat,
  UtensilsCrossed,
  Clock,
  BarChart3,
  CreditCard,
  Users,
  Rocket,
  LogOut,
  Menu as MenuIcon,
  Megaphone,
  Tag,
  Store,
  Wallet,
  Settings,
  Flame,
  FileBarChart,
  Plug,
  IndianRupee,
  LayoutGrid,
} from "lucide-react";
import { apiFetch, clearAuth, getStoredUser } from "@/lib/api";
import ApprovalStatusBanner from "./ApprovalStatusBanner";
import BackendBanner from "./BackendBanner";
import PendingOrderAlert from "./PendingOrderAlert";
import { cn } from "./ui";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard };
type NavGroup = { title: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Operations",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/orders", label: "Orders", icon: ClipboardList },
      { href: "/kitchen", label: "Kitchen & Pickup", icon: Flame },
      { href: "/kds", label: "Kitchen Display", icon: ChefHat },
      { href: "/availability", label: "Availability", icon: Clock },
    ],
  },
  {
    title: "Menu & Growth",
    items: [
      { href: "/menu", label: "Menu Management", icon: UtensilsCrossed },
      { href: "/offers", label: "Offers & Coupons", icon: Tag },
      { href: "/advertising", label: "Advertising", icon: Megaphone },
      { href: "/customers", label: "Customers", icon: Users },
    ],
  },
  {
    title: "Insights & Finance",
    items: [
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/reports", label: "Reports", icon: FileBarChart },
      { href: "/earnings", label: "Earnings", icon: IndianRupee },
      { href: "/payments", label: "Payments & Billing", icon: Wallet },
      { href: "/subscription", label: "Subscription", icon: CreditCard },
    ],
  },
  {
    title: "Store & Setup",
    items: [
      { href: "/outlets", label: "Outlets", icon: Store },
      { href: "/staff", label: "Staff", icon: Users },
      { href: "/integrations", label: "Integrations", icon: Plug },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/onboarding", label: "Onboarding", icon: Rocket },
    ],
  },
];

const ADMIN_APP_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_ADMIN_URL) || "http://localhost:3002";

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ email: string; role: string } | null>(null);
  const [restName, setRestName] = useState("My Restaurant");
  const [blocked, setBlocked] = useState<string | null>(null);
  const [supportView, setSupportView] = useState(false);
  const [open, setOpen] = useState(false);
  const [isOpen, setIsOpen] = useState<boolean | null>(null);
  const [busyMode, setBusyMode] = useState(false);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [asideScrolling, setAsideScrolling] = useState(false);
  const asideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("scroll-on-scroll");
    let winTimer: ReturnType<typeof setTimeout> | null = null;
    const onWinScroll = () => {
      html.classList.add("is-scrolling");
      if (winTimer) clearTimeout(winTimer);
      winTimer = setTimeout(() => html.classList.remove("is-scrolling"), 800);
    };
    window.addEventListener("scroll", onWinScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onWinScroll);
      if (winTimer) clearTimeout(winTimer);
      if (asideTimer.current) clearTimeout(asideTimer.current);
      html.classList.remove("is-scrolling");
    };
  }, []);

  const handleAsideScroll = () => {
    setAsideScrolling(true);
    if (asideTimer.current) clearTimeout(asideTimer.current);
    asideTimer.current = setTimeout(() => setAsideScrolling(false), 800);
  };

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
    if (!u) {
      setBlocked(null);
      router.replace("/login");
      return;
    }
    if (u.role === "super_admin") {
      setBlocked(null);
      setSupportView(true);
      localStorage.setItem("nahiq_support_view", "1");
      return;
    }
    setSupportView(false);
    localStorage.removeItem("nahiq_support_view");
    setBlocked(u.role !== "shop_owner" ? u.role : null);
    const rid = localStorage.getItem("nahiq_restaurant_id");
    if (rid && u.role === "shop_owner") {
      apiFetch<{ availability: { is_open: boolean; busy_mode: boolean } }>(`/restaurants/${rid}/hours`)
        .then((r) => {
          setIsOpen(r.availability.is_open);
          setBusyMode(r.availability.busy_mode);
        })
        .catch(() => setIsOpen(null));
    }
  }, [router, pathname]);

  async function toggleOpen() {
    const rid = localStorage.getItem("nahiq_restaurant_id");
    if (!rid || isOpen == null || togglingOpen) return;
    const next = !isOpen;
    setTogglingOpen(true);
    setIsOpen(next);
    try {
      await apiFetch(`/restaurants/${rid}/availability`, {
        method: "PATCH",
        body: JSON.stringify({ is_open: next, busy_mode: busyMode }),
      });
    } catch {
      setIsOpen(!next); // server refused — revert, Availability page explains why
    } finally {
      setTogglingOpen(false);
    }
  }

  if (pathname === "/login") return <>{children}</>;
  if (blocked) {
    const isCustomer = blocked === "customer";
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-surface)] p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-7 text-center shadow-lg">
          <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={140} height={36} className="mx-auto h-9 w-auto" />
          <h1 className="mt-4 text-xl font-extrabold">This portal is for shop owners</h1>
          <p className="mt-2 text-sm text-muted">
            {isCustomer
              ? "You signed in as a Customer. Customers order from the NahiQ mobile app — this Restaurant Portal is only for the shop owners who run a restaurant on NahiQ."
              : `You signed in as ${blocked.replace(/_/g, " ")}. City Managers and Key Account Managers work in the admin app, not in the Restaurant Portal.`}
          </p>
          <div className="mt-5 space-y-2.5">
            {!isCustomer && (
              <a href={`${ADMIN_APP_URL}/login`} className="block rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-royal">
                Go to the admin app →
              </a>
            )}
            {isCustomer && (
              <p className="rounded-xl bg-lavender px-3 py-2 text-sm font-semibold text-primary">
                Open the NahiQ mobile app to browse restaurants and place orders.
              </p>
            )}
            <button
              onClick={() => {
                clearAuth();
                router.replace("/login");
              }}
              className="w-full cursor-pointer rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-lavender"
            >
              Sign out and use a shop-owner account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const initial = (restName || user?.email || "R").slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--color-surface)]">
      <BackendBanner />
      <ApprovalStatusBanner />
      <PendingOrderAlert />
      {supportView && (
        <div className="bg-violet-100 px-4 py-2 text-center text-xs font-bold text-violet-900 sm:text-sm">
          Support view — signed in as Super Admin (read-only mode).
        </div>
      )}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line/90 bg-white/95 px-4 backdrop-blur-md">
        <button
          className="cursor-pointer rounded-lg p-1.5 text-ink hover:bg-lavender lg:hidden"
          onClick={() => setOpen(!open)}
          aria-label="Menu"
        >
          <MenuIcon size={20} />
        </button>
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={116} height={30} className="h-7 w-auto" priority />
          <span className="hidden rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary sm:inline-flex">
            Partner{supportView ? " · Support" : ""}
          </span>
        </Link>
        {isOpen != null && !supportView && (
          <button
            onClick={() => void toggleOpen()}
            disabled={togglingOpen}
            aria-pressed={isOpen}
            title={isOpen ? "Accepting orders — tap to pause" : "Paused — tap to start accepting orders"}
            className={cn(
              "ml-1 flex shrink-0 cursor-pointer items-center gap-2 rounded-full py-1 pl-3 pr-1 text-xs font-extrabold text-white transition-colors duration-150 disabled:opacity-60",
              isOpen ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-500 hover:bg-slate-600"
            )}
          >
            <span className="hidden min-[420px]:inline">{isOpen ? "Online" : "Offline"}</span>
            <span className={cn("relative h-5 w-9 rounded-full bg-white/30", isOpen && "bg-white/40")}>
              <span
                className={cn(
                  "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all duration-150",
                  isOpen ? "left-[18px]" : "left-0.5"
                )}
              />
            </span>
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-bold leading-tight text-ink">{restName}</p>
              <p className="text-[11px] text-muted">
                {user?.email} · {user?.role === "shop_owner" ? "Shop Owner" : user?.role}
              </p>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-extrabold text-white">
              {initial}
            </div>
          </div>
          <button
            onClick={() => {
              clearAuth();
              router.replace("/login");
            }}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:border-royal/40 hover:bg-lavender/60 hover:text-ink"
          >
            <LogOut size={14} /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>
      <div className="flex">
        {open && (
          <div
            className="fixed inset-0 top-14 z-10 bg-ink/30 backdrop-blur-[1px] lg:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
        )}
        <aside
          onScroll={handleAsideScroll}
          className={cn(
            "scroll-on-scroll w-64 shrink-0 overflow-y-auto border-r border-line/80 bg-white px-3 py-4 pb-8",
            asideScrolling && "is-scrolling",
            "max-lg:fixed max-lg:top-14 max-lg:bottom-0 max-lg:left-0 max-lg:z-20 max-lg:shadow-xl",
            "lg:sticky lg:top-14 lg:block lg:h-[calc(100vh-3.5rem)] lg:self-start",
            open ? "block" : "hidden"
          )}
        >
          <nav className="space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                <p className="mb-1.5 px-3 text-[10px] font-extrabold uppercase tracking-widest text-muted/70">
                  {group.title}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((n) => {
                    const active = pathname === n.href;
                    return (
                      <Link
                        key={n.href}
                        href={n.href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition-colors duration-150",
                          active
                            ? "bg-lavender font-bold text-primary"
                            : "font-semibold text-muted hover:bg-lavender/50 hover:text-ink"
                        )}
                      >
                        {active && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-royal" />
                        )}
                        <n.icon
                          size={17}
                          className={cn(
                            "shrink-0 transition-colors",
                            active ? "text-royal" : "text-muted/80 group-hover:text-ink"
                          )}
                        />
                        <span className="truncate">{n.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-6 rounded-xl border border-line/70 bg-lavender/40 px-3 py-2.5">
            <p className="text-[11px] font-bold text-ink">NahiQ Partner</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              Pickup-first restaurant kitchen & store portal.
            </p>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:py-6 lg:pb-6">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
      {/* Partner-app bottom navigation (mobile) */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white/97 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        {[
          { href: "/", label: "Home", icon: LayoutDashboard },
          { href: "/orders", label: "Orders", icon: ClipboardList },
          { href: "/menu", label: "Menu", icon: UtensilsCrossed },
          { href: "/earnings", label: "Earnings", icon: IndianRupee },
        ].map((n) => {
          const active = pathname === n.href;
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-extrabold transition-colors",
                active ? "text-primary" : "text-muted"
              )}
            >
              <n.icon size={20} strokeWidth={active ? 2.6 : 2} />
              {n.label}
              <span className={cn("h-1 w-1 rounded-full", active ? "bg-accent" : "bg-transparent")} />
            </Link>
          );
        })}
        <button
          onClick={() => setOpen(!open)}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-0.5 py-2 text-[10.5px] font-extrabold transition-colors",
            open ? "text-primary" : "text-muted"
          )}
          aria-label="More sections"
        >
          <LayoutGrid size={20} strokeWidth={open ? 2.6 : 2} />
          More
          <span className={cn("h-1 w-1 rounded-full", open ? "bg-accent" : "bg-transparent")} />
        </button>
      </nav>
    </div>
  );
}
