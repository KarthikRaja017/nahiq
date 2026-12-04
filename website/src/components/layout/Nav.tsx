"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/ui/Logo";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/for-restaurants", label: "For Restaurants" },
];

export default function Nav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-white/95 backdrop-blur">
      <nav className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 lg:px-8" aria-label="Main navigation">
        <Logo className="h-12 w-auto" priority />
        <ul className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-4 py-2 text-[15px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    active ? "bg-lavender text-primary" : "text-ink hover:bg-lavender/70 hover:text-primary"
                  }`}
                >
                  {l.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="#notify"
            className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink transition hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Log In
          </Link>
          <Link
            href="#notify"
            className="rounded-full bg-accent px-5 py-2.5 text-[15px] font-bold text-white shadow-[0_8px_20px_rgba(255,106,0,0.35)] transition hover:bg-[#e55e00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]"
          >
            Notify Me
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition hover:bg-lavender focus-visible:outline-2 focus-visible:outline-accent md:hidden"
        >
          {open ? <X className="h-6 w-6" aria-hidden /> : <Menu className="h-6 w-6" aria-hidden />}
        </button>
      </nav>
      {open && (
        <div className="border-t border-line bg-white px-5 pb-6 pt-4 md:hidden">
          <ul className="flex flex-col gap-1">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setOpen(false)}
                  aria-current={pathname === l.href ? "page" : undefined}
                  className={`block rounded-xl px-4 py-3 text-base font-semibold transition hover:bg-lavender ${
                    pathname === l.href ? "bg-lavender text-primary" : "text-ink"
                  }`}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex gap-3">
            <Link
              href="#notify"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-full border border-line px-5 py-3 text-center text-[15px] font-bold text-ink transition hover:border-primary hover:text-primary"
            >
              Log In
            </Link>
            <Link
              href="#notify"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-full bg-accent px-5 py-3 text-center text-[15px] font-bold text-white transition hover:bg-[#e55e00]"
            >
              Notify Me
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
