"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChefHat, Clock, Sparkles } from "lucide-react";
import { authedApi, errMsg, saveAuth } from "@/lib/api";
import { Button, Card, Input, Label } from "@/components/ui";
import BackendBanner from "@/components/BackendBanner";

const DEMO_ACCOUNTS = [
  { label: "Annam Veg & Buhari", email: "owner@nahiq.demo" },
  { label: "Dosa Junction", email: "owner.dosa@nahiq.demo" },
  { label: "Anbu Tiffin", email: "owner.anbu@nahiq.demo" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await authedApi().login(email.trim(), password);
      if (r.user.role === "shop_owner") {
        localStorage.removeItem("nahiq_support_view");
        saveAuth(r.access_token, r.user);
        router.replace("/");
      } else if (r.user.role === "super_admin") {
        localStorage.setItem("nahiq_support_view", "1");
        saveAuth(r.access_token, r.user);
        router.replace("/");
      } else {
        setError(
          r.user.role === "customer"
            ? "Signed in as a Customer — customers use the NahiQ mobile app, not the Restaurant Portal."
            : `Signed in as ${r.user.role.replace(/_/g, " ")} — City Managers and Key Account Managers use the admin app (apps/admin, :3002 in local dev), not the Restaurant Portal.`
        );
      }
    } catch (e2) {
      setError(errMsg(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--color-surface)]">
      <BackendBanner />
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-8 px-4 py-10 lg:grid-cols-2 lg:px-8">
        {/* Left brand showcase */}
        <div className="hidden flex-col justify-between rounded-3xl bg-primary p-10 text-white shadow-xl lg:flex lg:min-h-[560px]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-orange-300">
              <Sparkles size={13} /> NahiQ Partner Portal
            </span>
            <h2 className="mt-6 text-4xl font-extrabold leading-tight text-white">
              Zero-commission pickup orders, built for busy kitchens.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-lavender-light">
              Accept orders in real time, manage prep-time slots and KDS queues, launch offers, and track every payout in one workspace.
            </p>
          </div>
          <div className="grid gap-3 pt-8">
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3">
              <ChefHat size={18} className="shrink-0 text-orange-300" />
              <p className="text-xs font-semibold text-white">Live Kitchen Display & one-tap OTP/QR pickup verification</p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3">
              <Clock size={18} className="shrink-0 text-orange-300" />
              <p className="text-xs font-semibold text-white">Smart slot capacity & break-time prep controls</p>
            </div>
          </div>
        </div>

        {/* Right sign-in card */}
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 text-center lg:text-left">
            <Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={160} height={42} className="mx-auto h-10 w-auto lg:mx-0" priority />
            <h1 className="mt-5 text-2xl font-extrabold text-ink sm:text-3xl">Partner sign in</h1>
            <p className="mt-1 text-sm text-muted">
              Shop owners only. Super Admins may sign in for read-only support.
            </p>
          </div>
          <Card className="p-6 sm:p-7">
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourrestaurant.in"
                />
              </div>
              <div>
                <Label>Password</Label>
                <Input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>
              )}
              <Button type="submit" disabled={busy} className="w-full py-2.5">
                {busy ? "Signing in…" : "Sign in"}
              </Button>
            </form>

            <div className="mt-5 border-t border-line/70 pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Quick-fill demo accounts (password: demo1234)
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword("demo1234");
                    }}
                    className="cursor-pointer rounded-lg border border-line bg-lavender/60 px-2.5 py-1.5 text-xs font-semibold text-primary transition hover:border-royal/40 hover:bg-lavender"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-5 text-center text-sm">
              <Link href="/onboarding" className="font-bold text-royal hover:underline">
                New restaurant? Start onboarding →
              </Link>
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
