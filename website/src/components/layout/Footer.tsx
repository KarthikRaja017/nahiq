import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

/* Brand icons were removed from lucide-react, so the social marks below are
   small inline SVGs (simple-icons paths, CC0). */
function SocialIcon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d={d} />
    </svg>
  );
}

const INSTAGRAM_D =
  "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zm0 10.162a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z";
const YOUTUBE_D =
  "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z";
const LINKEDIN_D =
  "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.554V9h3.565v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z";
const X_D =
  "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/for-restaurants", label: "For Restaurants" },
  { href: "/#notify", label: "Contact" },
];

const LEGAL = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/partner-terms", label: "Restaurant Partner Terms" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refund-policy", label: "Refund & Cancellation Policy" },
];

const SOCIAL = [
  { href: "https://instagram.com", label: "Instagram", d: INSTAGRAM_D },
  { href: "https://youtube.com", label: "YouTube", d: YOUTUBE_D },
  { href: "https://linkedin.com", label: "LinkedIn", d: LINKEDIN_D },
  { href: "https://x.com", label: "X", d: X_D },
];

export default function Footer() {
  return (
    <footer className="bg-primary text-white">
      <div className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            {/* Logo is dark purple, so it sits on a white chip for legibility
                on the dark footer — the logo itself is unmodified. */}
            <span className="inline-flex rounded-2xl bg-white px-4 py-3">
              <Logo className="h-14 w-auto" />
            </span>
            <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-white/75">
              Skip the Queue. Live More. Discover restaurants, order ahead and collect your food — without the wait.
            </p>
            <div className="mt-6 flex gap-3">
              {SOCIAL.map(({ href, label, d }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`NahiQ on ${label}`}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <SocialIcon d={d} />
                </a>
              ))}
            </div>
          </div>
          <nav aria-label="Footer navigation">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-white/60">Explore</p>
            <ul className="mt-4 space-y-3">
              {NAV.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-[15px] font-semibold text-white/85 transition hover:text-white focus-visible:outline-2 focus-visible:outline-accent">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Legal">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-white/60">Legal</p>
            <ul className="mt-4 space-y-3">
              {LEGAL.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-[15px] font-semibold text-white/85 transition hover:text-white focus-visible:outline-2 focus-visible:outline-accent">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-white/60">Launching soon</p>
            <p className="mt-4 text-[15px] leading-relaxed text-white/75">
              We are launching first in India. Join the launch list to be notified when NahiQ goes live in your city.
            </p>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-white/15 pt-6 text-sm text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 NahiQ. All rights reserved.</p>
          <p>Made in India, for people who value their time.</p>
        </div>
      </div>
    </footer>
  );
}
