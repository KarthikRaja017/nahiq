import type { ReactNode } from "react";
import { Clock, Home, User } from "lucide-react";

/** Premium phone frame rendered in pure HTML/CSS. */
export default function PhoneMockup({
  children,
  className = "",
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div className={`relative w-[300px] shrink-0 sm:w-[320px] ${className}`}>
      <div className="relative overflow-hidden rounded-[2.6rem] border-[10px] border-ink bg-white shadow-[0_30px_60px_-15px_rgba(33,19,63,0.45)]">
        <div className="absolute left-1/2 top-2.5 z-10 h-6 w-24 -translate-x-1/2 rounded-full bg-ink" aria-hidden />
        <div className="flex h-[600px] flex-col bg-white">{children}</div>
      </div>
      {label && (
        <p className="mt-4 text-center text-sm font-bold text-ink">{label}</p>
      )}
    </div>
  );
}

/** Shared mini app header used inside phone mockups. */
export function AppHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex items-center justify-between px-5 pb-3 pt-11">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-royal">{subtitle}</p>
        <p className="text-lg font-extrabold leading-tight text-ink">{title}</p>
      </div>
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-lavender text-lg font-extrabold text-primary" aria-hidden>
        N
      </div>
    </div>
  );
}

/** Bottom tab bar used inside phone mockups. */
export function AppTabs({ active }: { active: "home" | "orders" | "profile" }) {
  const tabs = [
    { key: "home", label: "Discover", Icon: Home },
    { key: "orders", label: "Orders", Icon: Clock },
    { key: "profile", label: "Profile", Icon: User },
  ] as const;
  return (
    <div className="mt-auto flex items-center justify-around border-t border-line bg-white px-4 py-3">
      {tabs.map(({ key, label, Icon }) => (
        <span
          key={key}
          className={`flex flex-col items-center gap-1 text-[11px] font-bold ${active === key ? "text-accent" : "text-muted"}`}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {label}
        </span>
      ))}
    </div>
  );
}
