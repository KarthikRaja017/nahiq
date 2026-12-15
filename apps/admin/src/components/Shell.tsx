"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Store,
  ShieldCheck,
  Users,
  ClipboardList,
  CreditCard,
  Megaphone,
  ScrollText,
  KeyRound,
  Building2,
  UserCog,
  Rocket,
  BarChart3,
  LogOut,
  MapPin,
  Menu as MenuIcon,
  FileBarChart,
  Send,
  Image as ImageIcon,
  Sparkles,
  Landmark,
} from "lucide-react";
import { authedApi, clearAuth, getStoredUser, roleLabel, type MyScope, type Role } from "@/lib/api";
import BackendBanner from "./BackendBanner";
import { cn } from "./ui";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; roles: Role[] };
type NavGroup = { title: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Command Center",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard, roles: ["super_admin", "city_manager"] },
      { href: "/kam", label: "KAM Dashboard", icon: Rocket, roles: ["super_admin", "key_account_manager"] },
      { href: "/orders", label: "Orders", icon: ClipboardList, roles: ["super_admin", "city_manager", "key_account_manager"] },
      { href: "/analytics", label: "Analytics", icon: BarChart3, roles: ["super_admin", "city_manager", "key_account_manager"] },
      { href: "/reports", label: "Platform Reports", icon: FileBarChart, roles: ["super_admin", "city_manager"] },
    ],
  },
  {
    title: "Partner Ecosystem",
    items: [
      { href: "/restaurants", label: "Restaurants", icon: Store, roles: ["super_admin", "city_manager"] },
      { href: "/verification", label: "Verification", icon: ShieldCheck, roles: ["super_admin", "city_manager"] },
      { href: "/onboard", label: "Onboard Restaurant", icon: Rocket, roles: ["super_admin", "key_account_manager"] },
      { href: "/customers", label: "Customers", icon: Users, roles: ["super_admin"] },
      { href: "/subscriptions", label: "Subscriptions", icon: CreditCard, roles: ["super_admin", "city_manager"] },
      { href: "/settlements", label: "Settlements", icon: Landmark, roles: ["super_admin"] },
    ],
  },
  {
    title: "Growth & Content",
    items: [
      { href: "/marketing", label: "Marketing Campaigns", icon: Send, roles: ["super_admin"] },
      { href: "/promotions", label: "Promotions", icon: Sparkles, roles: ["super_admin"] },
      { href: "/ads", label: "Ad Management", icon: Megaphone, roles: ["super_admin"] },
      { href: "/banners", label: "Banners & Images", icon: ImageIcon, roles: ["super_admin"] },
    ],
  },
  {
    title: "Platform & Governance",
    items: [
      { href: "/cities", label: "Cities", icon: Building2, roles: ["super_admin"] },
      { href: "/zones", label: "Zones", icon: MapPin, roles: ["super_admin", "city_manager"] },
      { href: "/staff", label: "Staff & Roles", icon: UserCog, roles: ["super_admin"] },
      { href: "/roles", label: "Roles & Permissions", icon: KeyRound, roles: ["super_admin"] },
      { href: "/audit", label: "Audit Log", icon: ScrollText, roles: ["super_admin"] },
    ],
  },
];

const RESTAURANT_PORTAL_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_RESTAURANT_URL) || "http://localhost:3001";

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ email: string; role: string } | null>(null);
  const [scope, setScope] = useState<MyScope | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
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
      setScope(null);
      setBlocked(null);
      return;
    }
    const u = getStoredUser();
    setUser(u);
    if (!u) {
      setScope(null);
      setBlocked(null);
      router.replace("/login");
      return;
    }
    if (u.role === "shop_owner" || u.role === "customer") {
      setBlocked(u.role);
      return;
    }
    setBlocked(null);
    authedApi()
      .getMyScope()
      .then((s) => {
        setScope(s);
        if (s.role === "shop_owner" || s.role === "customer") setBlocked(s.role);
      })
      .catch(() => {
        /* fall back to stored role */
      });
  }, [router, pathname]);

  if (pathname === "/login") return <>{children}</>;
  if (blocked) {
    const isOwner = blocked === "shop_owner";
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-surface)] p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-7 text-center shadow-lg">
          <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={140} height={36} className="mx-auto h-9 w-auto" />
          <h1 className="mt-4 text-xl font-extrabold">This portal isn&apos;t for your role</h1>
          <p className="mt-2 text-sm text-muted">
            {isOwner
              ? "You signed in as a Shop Owner. Shop owners manage their restaurants in the Restaurant Portal — not in the admin app."
              : "You signed in as a Customer. Customers order from the NahiQ mobile app — the admin app is for platform staff only."}
          </p>
          <div className="mt-5 space-y-2.5">
            {isOwner && (
              <a
                href={`${RESTAURANT_PORTAL_URL}/login`}
                className="block rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-royal"
              >
                Go to the Restaurant Portal →
              </a>
            )}
            {!isOwner && (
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
              Sign out and use a staff account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const role = (scope?.role ?? user?.role ?? "") as Role;
  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((n) => n.roles.includes(role)),
  })).filter((g) => g.items.length > 0);
  const label = roleLabel(role);
  const initial = (user?.email || label || "A").slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--color-surface)]">
      <BackendBanner />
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
            {label}
            {scope?.city_name ? ` · ${scope.city_name}` : ""}
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-bold leading-tight text-ink">{user?.email ?? ""}</p>
              <p className="text-[11px] text-muted">
                {label}
                {scope?.city_name ? ` · ${scope.city_name}` : ""}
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
            {groups.map((group) => (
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
            <p className="text-[11px] font-bold text-ink">Scoped Access</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              Data is filtered to {scope?.city_name ? `${scope.city_name} scope` : "your platform role"}.
            </p>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
